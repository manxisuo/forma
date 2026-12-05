# Phase 3 笔记：对象演化（Evolution）

本文如实记录当前状态：**Evolution 已实现并有测试；Composition 没有开始。**

## 状态一览

| 项目                                                                                | 状态                                                                                                    |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 演化协议 `ObjectEvolutionPatch` + 应用引擎                                          | 已实现                                                                                                  |
| 结构化 Diff（参数 / 状态 / 事件 / 转移 / 计算量 / 行为 / 定时器 / 场景 / 内置属性） | 已实现                                                                                                  |
| Revision、历史、Undo / Redo、持久化                                                 | 已实现                                                                                                  |
| UI：修改对象、预览（差异 + 隔离的修改前/后）、确认 / 拒绝、历史、撤销 / 重做        | 已实现                                                                                                  |
| LLM 演化路径（Prompt、响应契约、服务、Mock）                                        | 已实现；**未用真实模型验证**                                                                            |
| Composition（对象组合）                                                             | **P3-B 已加固**：暂停 version / restore 控制权 / 事件预算 / 严格端口校验（见 `docs/phase3-b-notes.md`） |

## 协议

`ObjectPatch`（Phase 1）仍然只负责 Inspector 的 `setProperty` / `invoke`。结构性 / 定义级修改走新的 `ObjectEvolutionPatch`（`src/core/evolution/`）：

```ts
{ schemaVersion: 1, objectId, baseRevision, summary, ops: EvolutionOp[] }
```

`ops` 是 discriminated union，形状由 `op-specs.ts` 一张表定义，**结构校验器和 LLM 能力目录都从这张表生成**，不会漂移。

声明式对象的 op：`set-parameter`、`add/update/remove-parameter`、`add/update/remove-state`、`set-initial-state`、`add/remove-event`、`add/update/remove-transition`、`add/update/remove-computed`、`add/update/remove-behavior`、`add/update/remove-timer`、`update-presentation`、`add/update/remove-scene-node`（场景路径是从根开始的子节点下标数组）。`update-*` 的 patch 里 `null` 表示删除可选字段。

内置对象只有 `set-property`，并且只开放能映射到现有 Adapter `setProperty` 的属性：

| 类型              | 可演化属性             | 其他                       |
| ----------------- | ---------------------- | -------------------------- |
| spring-oscillator | `mass`、`k`、`damping` | 范围校验仍由 Adapter 负责  |
| triangle          | `showHelpers`          |                            |
| tcp-state-machine | 无                     | 任何修改都返回 unsupported |

## 应用流水线

```
结构校验 → 目标存在 / 类型 → baseRevision 匹配 → 克隆定义（声明式）或状态（内置）
→ 按序应用 ops（引用检查：删除被引用的状态 / 事件会失败，并列出引用者）
→ 复用普通校验器完整重校验 + 重建运行时状态 → diff(base, candidate)
→ 预览（隔离的临时运行时，不碰正式对象）
→ 确认：在**活对象**上重新跑一遍整条流水线（再次检查 revision），通过后一次性替换状态、
  revision+1、写历史、持久化
```

任何一步失败都不会有部分修改：候选只在内存里，只有确认且重新校验通过后才替换。过期补丁（`baseRevision` 不等于当前 revision，比如预览期间又撤销 / 修改了对象）被拒绝，提示重新生成。补丁入口会先做 JSON 归一化，避免 Vue 响应式代理等被带进状态（内置视图会 emit 响应式代理，这在 e2e 里踩到过）。

## 运行时策略（声明式对象）

演化改变的是**定义级**状态，不改写仿真时钟：

- 参数值：仍存在的键保留当前值，新参数用默认值（或 op 里给的值）。
- `currentState` / `elapsedInState` / 变量 / `time`：当前状态在新定义里仍然有效就保留，否则回退到 `initial.state`（`elapsedInState = 0`，定时器进度清空）。
- 转移历史里提到已删除状态的条目会被丢弃。
- 定时器进度只保留"定义没变"的定时器。
- **结构性修改后对象会暂停**（安全默认）；只含 `set-parameter` 的补丁保持原来的运行 / 暂停状态（等同拖动滑块）。
- 内置对象的 `set-property` 与 Inspector 一样不改变运行状态。

## Revision 与历史

- 每个库对象有 `revision`（创建时为 1）。每次成功的演化、撤销、重做都 +1；失败 / 拒绝的候选不产生 revision。旧记录没有该字段时恢复为 1。
- 历史存在单独的 localStorage 键 `forma.object-history.v1`（不是对象库键，**不含 API Key**）。每个对象最多保留 20 条记录，超出丢弃最旧的；整个文件超过约 2M 字符时还会继续丢弃最大历史里最旧的记录以保护配额。
- 记录 `ObjectRevisionRecord`：`objectId`、`revision`、`parentRevision`、`summary`、`source`（`create | llm-evolution | manual-patch | undo | redo | import`）、`patch`、`snapshot`、`createdAt`。
- **快照只存定义级数据**：声明式 `{ definition, parameters }`；内置 `{ 可演化属性值 }`。因此 Undo / Redo **不会回退仿真时间、当前状态或变量**。离开某个 revision 时，会把它的快照刷新成"离开时的真实定义级状态"，所以撤销会回到你当时看到的参数（包括用 Inspector 拖过的）。
- 撤销 / 重做本身是新的 revision（`undo` / `redo` 来源），不覆盖历史；还原走完整校验路径，被篡改的快照会被拒绝。在撤销之后做新的演化会清空重做栈。因为撤销 / 重做也占记录，20 条上限大约对应十次左右的来回。
- 载入时没有历史的对象（旧数据、导入）在第一次需要时建立一条基线记录（`create` 或 `import`）。
- **导出 / 导入**：对象记录里带 `revision`；**历史不随导出文件走**（导入后以 `import` 基线重新开始）。这是有意取舍，不是遗漏。

## UI：怎么演化一个交通信号灯

1. 工作台点「加载示例：交通信号灯」（或用创建面板生成），对象栏显示版本徽标 `r1`。
2. 点「修改对象」，输入「把绿灯时长改成 30 秒」或点示例标签，点「生成修改预览」。
3. 预览显示：修改摘要、理解 / 计划、**按分区的差异**（参数里 `greenDuration 20 s → 30 s`，其余分区「无变化」）、「修改前 / 修改后」切换的隔离预览（可点「运行预览」，不影响原对象）、假设 / 警告。
4. 「确认应用修改」→ 对象变为 `r2`，滑块 = 30；「拒绝」关闭且不改任何东西。
5. 对象栏「撤销」→ `r3`，滑块回到 20；「重做」→ `r4`；「历史」展开版本列表。刷新页面后 revision 与撤销能力仍在。
6. 另一个例子：「让绿灯在最后几秒闪烁」会新增计算量 `blinkOn` 并改写绿灯的 `fill` 绑定（差异里显示"绑定 fill 改变"），应用后对象暂停，点「继续」可看到闪烁。

## LLM 演化路径

- `src/ai/evolution/`：`contract.ts`（`EvolutionResponse`：`success | partial | unsupported | clarification`；模型**不**提供 `objectId` / `baseRevision`，由 Forma 按展示给模型的对象盖章）、`prompt.ts`（`buildEvolutionPrompt(objectContext, userRequest)`；用户消息是 JSON `{ request, object }`，请求只当数据）、`service.ts`（`ObjectEvolutionService`：请求 → 解析 → 引擎应用 / 校验，失败时把问题回馈给模型最多自动修复 1 次，只返回预览，从不直接修改对象）、`mock.ts`。
- 能力目录 `buildEvolutionCapabilityCatalog()`（`src/core/evolution/catalog.ts`）从 `OP_SPECS` 与内置可演化属性表生成，范围取自真实对象的 propertyDefs。
- 结构性不支持（如对声明式对象用 `set-property`、对 TCP 做任何修改）→ 直接 `unsupported`，不尝试修复。
- **Mock 不是语言模型。** 它是针对交通信号灯形状的关键词脚本：`绿灯 / 30 / greenDuration` → `set-parameter`；`闪烁 / blink` → 新增计算量 + 改写灯的 fill 绑定（读对象的参数标签和场景绑定，不对运行时特判；输出是普通补丁，走和真实模型一样的校验）。内置：质量 / 劲度 / 阻尼 → `set-property`，辅助标注 → `showHelpers`。

## 验证方式（实际做过的）

- 单元 / 集成：补丁结构校验、声明式应用（改绿灯时长、加状态 / 事件 / 转移 / 行为、删被引用状态失败、重连后删除、计算量 / 定时器 / 场景节点、参数增删、原子性、revision 冲突、目标缺失）、内置（弹簧质量、范围拒绝、triangle、tcp unsupported）、快照还原、Diff、历史栈 / 上限 / 持久化 / 损坏数据、Store（预览不污染、原子应用、过期拒绝、撤销 / 重做、撤销保留运行位置、刷新后撤销、响应式代理）、LLM 契约 / Prompt / Mock / 脚本化修复路径。
- E2E（Mock）：加载交通信号灯 → 修改绿灯为 30 → 差异 → 修改前/后预览 → 确认 → 撤销 → 重做 → 刷新；拒绝不改对象；超范围被校验拒绝；闪烁演化；弹簧质量演化 + 撤销；TCP unsupported。

## 没有做到 / 未声明

- **没有用真实模型验证演化。** 演化 Prompt 只在 Mock 与脚本化响应下测过；真实模型能否稳定产出合法补丁没有实测，也不做声称。

## Composition MVP（P1 最小实验）

已实现（无 LLM 组合生成、无流程图画布）：

- `src/core/composition/`：`CompositeObjectDefinition`、端口、`control` 连接校验、`CompositeRuntime`
- 声明式 Runtime 新增外部控制面 `forceState`（供组合使用，不是 LLM patch API）
- 手写夹具 `src/fixtures/composition/vehicle-pedestrian.ts`
- 工作台「加载示例：车灯+行人灯」→ 并排两灯 + 传播记录 + 子对象 Inspector
- 语义：车灯 green/yellow → 强制行人 `stop` 并暂停；车灯 red → 允许行人自主运行

未实现：Data/Event Binding、十字路口、组合画布编辑器、LLM 组合生成、跨对象演化、组合级 Revision。

产品语义备忘（Evolution 评价）：修改 Definition 默认不重置仿真时间；结构性演化后暂停可继续运行；Undo/Redo 只回定义级快照，不倒仿真时钟。

- 声明式 op 不含变量（`variables`）与 `metadata` 的增删改；没有 id 的转移无法被编辑（只能由新增时带 id 保证）。
- 没有"恢复到任意历史版本"，只有 Undo / Redo。
- 预览是隔离运行时里的 SVG 场景；内置对象的预览只有属性差异，没有视觉对比。
- 历史不随导出 / 导入迁移；历史条数上限 20，撤销 / 重做也占条数。
- 没有在多标签页同时编辑同一对象时的冲突处理（revision 检查只针对同一页面内的补丁）。
- 直连 / 代理的真实 provider 路径沿用 Phase 2 的 `LLMProvider`，没有为演化单独做 provider 级别的改动或测试。

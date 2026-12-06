# Forma — Phase 3-B：Composition Runtime Refinement

## 一、阶段目标

本阶段针对 Phase 3-A 的代码审查结果，修复 Composition Runtime 中发现的问题，进一步完善运行时一致性、持久化可靠性、事件传播安全性和连接类型校验。

**本阶段是修复和加固阶段，不是新功能扩展阶段。**

当前已经实现的能力必须保留：

- Data / Event / Control 三种连接。
- CompositeRuntime。
- ObjectPort / ObjectConnection。
- Connection Validator。
- ControlMode 和端口级控制权。
- 传播幂等性。
- 共享时钟。
- 子对象独立 Runtime。
- 三个现有 Composition Fixture。
- Composition UI。
- 对象创建、运行和 Evolution 功能。

本阶段只处理以下四项核心问题：

| 优先级 | 问题 | 目标 |
|---|---|---|
| P0 | 暂停状态下持续更新 Runtime Version，导致无效发布和持久化问题 | 消除无效更新，确保状态可靠保存 |
| P0 | Runtime Restore 后没有完整恢复连接产生的控制权 | 恢复连接关系和控制状态的一致性 |
| P1 | Event Binding 缺少完整的传播预算和循环保护 | 防止事件循环和无限传播 |
| P1 | Port / Connection 类型校验不够严格 | 确保连接类型与端口类型严格匹配 |

不要擅自扩大本阶段范围。

---

## 二、任务 1：修复暂停状态下的无效 Runtime 更新

**优先级：P0**

### 2.1 当前问题

目前 CompositeRuntime.tick() 即使处于暂停状态，仍然可能执行：

- propagate(false)
- version++
- 发布 Runtime Snapshot

同时 CompositionView 使用 SimulationClock 持续驱动 tick。

当前可能形成：

```text
SimulationClock
    |
    v
CompositeRuntime.tick()
    |
    v
version++
    |
    v
publish()
    |
    v
onCompositionChange()
    |
    v
persistComposition()
    |
    v
clearTimeout + setTimeout(400ms)
```

由于每隔约 33ms 就可能重新设置一次 400ms 防抖定时器，持久化操作可能长期无法触发。

需要检查并修复整个调用链，而不是仅修改 tick() 中的一行代码。

### 2.2 修改要求

#### A. 区分运行时心跳与实际状态变化

Runtime Version 应代表具有实际意义的状态变化，而不是时钟调用次数。

明确区分：

1. 时钟推进。
2. 子对象状态变化。
3. 连接传播。
4. 传播日志变化。
5. 组合生命周期变化。
6. UI 展示刷新。

只有真正需要发布的变化才应该导致对应的状态更新。

不要让无意义的 tick 自动增加 Composition Version。

#### B. 暂停状态下优化 tick

暂停时：

- 不推进组合时间。
- 不推进子对象时间。
- 不重复执行没有必要的连接传播。
- 不产生无意义的 Version 更新。
- 不持续触发 Workbench 持久化。
- 保留必要的外部输入处理能力。

注意：不能简单地在 paused 状态下直接 return，导致外部输入无法更新组合。

如果暂停期间允许外部状态变化，应当仍然能够处理这些变化，但必须遵循幂等性和明确的传播语义。

#### C. 修复持久化防抖

检查 Composition 的完整持久化调用链。

要求：

- 只有实际数据变化才触发持久化。
- 防抖期间的新变化不能导致持久化永久无法执行。
- 最终一次变化必须能够可靠保存。
- 组合暂停、关闭、重置等生命周期操作不能丢失尚未保存的数据。
- 组件卸载时正确清理定时器。
- 不要因为清理定时器而丢失最后一次有效修改。

建议考虑：

- debounce + maxWait。
- 生命周期事件中的 flush。
- 明确的 dirty 状态。
- 运行时快照与持久化快照分离。

具体选择以现有项目架构为准，不要为了实现这些机制引入大型依赖。

### 2.3 验收标准

1. 组合暂停后，连续运行时钟不会持续增加 Composition Version。
2. 暂停状态下没有无意义的重复传播。
3. 真正的外部状态变化仍然能够正确处理。
4. 组合修改后能够可靠保存。
5. 持续发生变化时，持久化不会永久被 debounce 阻塞。
6. 关闭组合时，最后一次有效修改不会丢失。
7. 原有三个 Fixture 的运行行为不受影响。

---

## 三、任务 2：修复 Runtime Restore 后的连接与控制权恢复

**优先级：P0**

### 3.1 当前问题

目前 CompositeRuntime.restore() 会恢复组合定义、子对象状态、组合时间和运行标志。

但是构造过程中：

```typescript
this.controlOwners = new Map()
this.childControlMode = new Map()
```

控制权相关状态会重新初始化。

导致可能出现：

```text
保存前：

Vehicle = green
Pedestrian = stop
Pedestrian ControlMode = externally-controlled

保存并刷新页面

恢复后：

Vehicle = green
Pedestrian = stop
Pedestrian ControlMode = autonomous
```

即对象表面状态恢复了，但组合连接产生的控制权状态没有恢复。

不能只依赖 resumeAll() 偶然重新触发传播来修复。

### 3.2 设计原则

**Control Ownership 应当是 Composition Definition、子对象状态和连接规则共同决定的派生运行状态。**

优先从这些信息重建控制权，而不是直接持久化所有 Runtime 内部 Map。

需要区分：

- 持久化的权威状态。
- 可以从权威状态重新计算的派生状态。
- 纯运行时资源。

不要将 Timer Handle、订阅对象、Runtime 引用等运行时资源持久化。

### 3.3 修改要求

#### A. 明确 Restore 顺序

建议采用以下流程：

```text
Restore Composition Definition
          |
          v
Validate Definition
          |
          v
Create Child Runtimes
          |
          v
Restore Child States
          |
          v
Create Composition Clock
          |
          v
Create Connection Runtime
          |
          v
Rebuild Control Ownership
          |
          v
Synchronize Connections
          |
          v
Enter Paused State
```

可以根据实际实现调整，但必须保证：

- 子对象先恢复。
- 连接后建立。
- 控制权正确重建。
- 连接同步完成后才允许运行。
- 恢复过程中不发生重复传播。
- 恢复默认进入安全的暂停状态。

#### B. 控制权恢复

至少覆盖：

1. 单个 Control Connection。
2. 多个不同目标端口。
3. 同一目标端口多个控制源冲突。
4. 外部控制已经生效。
5. 外部控制尚未生效。
6. 连接被禁用。
7. 连接规则不再匹配。
8. 连接恢复启用。

恢复后 ControlMode 必须与当前有效连接和控制规则一致。

#### C. 恢复过程的原子性

Restore 不能出现半初始化状态。

例如：

- 子对象已经恢复，但连接尚未建立。
- 控制权已经获取，但连接初始化失败。
- 部分子对象恢复成功，部分失败。
- 连接订阅重复建立。

需要有明确的失败处理和资源清理策略。

如果恢复失败，应当释放已经创建的资源，不能留下半初始化 Runtime。

### 3.4 验收标准

使用 vehicle-pedestrian Fixture 完成真实测试：

1. 车辆绿灯，行人灯被外部控制。
2. 保存组合。
3. 销毁当前 Runtime。
4. 重新恢复组合。
5. 检查车辆灯状态。
6. 检查行人灯状态。
7. 检查 ControlMode。
8. 检查控制权持有者。
9. 恢复运行。
10. 切换车辆灯为红灯。
11. 确认行人灯正确释放控制权并恢复自主运行。

还必须验证：

- 重复 Restore 不产生重复订阅。
- Restore 不产生重复传播日志。
- Restore 失败能够正确释放资源。
- 恢复后 Undo / Redo 等已有 Evolution 功能不受影响。

---

## 四、任务 3：增加 Event Binding 传播保护

**优先级：P1**

### 4.1 当前问题

目前 Event Binding 已经支持：

- 状态边沿检测。
- 事件映射。
- 目标事件分发。

但尚未形成完整的事件传播预算机制。

当前 Validator 不允许部分非法连接，但多个对象之间仍然可能形成环：

```text
A.event
   |
   v
B.event
   |
   v
C.event
   |
   v
A.event
```

如果后续允许事件处理器进一步触发其他事件，可能形成无限传播。

### 4.2 设计要求

建立统一的 Event Propagation Context。

建议结构：

```typescript
interface EventPropagationContext {
  eventId: string;

  originObjectId: string;

  originPortId: string;

  depth: number;

  visitedConnections: Set<string>;

  processedCount: number;
}
```

以上为设计参考，可以根据现有架构调整。

核心要求是：

**同一次事件传播必须共享同一个传播上下文。**

不能让每个 Connection 都创建一个全新的传播预算，否则保护机制会失效。

### 4.3 传播预算

建立可配置的限制。

至少包括：

- 最大传播深度。
- 最大事件处理数量。
- 单次事件传播的最大连接访问次数。

具体默认值根据现有 `limits.ts` 设计。

不要直接将限制设置得过小，以免正常的多对象协作受到影响。

### 4.4 循环检测

要求：

1. 能识别同一传播链中的重复连接。
2. 能阻止无限递归。
3. 不误杀不同 Event ID 的独立事件。
4. 能区分正常事件链和异常循环。
5. 超出预算时产生明确诊断。
6. 不允许异常传播导致整个应用崩溃。

建议采用队列调度，而不是无限递归调用。

如果当前 Event Dispatcher 已经具备队列机制，优先复用。

### 4.5 事件诊断

超出预算或发生循环时，记录结构化诊断：

- Event ID。
- 起始对象。
- 起始端口。
- 当前连接。
- 当前传播深度。
- 已处理事件数量。
- 失败原因。

不要将每一次正常事件都输出为大量调试日志。

### 4.6 验收标准

构造以下测试：

**测试 A：正常事件链**

```text
A → B → C
```

正常完成。

**测试 B：事件循环**

```text
A → B → C → A
```

能够检测并阻止无限传播。

**测试 C：独立事件**

A、B 分别产生不同 Event ID 的事件。

不能因为其中一个事件的传播记录而误判另一个事件。

**测试 D：超出传播深度**

能够明确拒绝超出预算的传播。

**测试 E：超出事件数量**

能够阻止异常事件风暴。

**测试 F：重复连接访问**

同一传播链不应无限访问同一连接。

**测试 G：正常交通灯示例**

traffic-vehicle Fixture 必须继续正常工作。

---

## 五、任务 4：加强 Port / Connection 类型校验

**优先级：P1**

### 5.1 当前问题

目前 Connection Validator 已经实现基本的：

- 对象存在性校验。
- 端口存在性校验。
- 端口方向校验。
- 部分类型兼容性校验。
- Control 冲突检查。

但需要进一步确保连接类型与端口声明类型严格一致。

特别注意：

Data Binding 不能错误地使用 Event 类型端口。

不能仅凭 bind.kind 或数据类型兼容性就允许连接。

### 5.2 类型约束

建立明确的类型映射：

| Connection Type | Source Port | Target Port |
|---|---|---|
| Data | data output | data input |
| Event | event output | event input |
| Control | control-compatible output | control input |

其中 Control 端口可以通过明确的 control capability 或现有规则声明兼容性。

不要为了适配 Control 而放宽 Data / Event 的类型校验。

### 5.3 Data 类型校验

至少明确：

- number → number。
- string → string。
- boolean → boolean。

不兼容类型必须拒绝。

如果当前支持受约束的类型转换，必须明确声明转换规则，不能隐式执行任意转换。

### 5.4 Event 类型校验

Event Port 只能用于 Event Connection。

需要检查：

- Source 必须是 event output。
- Target 必须是 event input。
- 事件名称或事件映射合法。
- 事件参数结构兼容。

如果事件参数目前没有完整的 Schema 机制，可以先实现最小必要校验，不要借此扩展成复杂的类型系统。

### 5.5 Control 类型校验

Control Connection 必须明确：

- 源端口具备控制触发能力。
- 目标端口声明可被控制。
- 目标操作属于公开允许的操作。
- 控制规则符合目标对象的约束。

禁止通过 Control Connection 绕过对象公开接口直接修改内部字段。

### 5.6 验收标准

增加负面测试：

1. Data → Event：拒绝。
2. Event → Data：拒绝。
3. Event → Control：拒绝。
4. Data → Control：拒绝。
5. 反向端口方向：拒绝。
6. 不兼容数据类型：拒绝。
7. 未声明的目标操作：拒绝。
8. 不存在的端口：拒绝。
9. 合法的 Data / Event / Control：正常通过。

Validator 必须返回明确的错误代码和诊断信息。

---

## 六、测试与回归

本阶段不能只依靠 Unit Test。

必须结合 Runtime 集成测试和真实浏览器测试。

### 6.1 Unit Tests

针对四项修改分别增加测试。

重点：

- tick 和 Version。
- 持久化防抖。
- Restore 和 Control Ownership。
- Event Propagation Context。
- 事件循环。
- 传播预算。
- Port / Connection 类型匹配。

### 6.2 Integration Tests

必须使用现有三个 Fixture：

| Fixture | 验证内容 |
|---|---|
| vehicle-pedestrian | Control Ownership、Restore、释放控制权 |
| spring-display | Data Binding、暂停、恢复、持久化 |
| traffic-vehicle | Event Binding、事件传播保护 |

不得为规避现有问题而重写 Fixture。

### 6.3 E2E

至少完成：

**场景一：暂停与持久化**

1. 加载 spring-display。
2. 启动组合。
3. 暂停组合。
4. 等待超过 1 秒。
5. 检查 Runtime Version 不再无意义增长。
6. 刷新页面。
7. 检查组合能够恢复。

**场景二：Control Restore**

1. 加载 vehicle-pedestrian。
2. 运行。
3. 使车辆绿灯。
4. 确认行人灯被控制。
5. 保存。
6. 刷新页面。
7. 检查控制权恢复。
8. 使车辆红灯。
9. 检查行人灯恢复自主运行。

**场景三：Event 正常传播**

1. 加载 traffic-vehicle。
2. 运行组合。
3. 触发交通信号灯状态变化。
4. 确认车辆收到事件并执行相应行为。
5. 确认传播记录正确。

异常事件循环可通过专门的 Runtime 测试 Fixture 验证，不必暴露到普通用户 UI。

---

## 七、实施原则

### 7.1 不进行大规模重构

优先修改：

- `src/core/composition/runtime.ts`
- `src/core/composition/validate.ts`
- `src/core/composition/limits.ts`
- `src/app/CompositionView.vue`
- Workbench 持久化相关模块
- 对应测试文件

实际文件路径以当前代码为准。

不要为了本阶段的四项问题重写整个 Composition Runtime。

### 7.2 保持向后兼容

必须保留：

- 现有 Composition Definition。
- 三个 Fixture。
- 现有连接语义。
- 现有 UI 操作。
- 现有对象持久化数据。

如果必须修改 Schema：

- 增加必要的版本迁移。
- 保留旧数据读取能力。
- 增加迁移测试。

### 7.3 不增加不必要的依赖

优先使用现有 TypeScript、Vue、Vitest 和 Playwright 能力。

不要为了事件循环保护引入新的大型事件框架。

### 7.4 保持安全边界

继续禁止：

- eval。
- new Function。
- 任意 JavaScript 执行。
- LLM 生成脚本直接执行。
- 任意动态代码注入。

### 7.5 不扩展产品功能

本阶段明确不做：

- 新增连接类型。
- 新增复杂 Fixture。
- 十字路口。
- LLM Composition Generation。
- Composition Canvas。
- Composite Evolution。
- 组合级 Revision。
- 大规模 Adapter 重构。

---

## 八、实施顺序

严格按照以下顺序执行：

1. 检查 Git 工作区状态和当前分支。
2. 阅读相关实现，确认四项问题在当前代码中的实际表现。
3. 先修复暂停状态与持久化问题。
4. 再修复 Restore 与 Control Ownership。
5. 实现 Event Propagation Context 和传播预算。
6. 加强 Port / Connection 类型校验。
7. 补齐 Unit Tests。
8. 补齐 Integration Tests。
9. 执行 E2E。
10. 完整运行 Typecheck、Lint、Build 和全部测试。
11. 更新阶段文档。

每完成一项核心修改，立即运行对应测试，不要等到最后集中排查。

如果检查发现某项问题实际上已经通过其他机制解决，不要为了符合提示词而重复实现。应记录现状，并补充测试证明。

如果发现问题与原先分析不完全一致，以实际代码为准，并说明差异。

---

## 九、文档更新

更新：

`docs/phase3-notes.md`

新增：

`docs/phase3-b-notes.md`

记录：

### 1. Runtime Update & Persistence

- Version 更新语义。
- 暂停状态下的 tick。
- 持久化触发策略。
- 防抖与 flush。
- 测试结果。

### 2. Restore & Control Ownership

- Restore 流程。
- 控制权重建。
- 连接同步。
- 恢复失败处理。
- 测试结果。

### 3. Event Propagation Safety

- Event Propagation Context。
- 传播预算。
- 循环检测。
- 队列调度。
- 诊断机制。

### 4. Port / Connection Validation

- 三种连接的端口约束。
- 数据类型兼容。
- 非法连接诊断。
- 测试结果。

### 5. 回归测试

记录：

- Unit Tests 数量。
- Integration Tests。
- E2E。
- Typecheck。
- Lint。
- Build。

明确列出仍然存在的限制，不要将尚未实现的能力描述为已支持。

---

## 十、最终验收标准

本阶段只有满足以下条件才算完成：

- [ ] 暂停状态不再产生无意义的 Version 更新。
- [ ] 暂停期间不会无意义地重复执行连接传播。
- [ ] 外部有效输入仍然可以正确处理。
- [ ] 持久化防抖不会被持续 tick 永久阻塞。
- [ ] 组合关闭时最后一次有效修改能够保存。
- [ ] Restore 能够重建 Connection Runtime。
- [ ] Restore 能够正确重建 Control Ownership。
- [ ] Restore 不产生重复订阅。
- [ ] Restore 不产生重复传播。
- [ ] Restore 失败能够释放资源。
- [ ] Event Binding 具备统一传播上下文。
- [ ] Event Binding 具备最大传播深度限制。
- [ ] Event Binding 具备最大事件数量限制。
- [ ] 能够识别并阻止事件循环。
- [ ] 独立事件不会相互误判。
- [ ] Data / Event / Control 端口类型严格匹配。
- [ ] 不兼容连接能够被 Validator 拒绝。
- [ ] 三个原有 Fixture 全部正常运行。
- [ ] 原有 Evolution 功能通过回归测试。
- [ ] Typecheck 通过。
- [ ] Lint 通过。
- [ ] Build 通过。
- [ ] 全部 Unit Tests 通过。
- [ ] 全部 E2E 通过。

---

## 十一、执行要求

现在开始实施 Phase 3-B。

**不要提交 Git Commit，不要创建 PR，不要推送代码。**

由我自行检查和提交。

完成后向我报告：

1. 四项问题分别如何修复。
2. 修改了哪些核心文件。
3. 是否改变现有 Definition 或 Runtime 协议。
4. 是否需要数据迁移。
5. 新增了多少测试。
6. 全部测试的实际执行结果。
7. 仍然存在的技术限制。
8. 如何在浏览器中手工验证四项修改。

不要仅仅报告测试通过，还需要解释关键实现决策。

本阶段的最终目标：

**让 Composition Runtime 在暂停、恢复、事件传播和连接校验等关键边界条件下保持正确、可预测、可恢复，而不改变现有产品的核心使用方式。**
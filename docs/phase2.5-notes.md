# Phase 2.5 笔记：声明式对象

本文如实记录当前状态。"已验证"只指下面写明的验证方式。

## 目标

不为每个新对象写领域模型：用 LLM 产出一份 `DeclarativeObjectDefinition`（纯 JSON），由共享运行时解释执行、共享场景渲染器显示。

## 已实现

- **运行时**（`src/core/declarative`）：定义校验（`validate.ts`，含 `limits.ts` 中的资源上限）、表达式 AST 解释器（无 `eval`）、状态机 / 转移 / 动作原子提交、定时器、计算量、SVG 白名单场景、`ObjectAdapter`（`objectType: "declarative"`）、`createObjectFromDefinition` 工厂。
- **夹具**（`src/fixtures/declarative`）：手写 `traffic-light.ts` 与 `pedestrian-light.ts`。运行时与渲染器中没有针对它们的特判，也没有 TrafficLight 领域类。
- **Workbench**：「加载示例：交通信号灯」按钮；`DeclarativeObjectView` 渲染声明式对象。
- **LLM 契约**：`GenerationResponse` 支持
  - `{ status, blueprint, ... }`（隐式 `target: "existing"`，Phase 2 形态不变）
  - `{ status, target: "existing", blueprint, ... }`（解析后规范化为上一种）
  - `{ status: "success" | "partial", target: "declarative", definition, assumptions, warnings, unsupported? }`
  - 解析阶段只做结构检查（`definition` 必须是对象）；内容由服务层校验。
- **生成服务**：声明式响应经 `validateDefinition` → `createObjectFromDefinition` 之后才进入预览，标准与蓝图 → 工厂一致。校验失败会把问题回馈给模型，最多自动修复 1 次（`maxRepairs` 默认 1，上限 2）。预览结果新增 `target`、`definition`、`summary`（状态、参数、行为、各类计数）。蓝图路径逻辑未改，仅在结果上多了 `target: "existing"`。
- **Prompt**：在内置类型目录之后追加 `buildDeclarativeCapabilityCatalog()`（由 `limits.ts`、表达式 / SVG 白名单常量生成，不硬编码数字）、一个最小示例定义（开关灯，单测确保其可通过校验），并指示模型：内置类型能满足时优先用内置；新的状态机 / 可视对象才用声明式；超出能力则 `unsupported` / `partial`。
- **Mock Provider**：关键词 交通信号灯 / 交通灯 / 红绿灯 / traffic light → 夹具副本（`structuredClone`）；行人 / 人行 / 斑马线 / pedestrian → 行人信号灯夹具。越狱文本仍被拦截，弹簧 / 三角形 / TCP 的启发式未改。
- **创建面板**：示例标签「交通信号灯」；声明式预览显示名称、描述、状态、关键参数、行为、转移 / 事件 / 定时器计数，以及可折叠的原始定义 JSON。确认后以 `declarative` 类型加入对象库。
- **持久化**：记录里单独保存 `definition`（`descriptor.state` 内不重复保存）；恢复 / 导入时重新校验定义，被篡改或不匹配的记录会被跳过并报告（`persistence.test.ts`、`object-store.test.ts`）。

## 验证方式（实际做过的）

- 单元 / 集成测试：契约解析、服务（成功 / partial / 修复 1 次 / 修复后仍失败 / 禁止的场景内容）、Mock 关键词、Prompt 内容、对象库往返、导出导入、篡改拒绝。
- E2E（Mock）：创建面板 → 示例「交通信号灯」→ 生成 → 预览 → 确认 → 看到 SVG 灯、切换阶段、刷新后恢复；行人信号灯同路径。
- 手工夹具路径：Workbench 示例按钮。

## 手工验证记录（用户自己做的，非自动化）

用户使用真实 DeepSeek 模型（经本地代理）手工验证了声明式生成，两个用例均报告为成功：

1. **双色交通信号灯**
2. **无黄灯交通信号灯（带倒计时）**

这是用户的手工验证结论，不是自动化测试，也没有记录成功率、重复次数或模型版本等统计信息；这里不补充任何未经验证的数字。

## 没有做到 / 未声明

- **真实模型验证只有下面「手工验证记录」里的两个用例，没有统计数据。** 自动化测试里声明式 Prompt 只在 Mock（返回夹具）与脚本化响应下跑过；真实模型的成功率 / 稳定性没有测过，也不做声称。
- 数学可视化（函数图像、公式等）未做，表达式 / SVG 白名单就是当前能力边界。
- 声明式对象的"修改已有对象"在本阶段（2.5）没有，已在 Phase 3 实现，见 `docs/phase3-notes.md`。
- 预览不渲染 SVG 场景（只列出摘要 + JSON）；确认创建后才能看到图形。
- 声明式对象的 LLM 失败（超限、禁止元素等）只给出校验信息，没有更细的错误定位 UI。
- Mock 的"行人信号灯"只是第二份手写夹具，用来证明同一运行时可复用，不代表生成能力。

## 复现：用 Mock 创建交通信号灯

1. `pnpm dev`，打开页面（默认 Mock）。
2. 「创建对象」→ 点「交通信号灯」示例 →「生成」。
3. 检查预览（3 个状态、3 个可调时长参数、4 个行为），可展开原始 JSON → 「确认创建」。
4. 对象出现在「我的对象」；点「下一阶段」可看到 红 → 绿 → 黄。

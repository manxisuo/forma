# Forma — Phase 4-B：Interactive Candidate Preview

## 一、本阶段目标

在现有 Phase 4 LLM Composition Generation 基础上，实现完整的交互式组合候选预览。

当前 Forma 已经实现：

Natural Language
→ Composition Planning
→ Object Materialization
→ Port Resolution
→ Connection Validation
→ Candidate Composition
→ 用户确认
→ 正式 Composition Runtime

真实 DeepSeek API 已经完成多个实际场景测试，包括：

- 温度控制系统。
- 智能温室。
- 车辆与行人信号灯协作系统。
- 多对象 Data / Control 组合。

当前系统能够正确规划对象、复用 Definition、生成连接并创建可运行的组合系统。

但是，当前候选预览主要展示结构化的生成结果。隔离 Runtime 在生成验证后已经 dispose，用户确认之前无法真正运行和交互候选系统。

本阶段要解决这个问题。

**核心目标：让用户在正式创建之前，就能够像操作一个真实 Composition 一样运行和测试 AI 生成的候选系统。**

本阶段不重新实现 Composition Generation，不改变已有 Definition、Connection 和 Runtime 的核心语义。

---

# 二、核心产品体验

希望最终实现以下体验。

以智能温室为例。

用户输入：

创建一个智能温室，包含温度传感器、湿度传感器、温控器、风扇、灌溉控制器、灌溉系统，以及温度和湿度显示器。

温度超过 30℃ 时启动风扇，低于 26℃ 时关闭风扇。

湿度低于 40% 时启动灌溉，高于 60% 时关闭灌溉。

AI 完成规划和物化后，进入候选预览。

用户可以：

1. 修改温度传感器的温度。
2. 观察温控器读数变化。
3. 观察风扇是否启动。
4. 修改湿度传感器的湿度。
5. 观察灌溉控制器读数变化。
6. 观察灌溉系统是否启动。
7. 暂停整个系统。
8. 恢复整个系统。
9. 重置整个系统。
10. 查看对象之间的传播记录。
11. 查看每个子对象的运行状态。

用户确认创建后，正式创建组合系统。

用户取消后，整个候选系统及其临时资源被彻底销毁。

注意：预览不是模拟出来的 UI 动画，而是由真实的 CompositeRuntime 驱动。

---

# 三、Phase 4-B.0：架构审查

首先检查现有代码。

重点：

- src/ai/composition/
- src/core/composition/
- src/core/declarative/
- src/core/object/
- src/app/CreateCompositionPanel.vue
- src/app/CompositionView.vue
- src/app/Workbench.vue
- src/core/persistence/
- docs/phase4-notes.md
- docs/phase4-a-notes.md

重点研究当前候选创建流程。

特别检查：

1. CompositionCandidate 的实际结构。
2. 候选 Runtime 当前在哪里创建。
3. 为什么创建后立即 dispose。
4. Composition Runtime 的生命周期。
5. 子对象 Instance 的生命周期。
6. Connection Runtime 的生命周期。
7. Timer Scheduler 的生命周期。
8. Event Dispatcher 的生命周期。
9. Runtime 的 pause / resume / reset / dispose。
10. 正式 Composition 创建和 Persistence 的过程。

需要明确：

当前 Candidate 是否能够直接创建正式 CompositionRuntime？

现有 Runtime 是否允许在候选和正式模式之间转换？

如果不能转换，能否在确认时根据候选 Definition 创建新的正式 Runtime？

不要预设必须采用 Runtime promotion。

请根据实际代码选择安全、简单、可维护的方案。

完成简短的架构审查后直接开始实施，不要停留在报告阶段。

---

# 四、Phase 4-B.1：Candidate Runtime Lifecycle

这是本阶段最重要的基础工作。

## 4.1 建立 Candidate Runtime Session

建议引入：

CandidateRuntimeSession

或者采用当前项目更合适的命名。

其职责是管理一次候选组合预览的完整生命周期。

概念结构：

```typescript
interface CandidateRuntimeSession {
  id: string;

  candidate: CompositionCandidate;

  runtime: CompositeRuntime;

  status:
    | "ready"
    | "running"
    | "paused"
    | "disposed";

  createdAt: number;

  dispose(): void;
}
```

以上只是概念参考。

实际实现应当遵循现有 Composition Runtime 接口，不要机械复制字段。

## 4.2 生命周期要求

```text
Composition Generation
        |
        v
Candidate Composition
        |
        v
Create Candidate Runtime
        |
        v
Initialize Runtime
        |
        v
Candidate Session Ready
        |
        v
Interactive Preview
        |
        +------------------+
        |                  |
        v                  v
    Confirm              Cancel
        |                  |
        v                  v
  Formal Creation      Dispose Session
        |                  |
        v                  v
  Formal Runtime       Release Resources
```

关键要求：

- Candidate Runtime 在整个预览期间持续存在。
- 不允许每次 UI 更新都重新创建 Runtime。
- 不允许因为组件重新渲染而重新创建子对象。
- 不允许每次切换 Inspector 都重新创建 Runtime。
- 候选 Runtime 必须由明确的 Session Owner 管理。
- UI 组件不能成为 Runtime 的隐式所有者。

## 4.3 资源管理

Session 必须管理：

- CompositeRuntime。
- 子对象 Runtime。
- Connection Runtime。
- Data Subscriptions。
- Event Subscriptions。
- Control Ownership。
- Timers。
- Event Queues。
- 其他运行时资源。

dispose 必须幂等。

多次调用 dispose 不得造成异常。

dispose 后不得继续接受新的外部操作。

## 4.4 禁止资源泄漏

重点检查：

- 定时器是否残留。
- 事件订阅是否残留。
- Data Binding 是否残留。
- Control Ownership 是否残留。
- Runtime 是否继续 tick。
- 页面关闭后是否仍然运行。
- 用户重复打开预览是否产生多个 Session。

特别注意：

不能只销毁 Vue 组件，而让底层 Runtime 继续运行。

---

# 五、Phase 4-B.2：Interactive Candidate Runtime

让候选组合真正能够运行。

## 5.1 运行控制

预览界面必须提供：

- 运行。
- 暂停。
- 继续。
- 重置。

遵循现有 CompositeRuntime 的运行语义。

暂停后：

- 不推进组合时钟。
- 不推进子对象时间。
- 不触发周期性行为。
- 不产生新的传播副作用。

恢复后：

- 从暂停时的状态继续。
- 不重复初始化。
- 不重复注册连接。
- 不丢失对象间的控制关系。

重置后：

- 恢复候选系统的初始状态。
- 清除运行过程中产生的临时状态。
- 恢复正确的 Control Ownership。
- 确保所有连接仍然有效。

不能通过销毁并重建所有对象的方式简单实现每次重置，除非当前 Runtime 的设计确实要求如此，并且能保证资源完整释放。

## 5.2 候选预览的时间管理

候选系统应该拥有独立的运行时钟。

要求：

- 不与 Workbench 中其他正式组合共享时钟。
- 不影响已有 Composition。
- 暂停不推进时钟。
- 重置恢复初始时间。
- 取消后停止所有时间推进。

如果现有 Runtime 已经具备这些能力，直接复用。

不要建立第二套模拟时钟。

## 5.3 子对象交互

候选预览必须支持现有子对象的正常交互能力。

例如：

- Slider 修改温度。
- Slider 修改湿度。
- 按钮触发事件。
- 修改对象参数。
- 查看对象状态。
- 观察对象输出。

这些操作必须通过现有对象的公开接口或 Patch 机制完成。

不允许直接修改 DOM 来模拟状态变化。

不允许绕过 Runtime 修改连接目标。

特别注意：

当用户修改温度传感器的温度时，必须经过正常的 Data / Control 传播链路，而不是直接修改温控器或风扇。

---

# 六、Phase 4-B.3：Candidate Preview UI

在现有 CreateCompositionPanel.vue 基础上扩展。

不要重新设计整个应用。

## 6.1 预览模式

建议将现有候选预览划分为两个区域：

### A. 系统结构区域

展示：

- 系统名称。
- 系统描述。
- 对象数量。
- 连接数量。
- 对象列表。
- 对象之间的连接关系。
- Data / Event / Control 类型。

### B. 运行预览区域

展示实际运行中的子对象。

例如：

```text
+------------------------------------------------+
| AI 创建系统：智能温室                         |
+------------------------------------------------+
|                                                |
| 运行预览                                       |
|                                                |
| [运行] [暂停] [继续] [重置]                   |
|                                                |
+------------------------------------------------+
|                                                |
| [温度传感器]        [温控器]                  |
|                                                |
| [温度显示器]        [风扇]                    |
|                                                |
| [湿度传感器]        [灌溉控制器]              |
|                                                |
| [湿度显示器]        [灌溉系统]                |
|                                                |
+------------------------------------------------+
|                                                |
| 连接关系                                       |
|                                                |
| sensor.temperature -> thermostat.temperature  |
| thermostat.command -> fan.power                |
|                                                |
+------------------------------------------------+
|                                                |
| 传播记录                                       |
|                                                |
+------------------------------------------------+
| [取消]                         [确认创建]      |
+------------------------------------------------+
```

这是布局示意。

根据实际屏幕尺寸和现有设计系统调整。

不要照搬这个 ASCII 布局。

## 6.2 复用现有 CompositionView

优先复用 CompositionView 已有能力。

考虑提取共享的组合渲染组件，例如：

- CompositionStage。
- CompositionObjectCard。
- CompositionInspector。
- CompositionConnections。
- CompositionPropagationLog。
- CompositionRuntimeToolbar。

这些只是建议。

如果现有结构已经能够复用，不要为了抽象而抽象。

正式 Composition View 和 Candidate Preview 应尽量使用同一套对象渲染、Inspector 和运行控制组件。

两者的主要区别应该是生命周期和操作权限，而不是两套完全不同的 UI。

## 6.3 Inspector

选中候选对象后，应当显示：

- 对象名称。
- 对象类型。
- 当前状态。
- 当前参数。
- 公开端口。
- 当前运行状态。
- 可交互控件。
- 当前输出。

必须使用对象真实 Definition 和 Runtime State。

不要为预览界面额外维护一套伪造的对象状态。

## 6.4 传播记录

候选预览期间展示实时传播记录。

至少显示：

- 时间。
- 源对象。
- 源端口。
- 目标对象。
- 目标端口。
- Connection 类型。
- 传播结果。

如果当前传播日志已经提供这些信息，直接复用。

避免每次 tick 都刷屏。

保持已有幂等传播语义。

---

# 七、Phase 4-B.4：Confirm / Cancel 语义

这是一个非常重要的架构决策。

需要认真处理候选 Runtime 与正式 Runtime 的转换。

## 7.1 两种可选方案

先检查现有代码，选择一种方案。

### 方案 A：Promote Candidate Runtime

用户确认时，将候选 Session 中的 Runtime 转为正式 Runtime。

优点：

- 可以保留预览期间的实际运行状态。
- 不需要重新初始化对象。
- 可以保持当前时钟和运行状态。

风险：

- Runtime 需要支持 Owner 和生命周期转换。
- 可能存在临时资源转正式资源的复杂性。
- Persistence 和 Workbench 生命周期需要协调。

只有在现有架构支持安全转移时才采用。

### 方案 B：Recreate Formal Runtime

用户确认时：

1. 捕获候选系统当前状态。
2. 生成正式 Composition Definition。
3. 创建正式 Runtime。
4. 将候选状态恢复到正式 Runtime。
5. 验证恢复结果。
6. 保存正式 Composition。
7. 成功后 Dispose 候选 Session。

优点：

- 正式 Runtime 生命周期清晰。
- 候选和正式环境彻底隔离。
- 不需要改变 CompositeRuntime 的核心所有权模型。

风险：

- 需要正确实现状态快照与恢复。
- 需要处理运行中对象的定时器和事件状态。

如果当前系统不支持完整的运行时状态迁移，可以明确采用更简单的语义：

**正式创建时根据候选 Definition 重新创建正式 Runtime，恢复候选对象的可持久化状态，但不保证恢复瞬时事件队列和定时器剩余时间。**

这时必须在 UI 中明确说明：

正式创建后将从当前对象状态重新开始运行，而不是无缝接管候选运行时。

不能假装实现了无损 Runtime 迁移。

## 7.2 确认操作

用户点击「确认创建」时：

1. 检查 Session 是否仍然有效。
2. 暂停候选 Runtime。
3. 执行必要的最终校验。
4. 创建正式 Composition。
5. 创建正式 Runtime 或安全转移候选 Runtime。
6. 完成 Persistence。
7. 确认正式 Runtime 正常。
8. 清理候选资源。
9. 打开正式 Composition View。

任何步骤失败：

- 不得销毁候选 Session。
- 不得产生不完整的正式 Composition。
- 不得污染原 Workbench。
- 保留候选预览，让用户能够重试或取消。
- 显示明确的失败阶段和原因。

特别注意：

如果正式 Runtime 已创建，但 Persistence 失败，必须有明确的回滚策略。

## 7.3 取消操作

用户点击「取消」或关闭创建面板：

- Dispose Candidate Session。
- 停止运行。
- 取消定时器。
- 释放订阅。
- 清理传播队列。
- 释放 Control Ownership。
- 删除临时对象实例。
- 不写入正式 Composition。
- 不修改现有 Workbench。

取消必须幂等。

## 7.4 用户误操作保护

如果候选 Runtime 正在运行，用户尝试关闭窗口或返回：

可以增加轻量确认：

「候选系统仍在运行，退出将销毁当前预览。」

但不要在每次正常操作时反复弹出确认框。

---

# 八、Phase 4-B.5：Candidate State Snapshot

检查现有 Runtime 是否有完整的 Snapshot / Restore 能力。

如果已有，尽可能复用。

如果没有，设计最小必要的候选状态快照。

概念结构：

```typescript
interface CandidateStateSnapshot {
  compositionId: string;

  capturedAt: number;

  runtimeState: unknown;

  children: Array<{
    instanceId: string;
    definitionId: string;
    state: unknown;
  }>;
}
```

实际类型不能使用长期不受约束的 any 或随意的 unknown 转换。

需要根据现有 Definition 和 State Schema 设计。

## 8.1 快照要求

至少考虑：

- 子对象 State。
- 子对象可持久化变量。
- 对象运行状态。
- Composition 级状态。
- 必要的 Control Ownership 恢复信息。

以下内容是否需要快照，要根据现有 Runtime 语义决定：

- 仿真时钟。
- 定时器剩余时间。
- 待处理事件。
- 传播队列。

不能盲目序列化所有运行时内部对象。

特别注意：

事件队列、Timer Handle、Subscription、Callback 等运行时资源不能直接 JSON 序列化。

## 8.2 Restore 后一致性

Restore 后：

- 重新建立连接。
- 重新建立 Control Ownership。
- 验证端口。
- 验证对象状态。
- 默认进入安全的暂停状态，除非现有正式运行语义另有要求。

不能恢复一个表面状态正确、但实际连接已经失效的组合。

---

# 九、Phase 4-B.6：测试

必须使用 Mock Provider 建立确定性测试。

不需要再次调用真实 DeepSeek 来验证本阶段的 Runtime 生命周期。

## 9.1 Unit Tests

至少覆盖：

### Session Lifecycle

- 创建 Session。
- 初始化 Runtime。
- 启动。
- 暂停。
- 恢复。
- 重置。
- Dispose。
- 重复 Dispose。
- Dispose 后禁止操作。

### Runtime Isolation

- Candidate 不影响正式 Composition。
- Candidate 不影响其他 Candidate。
- 不共享仿真时钟。
- 不共享子对象状态。
- 不共享 Control Ownership。

### Interactive Preview

- 修改传感器输入。
- Data Connection 正常传播。
- Control Connection 正常传播。
- Event Connection 正常传播。
- Inspector 状态更新。
- Propagation Log 正确。

### Confirm

- 确认成功。
- 确认后正式 Runtime 正常。
- 状态恢复正确。
- Persistence 成功。
- 候选资源被清理。

### Cancel

- 取消后 Runtime 停止。
- Timer 清理。
- Subscription 清理。
- 不产生正式对象。
- 不影响已有对象。

### Failure Recovery

- 最终校验失败。
- 正式 Runtime 初始化失败。
- Persistence 失败。
- 状态恢复失败。
- 用户重试。
- 用户取消。

## 9.2 Integration Tests

至少测试：

1. 温度控制系统。
2. 智能温室。
3. 车灯与行人灯组合。
4. Spring Display。

要求这些系统都能进入交互式候选预览。

## 9.3 E2E Tests

至少覆盖：

```text
AI 创建系统
    |
    v
生成候选组合
    |
    v
进入交互预览
    |
    v
修改传感器参数
    |
    v
观察对象状态变化
    |
    v
观察传播记录
    |
    v
暂停 / 恢复 / 重置
    |
    v
确认创建
    |
    v
正式系统运行
```

另一个 E2E：

```text
AI 创建系统
    |
    v
生成候选组合
    |
    v
进入交互预览
    |
    v
修改参数
    |
    v
取消
    |
    v
验证没有正式对象
    |
    v
验证没有残留 Runtime
```

---

# 十、性能和稳定性

候选 Runtime 可能包含多个对象和连接。

必须考虑：

- 多个对象同时更新。
- 高频 Data Propagation。
- 高频 Event Propagation。
- UI 订阅频率。
- 大量传播日志。
- 多个候选 Session。
- 长时间预览。
- 页面关闭。
- 浏览器刷新。

建议：

1. 限制传播日志保留数量。
2. 避免每次 tick 导致整个 UI 重渲染。
3. 采用适当的状态订阅粒度。
4. 确保后台 Session 不继续运行。
5. 限制同时存在的候选 Session 数量，第一版可以只允许一个。
6. 对 Session 设置明确的销毁入口。
7. 对异步生成、初始化和销毁进行竞态保护。

不要为了优化性能破坏 Runtime 的正确性。

---

# 十一、明确不属于本阶段的内容

本阶段不实现：

1. Composition 自由画布。
2. 拖拽连线编辑。
3. 修改对象 Definition。
4. Composition Evolution。
5. 多个 Candidate 同时运行。
6. 多用户协作。
7. 云端 Runtime。
8. 分布式仿真。
9. 自动保存候选运行历史。
10. 任意脚本执行。
11. Built-in Object Adapter 的全面重构。
12. 多 Agent。

本阶段只专注：

**候选组合的持续运行、交互预览、确认和取消。**

---

# 十二、UI 设计要求

继续沿用 Forma 当前视觉风格。

保持：

- 米白色背景。
- 清晰的卡片层级。
- 现有深色 SVG 场景风格。
- 绿色作为主要交互色。
- 清晰的状态文字。
- 合理留白。
- 响应式布局。

重点改善候选预览的信息组织。

不要把原有候选生成面板简单拉长。

建议分为：

1. 系统概览。
2. 对象与连接。
3. 实时运行预览。
4. Inspector。
5. 传播记录。
6. 底部操作区。

移动端应当能够使用，不要只针对桌面大屏设计。

---

# 十三、文档与交付

新增：

`docs/phase4-b-notes.md`

记录：

1. 本阶段目标。
2. 原有候选 Runtime 生命周期。
3. 新 Session 架构。
4. Runtime 创建和销毁。
5. Candidate 与 Formal Runtime 的关系。
6. Confirm 语义。
7. Cancel 语义。
8. Snapshot / Restore。
9. 交互预览。
10. 传播日志。
11. 资源清理。
12. 测试结果。
13. 已知限制。
14. 后续建议。

同时更新：

- `docs/phase4-notes.md`
- README

准确区分已实现、已测试和未实现的能力。

---

# 十四、工程约束

继续沿用：

- Vue 3。
- TypeScript strict。
- Vite。
- SVG。
- Vitest。
- Playwright。
- pnpm。

必须保持：

- Typecheck 通过。
- Lint 通过。
- Build 通过。
- Unit Tests 通过。
- E2E Tests 通过。

完整回归：

- 单对象生成。
- DeepSeek Provider。
- Mock Provider。
- Object Evolution。
- Object History。
- Undo / Redo。
- Data Binding。
- Event Binding。
- Control Binding。
- Composition Save / Restore。
- 原有三个 Composition Fixture。
- Phase 4 AI Composition Generation。

Git 操作：

- 不提交 Commit。
- 不创建 PR。
- 不推送代码。
- 保留当前工作区中已有的用户修改。

---

# 十五、开发执行顺序

请按照以下顺序实施：

### P0-1：Runtime 生命周期审查与 Candidate Session

先建立明确的 Session Owner。

解决 Runtime 持续运行、暂停、恢复、重置和 Dispose。

### P0-2：交互式候选预览

复用现有 CompositionView 的对象渲染和 Inspector。

让用户真正能够操作候选子对象。

### P0-3：Confirm / Cancel

实现安全的正式创建、状态处理和候选清理。

这是必须重点测试的部分。

### P0-4：资源隔离和清理

检查 Timer、Subscription、Event Queue、Control Ownership。

确保候选环境不会污染正式环境。

### P1：Snapshot / Restore 完善

根据确认方案实现必要的状态快照和恢复。

### P1：UI 优化与 E2E

完善预览界面，完成完整验收。

开发过程中先完成每个 P0 的测试，再继续下一项。

不要只做 UI，最后才补 Runtime。

---

# 十六、最终验收标准

Phase 4-B 完成后，我希望亲自操作下面的场景：

## 场景 A：智能温室预览

1. 打开 AI 创建系统。
2. 输入智能温室需求。
3. DeepSeek 生成 8 个对象和 6 条连接。
4. 进入候选预览。
5. 修改温度为 35℃。
6. 观察温控器读数。
7. 观察风扇启动。
8. 修改湿度为 30%。
9. 观察灌溉控制器。
10. 观察灌溉系统启动。
11. 查看 Data / Control 传播记录。
12. 暂停整个系统。
13. 修改参数或观察暂停状态。
14. 恢复系统。
15. 重置系统。
16. 再次验证初始状态。

## 场景 B：确认创建

1. 运行候选温室。
2. 将温度修改为 35℃。
3. 观察风扇启动。
4. 点击确认创建。
5. 进入正式 Composition View。
6. 验证正式系统状态与选定的状态转换语义一致。
7. 验证连接正常。
8. 验证正式系统可以继续运行。
9. 保存并刷新页面。
10. 验证恢复正常。

如果采用重建 Runtime 的方式，应准确验证持久化状态恢复，不要求恢复无法持久化的瞬时事件队列。

## 场景 C：取消创建

1. 创建候选智能温室。
2. 进入预览。
3. 修改多个对象。
4. 启动系统。
5. 点击取消。
6. 确认候选 Session 已销毁。
7. 确认没有正式组合被创建。
8. 确认没有残留定时器。
9. 再次打开 AI 创建系统，确认可以正常创建新候选。

---

# 十七、执行指令

现在开始实施 Phase 4-B。

首先检查当前 Git 工作区状态，保护已有未提交修改。

然后检查 Phase 4 现有实现，特别是 Candidate Runtime 为什么在生成后立即 dispose。

根据实际代码确定 Candidate Session 的所有权和生命周期设计。

不要推倒重来。

不要为了实现预览而大规模修改 CompositeRuntime。

尽可能通过组合层和 Session 层完成能力扩展。

**特别强调：候选预览必须运行真实的 CompositeRuntime，不能使用 Mock 状态、静态 SVG 或 UI 假动画冒充真实运行。**

如果某项能力在当前 Runtime 架构中暂时无法实现，请明确指出原因和最小改造方案，不要绕过核心约束。

完成后给出：

1. 架构变化。
2. 新增和修改的文件。
3. Candidate Session 生命周期。
4. Confirm / Cancel 的实际语义。
5. Snapshot / Restore 的实现范围。
6. 资源清理验证。
7. Unit / Integration / E2E 测试结果。
8. 已知限制。
9. 如何手动验收。
10. Git 工作区状态。

不要提交 Git。

开始执行。
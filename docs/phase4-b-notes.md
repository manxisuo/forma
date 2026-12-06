# Phase 4-B 笔记：Interactive Candidate Preview

## 状态

**已实现。** AI 组合候选在确认前由真实 `CompositeRuntime` 驱动交互预览；确认按可持久化快照重建正式 Runtime（非 promote）。

## 本阶段目标

让用户在正式创建之前，像操作真实 Composition 一样运行、修改参数、观察 Data/Control 传播，再确认或取消。

## 原有候选生命周期（4 / 4-A）

```text
generate → CompositeRuntime.create（校验）
        → getSnapshot() → previewState
        → dispose()          ← 面板无运行时
面板确认 → 把 previewState 交给 Workbench
CompositionView → restore → 正式交互
```

候选预览曾是结构摘要；隔离 Runtime 仅用于校验后立即销毁。

## 新 Session 架构

`CandidateRuntimeSession`（[`src/ai/composition/candidate-session.ts`](../src/ai/composition/candidate-session.ts)）是唯一 Session Owner：

- `create(previewState, identity)` → `CompositeRuntime.restore`
- 拥有独立 `SimulationClock`（与 Workbench 正式组合隔离）
- `resume` / `pause` / `reset` / `getSnapshot` / `notifyExternalChange`
- `dispose` 幂等；dispose 后操作抛错

UI（`CandidateCompositionPreview`）创建/销毁 Session，不直接 `new CompositeRuntime`。

生成服务仍保留 create→snapshot→dispose 作为启动校验；交互 Runtime 在预览挂载时二次 restore。

```mermaid
flowchart TD
  gen[GenerationService validate dispose]
  snap[previewState]
  session[CandidateRuntimeSession]
  preview[CandidateCompositionPreview]
  wb[Workbench]
  formal[CompositionView restore]

  gen --> snap
  snap --> preview
  preview --> session
  session -->|confirm live snapshot| wb
  wb --> formal
  session -->|cancel dispose| gone[released]
```

## Confirm 语义（Scheme B）

1. 暂停候选 Runtime。
2. 读取 **live** `getSnapshot()`（含用户改过的参数/状态）。
3. `emit created` → Workbench `activeComposition` + persist。
4. 关闭面板 → 组件卸载 → Session dispose。
5. 正式侧 `CompositionView.restore` 重建 Runtime。

**不**做 Runtime 实例 promote。瞬时事件队列与定时器剩余时间不保证迁移；UI 有说明文案。

确认失败时保留候选 Session，不写正式组合。

## Cancel 语义

- 取消 / 关闭 / 修改需求：销毁 Session（卸载预览组件）。
- 候选运行中关闭时轻量 `confirm` 提示。
- 不写入 `activeComposition`，不影响已有工作台。

## Snapshot / Restore

复用现有 `CompositeInstanceState` + `CompositeRuntime.restore`：

- 子对象 state / 参数 / 变量
- composition `time`、子 running 标志
- restore 后 quiet propagate 重建 Control Ownership
- 正式 restore 时 composition 级 `running` 恒为 false（与既有语义一致）

## 交互预览

- 运行 / 暂停 / 重置
- 子对象 SVG + Inspector 改参（经 Runtime，不绕过连接）
- 连接列表与传播记录（沿用幂等日志上限）

## 资源清理

- dispose：停 clock、dispose 子 Runtime、清 ownership/tracks
- 单候选：`:key="requestId"` 重生即卸旧 Session
- 页面关上面板 → `onBeforeUnmount` dispose

## 测试

- 单元：`candidate-session.test.ts`（生命周期、风扇传播、双 Session 隔离、handoff restore）
- 集成：Mock 生成后 Session 交互；温室 / 路口可进预览
- E2E：Mock 温控 → 候选预览控件 → 确认 / 取消

## 已知限制

- 确认是快照重建，非无缝 Runtime 迁移。
- 第一版仅允许一个候选 Session。
- 未做自由画布 / 多候选并行 / Composition Evolution。

## 手动验收

1. Mock「智能温室」→ 生成 → 候选预览运行。
2. 改温度 / 湿度，观察风扇与灌溉。
3. 暂停 / 继续 / 重置。
4. 确认创建 → 正式 CompositionView。
5. 另开一次 → 改参 → 取消 → 工作台无新组合。

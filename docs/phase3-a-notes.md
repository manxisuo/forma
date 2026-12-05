# Phase 3-A 笔记：Composition Hardening & Generalization

## 状态

Composition MVP 已加固为通用连接基础设施：幂等传播、控制权、错误隔离，以及 Data / Event / Control 三种连接。无 LLM Composition，无通用画布编辑器。

## 加固要点

- 传播幂等：同一连接在源值与动作未变时不重复副作用；日志只记录 `applied` / `failed`（及控制权冲突的 `ignored`），消除 tick 刷屏。
- 控制权：`ControlMode = autonomous | externally-controlled`；同一目标端口拒绝多控制源；`set-running:true` / 无匹配规则时释放。
- 生命周期：`create` / `restore` / `resumeAll` / `pauseAll` / `resetAll` / `dispose`（幂等）；子对象 tick 错误隔离。
- 声明式 Runtime 新增 `setVariable`（Data Binding 写入）。

## 三种连接

| 类型    | 语义                          | Fixture              |
| ------- | ----------------------------- | -------------------- |
| Control | 规则驱动 force-state / 运行门 | `vehicle-pedestrian` |
| Data    | 输出端口写入变量 / 可写参数   | `spring-display`     |
| Event   | 状态边沿 + 可选 `eventMap`    | `traffic-vehicle`    |

## 关键文件

- `src/core/composition/{types,validate,runtime,limits}.ts`
- `src/fixtures/composition/{vehicle-pedestrian,spring-display,traffic-vehicle}.ts`
- `src/fixtures/declarative/{spring-oscillator-lite,number-display,signal-vehicle}.ts`
- UI：Workbench 三个加载按钮；CompositionView 连接列表 / 控制模式 / 传播状态

## 明确不做

十字路口、LLM Composition、跨对象 Evolution、组合级 Revision、完整画布编辑器。

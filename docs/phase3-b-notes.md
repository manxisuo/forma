# Phase 3-B 笔记：Composition Runtime Refinement

修复与加固阶段（非新功能）。保留 Data / Event / Control 与三个 Fixture。

## 1. Runtime Update & Persistence

- `tick()` 在暂停时直接 no-op：不推进时间、不传播、不增加 `version`。
- 外部编辑走 `notifyExternalChange()`（传播 + version++），UI 在 Inspector / 场景事件后调用。
- Workbench 持久化：`debounce 400ms` + `maxWait 2000ms`；`close` / `pagehide` / `unmount` 时 `flush`。

## 2. Restore & Control Ownership

- `restore()` 校验 → 恢复子对象 → 构造组合（强制暂停）→ `syncAfterRestore()` 静默重建控制权 / 轨道。
- 控制权是定义 + 子状态 + 规则的派生状态，不单独持久化 Map。
- 恢复失败会 `dispose` 已创建资源；恢复日志为空（quiet）。

## 3. Event Propagation Safety

- 共享 `EventPropagationContext` + 队列调度级联。
- 预算：`maxEventDepth` / `maxEventProcessed` / `maxEventConnectionVisits`（见 `limits.ts`）。
- 循环与超限写入 `event-guard` 失败诊断，不拖垮应用。

## 4. Port / Connection Validation

- Data：两端必须是 data 端口，且 `dataType` 精确匹配（禁止 event）。
- Event：两端必须是 event；源必须 `state-changed`；目标 `accept-event`。
- Control：目标必须是 control（force-state / running）；源可为 control-compatible 数据输出；禁止 event 源。

## 5. 回归

- Unit：暂停 version、restore 控制权、事件链 / 环、跨类型校验。
- E2E：spring 暂停后 version 稳定并可恢复；traffic-vehicle 事件驱动；车灯+行人灯仍可用。

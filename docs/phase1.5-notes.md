# Phase 1.5 笔记：Object Contract Hardening

## 审计结论（以代码为准）

相对 Phase 1，下列问题在开工时仍然存在：

| 问题                     | 原表现                                                 | 状态                      |
| ------------------------ | ------------------------------------------------------ | ------------------------- |
| 通用校验偏浅             | 不检查类型/范围/重复 key/未知字段/非有限数             | 已修复                    |
| 无领域校验               | hydrate 可接受非法顶点/参数/TCP 状态                   | 已修复                    |
| State vs Properties 歧义 | `properties.k=22` 且 `state.params.k=8` 时静默用 state | 已修复为拒绝              |
| Patch 门禁不足           | 只读/越界/未知行为缺少统一校验                         | 已修复                    |
| TCP 复合行为非原子       | 中途失败返回部分状态                                   | 已修复                    |
| Runtime                  | 三实验各自调用 describe/hydrate/patch                  | 已用轻量 Adapter 统一入口 |

`EventBus` 仍存在但未被实验深度使用；本阶段未强行接入，避免空壳抽象。

## 设计决策

### 1. State 权威，Properties 投影

- **State**：领域模型权威快照，hydrate 只从 state materialize。
- **Properties**：Inspector 可观察投影；可写项必须与 state 投影一致。
- **PropertyDefs**：元数据与交互约束。
- **Patch**：正式修改入口；失败时返回原 state，不部分提交。

冲突策略：**拒绝**，不静默选边。

### 2. 两层校验

```text
unknown input
  → validateDescriptor（通用）
  → validate*Domain（领域 + 投影一致性）
  → materialize
  → describe（恢复后的规范投影）
```

### 3. Runtime 只统一操作协议

`ObjectAdapter` + `restoreWithAdapter` / `applyPatchWithAdapter`：

- describe / validateDomain / materialize / applyPatch

不把几何/物理/协议计算搬进 core。

### 4. TCP 复合行为事务语义

- 成功：提交最终状态（含试运行产生的合法历史）。
- 失败：恢复调用前领域状态；错误信息包含失败步骤。
- 单事件 reject 历史：仅当该行为通过 patch 门禁并进入领域 `applyTcpEvent` 时写入；不可用事件在门禁被拒，不改历史。

## 已实现并测试通过

- 增强 `validateDescriptor`（code/path/message/hint）
- Triangle / Spring / TCP 领域校验
- 权威冲突检测（`authority.ts`）
- Patch 预校验（`patch.ts`）
- Adapter 协议与三实验接入
- TCP `applyTcpComposite` 原子性
- DescriptorDock 走完整 restore（通用+领域）
- 单元测试 31；typecheck / lint / build / e2e

## 未做 / 明确不做

- 未接入 LLM
- 未新增实验对象
- 未引入 Zod / 完整 JSON Schema 文件
- 未做多字段 batch patch API（当前仍是单 op）
- 未把 EventBus 接到 Inspector

## Object Contract 成熟度评价

对 Phase 2（LLM 生成）已具备最低可靠合同：

- 可校验、可拒绝、可恢复、可安全修改
- 权威数据关系清楚

仍缺：对外冻结的 JSON Schema 文档、增量演化 patch 语言、版本 diff/回滚。

## Phase 2 建议

1. 冻结 ObjectDescriptor JSON Schema（或 Zod）作为 LLM 输出合同
2. 让模型只生成 descriptor / patch，由 Runtime 校验后 hydrate
3. 先做“改参数 / 开行为 / 追加只读投影”的最小生成闭环
4. 仍用三个原实验做黄金回归，而不是先造新对象

## 修改文件清单（主要）

- `src/core/object/validate.ts` / `authority.ts` / `patch.ts` / `adapter.ts`
- `src/experiments/{triangle,spring,tcp}/descriptor.ts` / `adapter.ts`
- `src/shared/ui/DescriptorDock.vue`
- 三个 Experiment 视图改走 adapter restore
- 新增/更新测试与 `docs/phase1.5-notes.md`

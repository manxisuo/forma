# Phase 4-A 笔记：Real LLM Validation Preparation

## 状态

Phase 4 Composition 生成流水线已具备真实 DeepSeek 验收准备：无静默 Mock 回退、诊断可观测、目录复用优先于嵌套对象生成。正式端到端验收仍需人工在 OpenAI-compatible 设置下跑通。

## 本阶段目标

- 理清 `UI → createProvider → CompositionGenerationService → Planner / Materializer` 调用链。
- 让真实 Provider 失败显式可见（阶段、物化日志、校验问题、usage）。
- 降低 DeepSeek 常见失败面：坏 JSON 对象生成、口头阈值未落地、路口缺 Control、温室缺灌溉模板。

## 已完成

### Provider 链路

- Mock 与真实路径仅由设置里的 `provider` 分叉；组合服务不自行 `new Mock`。
- 嵌套 `ObjectGenerationService` 复用同一 `LLMProvider`，并传入 `model` / `timeoutMs`。

### 诊断

- 字段：`provider` / `model` / `stages` / `latencyMs` / `usage` / `currentObject` / `materializationLog` / `repairLog` / `validationIssues` / 脱敏 `rawResponse`。
- UI：`CompositionDiagnosticsPanel`；阶段条显示当前物化对象。

### 计划 enrichment 与物化加固

- `parameterOverrides` + NL 解析阈值（温控 / 湿度·灌溉控制器）。
- `enrichVehiclePedestrianCollaboration`：补全车灯→行人 hold / gate Control。
- Planner 标 `generate` 时仍优先 `findMatchingCatalogTemplate`（避免端口话术 / 坏 JSON）。
- Soft match 按最长模板 id，避免 `irrigation-controller` 塌成 `irrigation`。

### 目录与夹具

| 回路     | 模板 |
| -------- | ---- |
| 温度     | `temperature-sensor` / `thermostat` / `fan` |
| 湿度     | `humidity-sensor` / `humidity-controller` / `humidifier` |
| 灌溉     | `humidity-sensor` / `irrigation-controller` / `irrigation` |
| 路口     | `traffic-light` / `pedestrian-light`（组合调初始态） |

Mock「智能温室」= 温度三对象 + 灌溉三对象（六对象 reuse）。

### ControlRule

- Prompt / 契约写明精确 `rules` 形状；`normalizeControlRule` 兼容常见变体后再校验。

## 关键文件

- `src/ai/composition/{diagnostics,materialize,plan-enrich,catalog,prompt,mock,service}.ts`
- `src/app/CompositionDiagnosticsPanel.vue` + `CreateCompositionPanel.vue`
- `src/fixtures/declarative/{humidity-*,humidifier,irrigation*}.ts`
- `src/fixtures/composition/{humidity-control,irrigation-control,vehicle-pedestrian}.ts`
- 提示词：`chatgpt-prompt-P4-A.md`

## 建议人工验收（DeepSeek）

1. 模型设置 → OpenAI-compatible + DeepSeek base URL / model。
2. 「AI 创建系统」：温控、湿度、车灯+行人、智能温室。
3. 诊断中确认 `provider` 非 mock；灌溉相关物化为 **reuse**。
4. 确认创建后运行，检查 Data / Control 行为。

## 明确不做 / 后续

- 不改 Composition 协议与 Runtime 语义核心。
- 不把正式验收结果自动写成“已通过”；温室真实模型仍需再实测。
- 不做组合画布编辑器、Built-in 子对象、并行对象生成编排。

详见总览：`docs/phase4-notes.md`。

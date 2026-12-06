# Phase 4-A 笔记：Real LLM Validation Preparation

## 状态

**已完成。** Phase 4 Composition 生成流水线已具备真实 DeepSeek 验收能力，且「AI 创建系统」各场景已由人工在真实 Provider 下测通。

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

## 人工验收记录（DeepSeek）

「AI 创建系统」各示例场景均已实测通过：

| 场景 | 结果 |
| ---- | ---- |
| 温度控制（复用） | 通过 |
| 湿度控制器（生成） | 通过 |
| 三对象温控 | 通过 |
| 车灯+行人灯 | 通过（Control 协作可观测） |
| 智能温室 | 通过（温度→风扇 + 湿度→灌溉） |
| 不支持（三维太阳系流体） | 通过（正确返回 unsupported） |

验收要点：诊断中 `provider` 为 openai-compatible / DeepSeek；关键子对象以 catalog **reuse** 为主；确认创建后 Data / Control 行为符合预期。

## 关键文件

- `src/ai/composition/{diagnostics,materialize,plan-enrich,catalog,prompt,mock,service}.ts`
- `src/app/CompositionDiagnosticsPanel.vue` + `CreateCompositionPanel.vue`
- `src/fixtures/declarative/{humidity-*,humidifier,irrigation*}.ts`
- `src/fixtures/composition/{humidity-control,irrigation-control,vehicle-pedestrian}.ts`
- 提示词：`chatgpt-prompt-P4-A.md`

## 明确不做 / 后续

- 不改 Composition 协议与 Runtime 语义核心。
- 不做组合画布编辑器、Built-in 子对象、并行对象生成编排。
- Phase 4 总览见 `docs/phase4-notes.md`；下一阶段工作另开提示词。

# Phase 4 笔记：LLM Composition Generation

## 状态一览

| 项目 | 状态 |
| --- | --- |
| 架构审查（4.0） | 已完成 |
| CompositionPlan + Planner + Catalog + Validator | 已实现（Mock 验证） |
| Object Materialization（reuse / generate） | 已实现 |
| Port / Connection Resolution | 已实现 |
| Candidate Preview + Confirm / Atomic Apply | 已实现 |
| UI「AI 创建系统」 | 已实现 |
| Mock 闭环（温控 / 车灯行人） | 已实现并单测 |
| 真实 DeepSeek 验证 | **准备完成（4-A）；正式验收待人工** |
| Phase 4-A 诊断 / Provider 链路 | 已完善 |
| 完整智能温室（温度 + 灌溉） | Mock 六对象 reuse 闭环；真实模型待再验收 |

## 4.0 架构审查结论

### 可复用能力

- **LLM**：`LLMProvider` + `OpenAICompatibleProvider` + `MockLLMProvider`；生成 / 演化共用 `buildRepairMessage`。
- **单对象生成**：`ObjectGenerationService`（prompt → parse → validate → preview，从不自动入库）。
- **组合运行时**：`CompositeObjectDefinition` / `validateComposition` / `CompositeRuntime`；子对象**仅为声明式**。
- **端口**：写在每个 `CompositeChild.ports` 上，经 `PortBind` 映射；无独立 PortProvider。
- **持久化**：组合快照在 Workbench `forma.composition.active.v1`。
- **UI 模式**：创建 / 演化 / 组合均为「预览 → 用户确认 → 正式采纳」。

### 本阶段边界

- 优先声明式子对象；Built-in Adapter 不接入 Composition。
- LLM 只产出结构化计划；ID、校验、Runtime、正式创建由 Forma 负责。
- 复用 = 复用 Definition，每次组合创建独立 Instance（嵌入克隆）。
- 不做：组合画布编辑器、跨对象演化、组合级 Revision、并行对象生成编排。

### 流水线

```text
User NL
  → CompositionPlanner（LLM：CompositionPlan）
  → Plan Validator + port-ref check
  → Materializer（reuse 模板 / generate → ObjectGenerationService 或嵌入定义）
  → Port & Connection Resolver → CompositeObjectDefinition
  → validateComposition + CompositeRuntime.create（隔离候选）
  → Preview（不写正式持久化）
  → User Confirm → Workbench activeComposition + persist
```

## 关键文件

- `src/ai/composition/`：`types`、`catalog`、`plan-validate`、`contract`、`prompt`、`mock`、`materialize`、`resolve`、`diagnostics`、`service`
- `src/fixtures/declarative/{temperature-sensor,thermostat,fan}.ts`
- `src/fixtures/composition/temperature-control.ts`
- `src/app/CreateCompositionPanel.vue` + Workbench「AI 创建系统」

## CompositionPlan 协议（要点）

- `objects[]`：`plannedId`、`source: reuse|generate`、`reuseRef` / `generationSpec`、`ports[]`（含真实 `bind`）
- `connections[]`：用 `plannedId` + `portId`；`control` 必须带 `rules`
- Planner 响应：`success | partial | unsupported | clarification`（与单对象生成同族）

## Capability Catalog

`buildCompositionCapabilityCatalog()` 从声明式夹具模板生成摘要（id / 描述 / 建议端口），外加连接类型与 `COMPOSITION_LIMITS`。不把全部历史实例塞进 Prompt。

## Mock 行为

- 关键词「温度控制 / 温控…」→ 温控三对象；「智能温室 / 灌溉+温度」→ 温控 + 灌溉六对象 reuse；「湿度控制」→ 湿度三对象。
- 「车灯+行人 / 路口」→ 复用 vehicle-pedestrian 端口与 control 规则。
- 三维 / 流体等 → `unsupported`。
- Mock **不是**语言模型；经与真实模型相同的校验与 Runtime 路径。
- DeepSeek 若把 `irrigation_system` 标成 generate：物化阶段按 catalog 软匹配落到 `irrigation` 模板，避免嵌套对象生成坏 JSON。

## 验证方式（已做）

- 单元：Mock 计划校验、温控端到端 preview、高温开风扇 / 低温关风扇、路口 control 计划、unsupported。
- Typecheck 通过。

## Phase 4-A：真实 Provider 验收准备

### 调用链（无静默 Mock 回退）

```text
UI buildProvider()  ← settings.provider 决定 mock | openai-compatible
  → CompositionGenerationService(provider)
      → provider.generate  (Planner / 自动修复)
      → materializePlanObjects(..., provider, { model, timeoutMs })
          → reuse: 本地模板（不调 LLM）
          → generate: ObjectGenerationService(同一 provider) + model/timeout
      → resolve + validateComposition + CompositeRuntime.create
```

- Mock 与真实路径仅由 `createProvider(settings, apiKey)` 分叉；组合服务不自行 new Mock。
- 嵌套对象生成复用同一 `LLMProvider` 实例，并显式传入 `model` / `timeoutMs`。

### 复用模板时的参数覆盖

复用（如 thermostat）不会自动带上用户口头阈值。现支持：

- 计划字段 `parameterOverrides`（物化时写入参数 `default` / `initial.parameters`）
- Prompt 要求真实模型在用户给出数值时填写 overrides
- Forma 侧 `enrichPlanFromUserRequest`：从 NL 解析「超过 / 低于」并补全温控器阈值（不覆盖模型已写的值）

### 诊断字段

- `provider` / `model` / `stages` / `latencyMs`
- `usage`（仅在 API 返回时累加；不估算）
- `currentObject` / `materializationLog`（plannedId、source、成败、耗时）
- `repairLog`（次数、阶段、原因）
- `validationIssues` / `errors` / 脱敏后的 `rawResponse`
- UI：`CompositionDiagnosticsPanel` + 阶段条显示当前物化对象

### 建议人工验收（DeepSeek）

1. 模型设置 → OpenAI-compatible + DeepSeek base URL / model + 代理或直连。
2. 「AI 创建系统」依次点：温度控制（复用）、湿度控制器（生成）、三对象温控、车灯+行人灯、智能温室。
3. 每次展开「组合生成诊断」，确认 `provider` 非 mock、物化日志与（若有）token。
4. 确认创建后运行系统，检查 Data/Control 行为。

---

## DeepSeek 与 ControlRule

真实模型曾返回不合规的 `rules`（缺少 `then.kind`、`when.equals` 非标量等），Mock 因复用手写夹具不受影响。

已做：

- Prompt / 契约中写明 **ControlRule 精确形状**与错误示例。
- 计划校验阶段深度检查 `rules`，并 `normalizeControlRule` 兼容常见变体（如 `{ "force-state": "on" }`、`when: "on"`）。
- 规范化后的 plan 再进入物化 / `validateComposition`；无法规范化则在规划阶段失败并触发自动修复。

## 已知限制 / 后续

- DeepSeek 端到端温室（温度+灌溉）仍需再实测一轮。
- 候选预览 UI 以结构摘要为主；确认后才进入完整 `CompositionView` 交互运行（隔离 Runtime 在生成时已创建并立即 dispose，确认用 snapshot）。
- `generate` 路径依赖 `ObjectGenerationService`；温控 / 湿度 / 灌溉优先 `reuse` 模板。
- Built-in 对象仍不能作为组合子对象。

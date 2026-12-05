# Forma Phase 4-A：Real LLM Validation Preparation

现在开始为 Phase 4-A 的真实 DeepSeek API 端到端验收做准备。

本任务不是开发新的 Composition 功能，而是检查和完善现有真实模型测试条件。

## 一、检查真实 Provider 调用链

检查以下流程：

Natural Language
→ CompositionPlanner
→ Object Materialization
→ ObjectGenerationService
→ Port Resolution
→ Connection Validation
→ Candidate Composition

确认：

1. Planner 使用当前配置的真实 DeepSeek Provider。
2. 新对象生成使用真实 DeepSeek Provider。
3. 自动修复使用真实 Provider。
4. 不存在意外回退到 Mock Provider 的情况。
5. Mock 和真实 Provider 的调用路径清晰可区分。

## 二、完善诊断信息

确保能够定位：

- 当前 Provider 和模型。
- 当前生成阶段。
- 当前处理的对象。
- LLM 请求失败。
- JSON 解析失败。
- Definition Validator 失败。
- Connection Validator 失败。
- ControlRule 规范化失败。
- 自动修复次数及结果。
- 最终生成结果。

如果 API 返回 usage 信息，记录 prompt_tokens、completion_tokens 和 total_tokens。

不要自行估算并冒充真实 Token 使用量。

禁止记录 API Key 或其他敏感配置。

## 三、检查错误处理

重点检查：

- HTTP 错误。
- 请求超时。
- JSON 格式错误。
- LLM 返回 markdown 代码围栏。
- 非法 CompositionPlan。
- 非法 DeclarativeObjectDefinition。
- ControlRule 格式不规范。
- 自动修复达到最大次数。
- 部分对象生成失败。
- Connection Resolution 失败。

错误应能定位到具体阶段和对象。

## 四、测试准备

检查现有 UI 是否足以完成以下真实模型测试：

1. 温度控制系统（对象复用）。
2. 全新湿度控制器（对象生成）。
3. 三对象温度控制系统。
4. 车辆与行人信号灯协作系统。
5. 智能温室（多对象组合）。

如有必要，增加轻量级诊断能力，但不要增加不必要的 UI。

## 五、约束

- 不修改现有 Composition 协议。
- 不修改现有 Runtime 核心语义。
- 不影响 Mock Provider。
- 不影响已有单对象生成和 Evolution。
- 不提交 Git。
- 不创建 PR。

完成后报告：

1. 真实 Provider 调用链。
2. 是否存在 Mock 回退。
3. 已完善的诊断信息。
4. 发现的问题。
5. 修改文件。
6. 测试结果。
7. 建议的人工验收步骤。

现在开始检查和实施。
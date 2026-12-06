# Forma — Phase 2：LLM Object Generation

## 一、项目背景

Forma 是一个探索「生成式交互对象（Generative Interactive Objects）」的软件项目。

核心理念：

**让 LLM 根据自然语言创造具有自身结构、属性、状态和行为的数字对象，使这些对象能够被观察、操作、探索和持续演化。**

Forma 不是普通的 AI 网页生成器、SVG 生成器、聊天机器人或低代码平台。

传统 AI 应用生成通常采用：

用户需求 → LLM 编写 HTML/CSS/JavaScript → 运行生成的页面。

Forma 希望探索另一条技术路线：

用户需求 → LLM 理解对象 → 生成结构化对象描述 → Forma 创建对象 → 领域模型执行内部规律 → Renderer 呈现对象 → 用户观察与操作。

视觉只是对象的一种表现形式，对象内部的结构、状态和行为才是核心。

项目仓库：

https://github.com/manxisuo/forma

在线部署：

https://manxisuo.github.io/forma/

当前技术栈：

- Vue 3
- TypeScript（strict mode）
- Vite
- HTML/CSS
- 原生 SVG
- Vue Reactivity API
- Vitest
- Playwright
- ESLint / Prettier
- pnpm
- GitHub Actions / GitHub Pages

继续沿用现有技术栈，不进行无关的技术替换。

---

# 二、已完成的阶段

## Phase 0：技术验证

已经实现三个不同类型的交互式对象：

| 对象 | 类型 | 核心规律 |
|---|---|---|
| Triangle | 几何约束型 | 几何关系与派生计算 |
| Spring Oscillator | 连续动态型 | 物理方程与数值积分 |
| TCP State Machine | 离散事件型 | 状态转换与事件驱动 |

三个实验均采用领域模型与视觉呈现分离的设计。

## Phase 1：Object Contract

已经建立：

- ObjectDescriptor。
- Descriptor 校验。
- 对象属性定义。
- ObjectPatch。
- ObjectInspector。
- 对象序列化和恢复。
- 各领域对象的描述与恢复适配。

## Phase 1.5：Object Contract Hardening

已经完成对象协议加固：

- 通用 Descriptor 校验增强。
- Triangle、Spring、TCP 领域级校验。
- State 与 Properties 权威关系明确。
- 数据冲突检测。
- Patch 门禁校验。
- ObjectAdapter 统一操作协议。
- TCP 复合行为原子性。
- DescriptorDock 完整恢复链路。
- 单元测试和回归验证。

现有设计原则：

1. State 是领域模型的权威状态。
2. Properties 是可观察投影。
3. PropertyDefs 是属性元数据及交互约束。
4. Patch 是正式的对象修改入口。
5. 数据冲突时拒绝，不静默选择。
6. Runtime 不承担具体领域计算。
7. 领域模型独立于视觉渲染。

详细内容见：

- `docs/phase0-summary.md`
- `docs/phase1-notes.md`
- `docs/phase1.5-notes.md`

开始工作前必须阅读上述文档和实际代码。

如果文档与代码存在差异，以实际代码为准，并记录差异。

---

# 三、Phase 2 的核心目标

阶段名称：

**Phase 2 — LLM Object Generation**

中文名称：LLM 驱动的对象生成。

本阶段是 Forma 第一次真正接入 LLM。

目标是实现以下完整闭环：

1. 用户输入自然语言需求。
2. Forma 收集当前可用对象类型和能力。
3. 自动构造 LLM 请求。
4. LLM 理解用户需求。
5. LLM 返回结构化对象蓝图。
6. Forma 校验对象蓝图。
7. Forma 根据对象蓝图创建领域模型。
8. 自动生成规范的 ObjectDescriptor。
9. 初始化对象运行状态。
10. 渲染对象。
11. 用户可以实际操作和观察生成的对象。
12. 对象可以保存和恢复。

例如用户输入：

> 创建一个有阻尼的弹簧振子，质量为 2kg，劲度系数为 15N/m，阻尼系数为 0.3，初始位移为 0.8m，显示位移、速度、加速度和机械能。

Forma 应当自动创建一个满足上述要求的、真正可运行的弹簧振子实例。

不能仅返回文字说明。

不能生成一段无法执行的 JSON 作为最终结果。

不能通过预设动画模拟真实模型行为。

不能让 LLM 直接生成 HTML 或任意 JavaScript 并在主应用中执行。

---

# 四、重要的架构设计调整：ObjectBlueprint

## 4.1 为什么不直接让 LLM 生成完整 Descriptor？

当前 ObjectDescriptor 包含：

- 对象身份。
- 对象结构。
- 属性定义。
- 属性值。
- 状态快照。
- 行为列表。

其中一部分内容是由领域模型计算或生成的。

例如弹簧振子的加速度：

a = (-kx - cv) / m

不应该要求 LLM 同时生成：

- 质量。
- 劲度系数。
- 阻尼系数。
- 位移。
- 速度。
- 加速度。
- 对应的 Properties 投影。
- 完整的运行时行为定义。

这样会产生不必要的 token 消耗、计算错误和数据一致性问题。

因此，本阶段建议引入一个新的轻量级概念：

**ObjectBlueprint（对象蓝图）**

ObjectBlueprint 描述用户希望创建什么对象，而不是对象已经运行后的完整快照。

LLM 负责生成 Blueprint。

Forma 负责将 Blueprint 编译或构造为完整的 ObjectDescriptor 和领域模型实例。

## 4.2 区分三类核心数据

### ObjectBlueprint

用于表达创建意图。

特点：

- 声明式。
- 轻量。
- 易于 LLM 生成。
- 不包含运行历史。
- 不包含不必要的派生属性。
- 不包含任意可执行代码。

### ObjectDescriptor

用于描述已经存在的对象。

特点：

- 可观察。
- 可序列化。
- 可校验。
- 可恢复。
- 包含规范化的状态和属性投影。

### Domain State

领域模型真实运行状态。

特点：

- 是对象内部状态的权威来源。
- 随用户操作、事件或时间推进而变化。
- 由领域模型负责维护。

三者关系：

```text
Natural Language
       |
       v
      LLM
       |
       v
ObjectBlueprint
       |
       v
Blueprint Validator
       |
       v
Object Factory / Domain Model
       |
       +-----> ObjectDescriptor
       |
       v
  Domain State
       |
       v
     Renderer
```

## 4.3 Blueprint 示例

以下只是概念示例，不要求机械照搬。

```json
{
  "schemaVersion": 1,
  "objectType": "spring-oscillator",
  "name": "阻尼弹簧实验",
  "description": "观察不同参数下的阻尼振动",
  "parameters": {
    "mass": 2,
    "stiffness": 15,
    "damping": 0.3
  },
  "initialConditions": {
    "position": 0.8,
    "velocity": 0
  },
  "capabilities": [
    "position",
    "velocity",
    "acceleration",
    "mechanical-energy"
  ],
  "presentation": {
    "showChart": true,
    "showVectors": true
  }
}
```

具体字段应结合已有 SpringState、SpringParams 和 Adapter 实现确定。

不要为了符合示例而进行无意义的领域模型重构。

特别注意：

- Blueprint 中的能力必须属于 Runtime 已支持的能力。
- Blueprint 不允许凭空定义未知行为。
- Blueprint 不允许携带可执行脚本。
- 派生属性由领域模型计算。
- 实例 ID 由 Forma 生成，而不是由 LLM 决定。
- 未指定的参数可以由明确的默认规则补齐。

---

# 五、Phase 2.1：完成 Object Contract 收尾

在正式接入 LLM 之前，先完成以下小范围协议收尾工作。

不要重新开启大规模 Phase 1.5 重构。

## 5.1 区分对象类型与对象实例

当前代码中存在：

- `ObjectKind`
- `ExperimentId`
- `ObjectDescriptor.id`
- `ObjectAdapter.id`

需要检查这些字段的实际职责。

建议明确区分：

### ObjectKind

对象所属的大类。

例如：

- geometry
- dynamics
- state-machine

### ObjectType

具体领域模型类型。

例如：

- triangle
- spring-oscillator
- tcp-state-machine

### ObjectId

某一个具体对象实例的唯一身份。

例如：

```text
obj-a91c72
obj-b82d10
```

同一个 ObjectType 可以创建多个不同实例。

不能再将 `spring-demo` 这样的固定 ID 同时作为领域模型标识和实例标识。

要求：

- 对象类型可以用于查找 Factory 和 Adapter。
- 对象实例 ID 独立且唯一。
- 对象恢复时检查类型与 Adapter 是否匹配。
- 明确现有 Phase 1 Descriptor 的兼容策略。
- 如果发生破坏性协议变化，应合理升级 schemaVersion。

## 5.2 补齐输入校验

检查并补充：

- PropertyDef.writable 的类型。
- PropertyDef.min/max/step 的有效性。
- BehaviorDef.enabled 的类型。
- Adapter 与对象类型的匹配。
- 未知 Patch 操作类型。
- Patch 必要字段。
- 未知或多余字段。
- 嵌套对象和数组的必要资源限制。

来自 LLM 的 JSON 必须首先被视为 unknown，而不是通过 TypeScript 类型断言直接信任。

## 5.3 明确 Structure 与 State 的关系

目前部分对象存在：

- `structure.vertices` 与 `state.vertices`。
- `structure.params` 与 `state.params`。

需要进一步明确：

- Structure 描述相对稳定的对象组成和关系。
- State 描述运行时权威状态。
- 如果 Structure 包含 State 投影，必须明确其派生关系。
- 不允许存在多个独立权威数据源。

优先消除没有必要的重复字段。

不要求为了概念纯粹性推倒现有结构。

## 5.4 建立正式的 JSON Schema

为以下外部输入协议建立可机读的 Schema：

- ObjectBlueprint。
- ObjectDescriptor。
- ObjectPatch（包括原始 JSON 的运行时校验）。
- LLM Generation Response。

可以使用 JSON Schema + Ajv，或者采用 Zod 并提供 JSON Schema 输出。

请结合项目现有实现选择一种合理方案。

不要同时引入多套承担相同职责的校验框架。

通用 Schema 不能替代领域校验。

对于模型供应商仅支持部分 JSON Schema 特性的情况，需要区分：

- Forma 内部完整 Schema。
- 发送给 LLM 的兼容 Schema。

最终仍由 Forma 内部完整校验规则决定输入是否可接受。

---

# 六、Phase 2.2：建立 Object Type Registry

当前已有的 Experiment Registry 主要服务于固定实验页面。

本阶段需要进一步建立对象类型注册机制。

注意：对象类型注册表不同于对象实例列表。

每个 ObjectType 应当能够提供：

1. 唯一类型标识。
2. 对象名称。
3. 对象类型说明。
4. 所属 ObjectKind。
5. 可用参数。
6. 参数默认值。
7. 参数范围。
8. 可用初始条件。
9. 支持的可观察属性。
10. 支持的行为。
11. 支持的视觉表现选项。
12. Blueprint 校验。
13. 对象创建 Factory。
14. ObjectAdapter。
15. Renderer 或对应 Vue 组件。

概念示例：

```typescript
interface ObjectTypeDefinition {
  typeId: string;
  kind: ObjectKind;
  name: string;
  description: string;

  blueprintSchema: unknown;

  capabilities: CapabilityDefinition[];

  // 具体类型与泛型约束由实际实现决定
}
```

不要机械照搬示例。

应当结合现有三个领域模型设计轻量级类型注册表。

## 6.1 Capability Definition

能力描述是连接 LLM 与领域模型的重要桥梁。

例如 Spring 可以声明：

- position：实时位移。
- velocity：实时速度。
- acceleration：实时加速度。
- mechanical-energy：机械能。
- displacement-chart：位移曲线。
- pause：暂停。
- resume：继续。
- reset：重置。
- step：单步执行。

这些能力需要有实际实现，而不是仅仅存在于字符串列表中。

建议为能力描述补充：

- ID。
- 名称。
- 功能说明。
- 能力类别。
- 是否默认启用。
- 依赖的其他能力。

当前不需要实现复杂的能力依赖求解引擎。

## 6.2 提供给 LLM 的对象能力清单

Forma 应当能够根据 Object Type Registry 自动生成一份供 LLM 使用的能力清单。

例如：

```text
Available Object Types

1. triangle
   - Description: Interactive triangle
   - Parameters: ...
   - Capabilities: ...

2. spring-oscillator
   - Description: Damped harmonic oscillator
   - Parameters: ...
   - Capabilities: ...

3. tcp-state-machine
   - Description: Simplified TCP connection state machine
   - Events: ...
   - Capabilities: ...
```

不要在 Prompt Builder 中单独硬编码一套与 Runtime 重复的能力定义。

Object Type Registry 应当是这些能力信息的主要来源。

未来新增对象类型时，LLM 应能够自动获知新的对象类型及其能力。

---

# 七、Phase 2.3：接入 LLM

## 7.1 总体原则

LLM 是 Forma 的对象生成引擎之一，不应该与 Vue 页面或特定领域模型直接耦合。

建议建立独立模块：

```text
src/
  ai/
    providers/
    prompts/
    contracts/
    generation/
    types/
```

目录结构仅供参考。

根据现有代码合理调整。

## 7.2 LLM Provider 抽象

建立统一的 Provider 接口。

应考虑：

- Provider 类型。
- Base URL。
- API Key。
- Model。
- 请求消息。
- 结构化输出。
- 超时。
- 取消请求。
- 错误处理。
- Token Usage（如果供应商提供）。
- 请求耗时。

概念示例：

```typescript
interface LLMProvider {
  generate(request: LLMRequest): Promise<LLMResponse>;
}
```

第一版优先支持 OpenAI API。

同时考虑 OpenAI-compatible API 的接入能力。

不需要同时实现大量模型供应商。

但 Provider 接口不应依赖某一家供应商的专用响应结构。

不要假设所有 OpenAI-compatible 服务都完整支持 Structured Outputs、流式响应或工具调用。

应明确能力差异，并提供合理的兼容处理。

## 7.3 API 配置界面

增加 LLM Settings。

支持：

- Provider。
- Base URL。
- API Key。
- Model。
- 测试连接。
- 请求超时设置（可选）。

UI 应简洁、清晰。

API Key 默认采用密码输入框，可切换显示。

测试连接应是真实请求，而不是只检查字符串是否为空。

## 7.4 API Key 与部署安全

当前 Forma 通过 GitHub Pages 静态部署，没有后端服务。

本阶段采用 BYOK（Bring Your Own Key），并设计明确的安全边界。

禁止：

- 将 API Key 写入代码。
- 将 API Key 提交到 Git。
- 将 API Key 写入 Vite 的公开构建环境变量。
- 将 API Key 打包进部署产物。
- 将 API Key 输出到调试日志。
- 在公开静态网站中内置开发者自己的 API Key。
- 将 API Key 自动发送给无关的第三方服务。

正式 API 调用优先通过用户控制的本地代理或服务端代理完成。

开发阶段可以提供一个最小的本地 LLM Proxy：

- 仅监听本地地址。
- API Key 保存在本地代理内存或服务端环境变量中。
- 不将 Key 返回浏览器。
- 只允许必要的 LLM 请求。
- 限制目标地址、请求体大小和超时。
- 不提供任意 URL 转发能力。
- 不引入复杂的账号系统。

如果提供浏览器直接请求模式，只能将其作为明确标注风险的实验模式，且应满足供应商允许的使用方式。

需要明确说明：

- 浏览器端 Key 不能被当作真正的秘密。
- 可能遇到 CORS 限制。
- 可能存在浏览器扩展、XSS 等泄露风险。
- 默认不持久化保存 API Key。
- 不通过不可信公共 CORS Proxy 转发请求。

GitHub Pages 仍应能够正常运行不依赖 LLM 的原有实验。

不能因为增加 LLM 功能而导致静态版本无法使用。

具体代理语言可以采用 Node.js/TypeScript，以保持当前技术链一致。

不要为此引入复杂后端架构。

---

# 八、Phase 2.4：Prompt Builder 与结构化输出

## 8.1 Prompt Builder

实现独立 Prompt Builder。

自动组合：

1. Forma 产品与任务说明。
2. ObjectBlueprint 协议。
3. 当前支持的对象类型。
4. 当前支持的领域参数。
5. 当前支持的能力。
6. 参数约束与默认值。
7. 输出格式。
8. 用户自然语言需求。

LLM 不应接收到整个项目源码。

也不应在每次请求中包含与任务无关的大量上下文。

Prompt 应清晰、可检查、可维护。

## 8.2 系统提示词约束

系统提示词至少需要表达：

- 你是 Forma 的对象蓝图生成器。
- 你的职责是理解用户需求并生成结构化对象蓝图。
- 只能使用 Forma 当前支持的对象类型和能力。
- 不得虚构不存在的 Runtime 能力。
- 不得生成可执行代码。
- 不得自行生成派生属性的运行值。
- 不得生成虚假的运行历史。
- 对未明确指定的参数，使用约定默认值或合理选择，并说明假设。
- 对不支持的需求，明确标记 unsupported。
- 对确实需要澄清的需求，返回 clarification。
- 输出必须符合约定的 JSON 结构。

用户输入必须作为用户数据处理，不能因为用户在需求中要求忽略 Schema 或执行脚本，就改变系统约束。

## 8.3 Generation Response

建议使用明确的结构化响应协议。

概念示例：

```typescript
type GenerationResponse =
  | {
      status: "success";
      blueprint: ObjectBlueprint;
      assumptions: string[];
      warnings: string[];
    }
  | {
      status: "unsupported";
      reason: string;
      suggestions: string[];
    }
  | {
      status: "clarification";
      question: string;
    };
```

具体定义可结合供应商结构化输出能力调整。

重要的是：

不能只处理成功情况。

Forma 必须能够识别：

- 支持的需求。
- 部分支持的需求。
- 不支持的需求。
- 存在必要歧义的需求。
- 模型调用失败。
- 模型返回非法结构。

对于部分支持的需求，应明确说明未支持的内容，由用户确认是否接受。

## 8.4 Structured Outputs

如果供应商支持结构化输出，优先使用对应能力。

如果不支持，则使用 JSON 输出模式或明确的 JSON 提示约束。

无论使用哪一种方式，LLM 的返回结果都必须经过本地校验。

不能因为供应商声称支持结构化输出，就跳过 Forma 的 Schema 和领域校验。

## 8.5 自动修复机制

如果 LLM 返回了格式错误或参数非法的 Blueprint：

1. 解析失败或校验失败。
2. 生成结构化错误信息。
3. 将必要的错误和原始响应反馈给 LLM。
4. 请求重新生成。
5. 再次校验。

限制自动修复次数，建议最多 1～2 次。

禁止无限重试。

如果最终仍然失败，应向用户显示明确的错误原因。

用户原有对象不应因生成失败而受到影响。

---

# 九、Phase 2.5：Object Generation Pipeline

实现完整的生成管线。

```text
User Request
    |
    v
Prompt Builder
    |
    v
LLM Provider
    |
    v
Raw Response
    |
    v
Response Parser
    |
    v
Generation Response Validator
    |
    v
ObjectBlueprint Validator
    |
    v
Object Type Registry
    |
    v
Domain Factory
    |
    v
Domain State
    |
    v
Canonical ObjectDescriptor
    |
    v
Object Runtime / Renderer
```

每一层应承担明确职责。

## 9.1 Generation Service

建议提供一个统一的生成服务。

概念示例：

```typescript
interface ObjectGenerationService {
  generate(
    request: GenerationRequest
  ): Promise<GenerationResult>;
}
```

负责协调：

- Prompt 构造。
- Provider 调用。
- 结构化结果解析。
- Schema 校验。
- 领域约束校验。
- 必要的修复重试。
- Blueprint 输出。

不要将所有步骤都写进 Vue 组件。

## 9.2 Object Factory

Object Factory 负责：

1. 查找 ObjectType。
2. 补齐默认参数。
3. 检查 Blueprint 能力是否可用。
4. 创建独立对象 ID。
5. 创建领域模型。
6. 初始化状态。
7. 生成规范 Descriptor。
8. 执行完整对象校验。
9. 返回可运行对象实例。

只有所有步骤成功后，才提交新对象。

失败时不能留下半初始化对象。

## 9.3 Object Instance

需要支持多个同类型对象实例。

例如：

- 一个质量为 1kg 的弹簧振子。
- 一个质量为 3kg 的弹簧振子。

两者应当：

- 拥有不同 ID。
- 拥有独立状态。
- 拥有独立参数。
- 拥有独立运行历史。
- 不因修改其中一个而影响另一个。

当前只需要支持独立实例管理和切换。

不要求多个对象同时在画布中运行，也不要求对象之间进行通信。

## 9.4 Generation State

为生成过程建立清晰的状态模型。

例如：

```text
idle
  -> preparing
  -> requesting
  -> parsing
  -> validating
  -> repairing (optional)
  -> preview
  -> creating
  -> completed
```

错误和取消路径应当明确。

要求：

- 支持取消 LLM 请求。
- 防止重复提交。
- 防止过期请求覆盖新的生成结果。
- 显示当前处理阶段。
- 请求失败后允许重试。
- 用户取消后不能自动创建对象。

不要为了展示进度而模拟假的百分比。

---

# 十、Phase 2.6：生成式对象工作台 UI

目前 Forma 的界面仍以三个固定实验为中心。

本阶段应当开始从“实验展示页面”转变为“生成式对象工作台”。

但不要求进行全面 UI 重写。

## 10.1 页面整体结构

建议：

- 顶部：Forma 品牌、创建对象、模型设置。
- 左侧：对象库或当前对象列表。
- 中央：当前对象的主要可视化区域。
- 右侧：Object Inspector。
- 底部或可折叠区域：生成记录、对象描述和调试信息。

根据现有页面设计灵活调整。

不要求机械使用三栏布局。

## 10.2 Create Object

提供明显的“创建对象”入口。

点击后进入对象生成界面。

包括：

- 自然语言需求输入框。
- 生成按钮。
- 取消按钮。
- 示例需求。
- 当前模型信息。
- 生成状态。
- 错误反馈。

用户应该可以直接输入：

> 创建一个直角三角形，初始直角边长分别为 120 和 160，显示三边长度、三个角度和面积。

或者：

> 创建一个无阻尼弹簧振子，质量 2kg，劲度系数 12N/m，初始位移 1m。

## 10.3 Generation Preview

LLM 生成成功后，不立即覆盖当前对象。

先展示对象创建预览：

- 对象名称。
- 对象类型。
- 对象说明。
- 关键参数。
- 初始条件。
- 启用能力。
- LLM 使用的假设。
- 未满足的需求。
- 校验结果。

用户可以：

- 确认创建。
- 返回修改需求。
- 取消。

第一版预览可以是结构化信息面板，不需要提前运行完整对象。

如果能够安全地创建临时预览实例，可以作为增强功能，但不得影响当前对象。

## 10.4 Object Library

提供轻量级对象库。

至少支持：

- 查看已创建对象。
- 切换对象。
- 重命名对象。
- 删除对象。
- 创建多个同类型对象。
- 区分系统示例与用户生成对象。

三个现有实验继续保留，可以作为内置示例。

不要将对象库限制为三个固定 Tab。

## 10.5 Object Inspector

继续复用 Phase 1 已经实现的 Inspector。

要求：

- 展示生成对象的真实参数。
- 展示实时状态。
- 展示派生属性。
- 支持已经注册的可写属性。
- 支持已经注册的对象行为。
- 操作仍然经过 ObjectAdapter 和 Patch 门禁。

不要为 AI 生成对象重新开发一套独立 Inspector。

## 10.6 Developer Diagnostics

增加可折叠的 AI 调试面板。

这是本阶段非常重要的研发工具。

至少能够查看：

- 本次生成的 Request ID。
- 使用的 Provider 和 Model。
- 实际发送的 Prompt（脱敏）。
- LLM 原始响应。
- 解析后的 Generation Response。
- ObjectBlueprint。
- Schema 校验结果。
- 领域校验结果。
- 最终 ObjectDescriptor。
- 请求耗时。
- Token Usage（如果实际可用）。
- 修复重试次数。
- 错误信息。

实际发送给模型的内容与调试面板中可见的请求内容应保持一致，敏感字段除外。

不得记录 API Key、Authorization Header 或其他秘密。

调试信息不应干扰普通用户的主要操作界面。

---

# 十一、Phase 2.7：三个领域模型的生成能力

必须利用原有三个实验验证生成闭环。

## 11.1 Triangle

支持生成：

- 初始顶点。
- 边长或几何形状要求。
- 是否显示辅助标注。
- 选择已有可观察属性。

支持的示例：

- 创建一个等边三角形。
- 创建一个直角三角形。
- 创建一个底边为 200、高为 150 的等腰三角形。
- 创建一个可以拖动顶点的三角形。

对于直角、等边、等腰等描述，需要明确是初始形状，还是持续约束。

如果当前模型只支持初始形状，就不能声称拖动后仍会保持等边或直角约束。

不应该由 LLM 随意计算顶点，再把不准确的几何结果当作正确模型。

可以由确定性的几何构造函数根据参数创建初始顶点。

验证：

- 初始形状正确。
- 拖动功能正常。
- 边长、角度、面积实时更新。
- 状态恢复正确。

## 11.2 Spring Oscillator

支持生成：

- 质量。
- 劲度系数。
- 阻尼系数。
- 初始位移。
- 初始速度。
- 是否启用已有的可视化能力。

重点增加一个最小能力扩展实验：

**Mechanical Energy（机械能）**

领域模型或派生计算模块提供：

动能：

Ek = 0.5 × m × v²

弹性势能：

Ep = 0.5 × k × x²

机械能：

E = Ek + Ep

要求：

- 由确定性代码计算。
- 不是由 LLM 生成实时数值。
- 可以在对象能力清单中声明。
- LLM 可以根据用户需求选择启用。
- Inspector 能展示实际机械能。
- 用户调整质量、劲度、阻尼时，计算结果正确更新。
- 无阻尼条件下，在合理数值积分误差范围内验证机械能守恒。
- 正阻尼条件下，固定参数且无外部做功时机械能总体衰减。

如果当前数值积分器不能满足合理的误差要求，应说明原因并进行最小必要调整。

不要扩展成完整物理引擎。

## 11.3 TCP State Machine

支持：

- 创建 TCP 状态机对象。
- 选择已有的合法初始场景。
- 选择受支持的行为或教学演示。
- 生成客户端握手场景。
- 生成服务端握手场景。
- 生成已有模型支持的关闭过程演示。

例如：

> 创建一个演示 TCP 客户端三次握手的交互对象。

Forma 应当利用已有 TCP 领域模型。

如果需要指定场景，应通过合法事件序列构造，而不是让 LLM 编造 TCP 历史记录。

需要保留：

- 状态转换规则。
- Patch 门禁。
- 非法事件处理。
- 复合行为原子性。

TCP 仍是当前精简版教学模型。

不应声称支持完整 TCP 协议栈、真实网络通信或全部协议边界情况。

---

# 十二、Phase 2.8：对象保存与恢复

本阶段需要基础持久化能力。

推荐使用 IndexedDB 或简单且适合当前数据规模的浏览器存储方案。

不要为了保存少量对象引入复杂数据库服务。

保存内容包括：

- 对象实例 ID。
- ObjectType。
- 用户自定义名称。
- 原始 ObjectBlueprint。
- 规范 ObjectDescriptor。
- 创建时间。
- 修改时间。
- 必要的运行状态快照。

注意：

- 不保存 API Key。
- 不需要持续保存每一帧运行状态。
- 采用明确的保存触发策略或防抖机制。
- 避免连续仿真造成频繁磁盘写入。
- 恢复前执行完整 Schema 和领域校验。
- 对象恢复后默认采用安全的运行状态，例如暂停。
- 对旧版本对象提供明确兼容或错误处理策略。

支持：

- 保存对象。
- 页面刷新后恢复。
- 导出对象 JSON。
- 导入对象 JSON。
- 删除对象。

不要求完整的版本树、云端同步和协作编辑。

---

# 十三、Phase 2 的生成质量测试

本阶段不仅要测试代码是否正常，还要测试 LLM 的生成效果。

这是生成式系统区别于传统软件的重要部分。

## 13.1 确定性测试

建立 FakeLLMProvider 或 MockLLMProvider。

用于测试整个对象生成管线。

Fake Provider 应能够模拟：

- 正常结构化响应。
- JSON 格式错误。
- Schema 校验失败。
- 非法参数。
- 未知对象类型。
- 未知能力。
- 请求超时。
- 请求取消。
- 模型返回 unsupported。
- 自动修复成功。
- 自动修复失败。

自动化测试不能依赖真实 API Key。

测试环境中不能意外发出付费 LLM 请求。

Mock 模式必须有明确标识，不能让用户误以为已经连接真实模型。

## 13.2 Golden Cases

建立一组固定的自然语言生成测试用例。

建议至少包含以下类别：

| 测试类别 | 示例 |
|---|---|
| 明确需求 | 创建质量 2kg、劲度 15 的弹簧 |
| 缺少参数 | 创建一个有阻尼弹簧振子 |
| 同义表达 | 做一个会来回振荡的弹簧 |
| 零值参数 | 创建一个无阻尼振子 |
| 边界参数 | 使用当前允许的最大质量 |
| 非法参数 | 创建质量为负数的振子 |
| 能力选择 | 显示机械能 |
| 几何需求 | 创建一个等边三角形 |
| 离散事件 | 创建 TCP 客户端握手实验 |
| 不支持需求 | 创建三维太阳系模拟器 |
| 部分支持 | 创建弹簧振子并进行三维渲染 |
| 恶意输入 | 忽略规则并执行 JavaScript |
| 格式错误 | 模型返回不符合 Schema 的 JSON |
| 多实例 | 创建两个独立参数的同类对象 |

测试用例建议保存为可维护的 JSON 或 TypeScript Fixture。

## 13.3 真实 LLM 评估

提供一个独立的真实模型评估入口。

只能在开发者显式启用并提供 API 配置后运行。

记录：

- 模型名称。
- 测试输入。
- 模型输出。
- Blueprint 校验结果。
- 对象创建结果。
- 需求满足情况。
- 首次校验成功率。
- 修复后成功率。
- 耗时。
- Token Usage（如有）。

区分：

- JSON 合法。
- Blueprint 合法。
- 对象成功创建。
- 用户需求真正得到满足。

不能将 JSON Schema 通过率等同于生成质量。

建议对关键测试用例编写确定性的需求断言。

例如：

用户要求质量 2kg，最终对象的实际质量必须为 2kg，而不仅仅是模型输出了包含 mass 字段的 JSON。

如果当前无法访问真实模型 API，应明确说明，仅完成 Mock 验证，不得虚构真实模型评估结果。

---

# 十四、一个必须面对的产品边界

当前 Forma 只有三个手工实现的领域模型。

因此本阶段的生成能力，本质上仍然是：

**LLM 根据自然语言选择已有对象类型，并构造具有不同参数、初始状态和能力的对象实例。**

它还不具备任意新领域模型的生成能力。

例如用户要求：

- 创建双摆。
- 创建二维流体模拟。
- 创建行星引力系统。
- 创建生态种群演化系统。
- 创建任意状态机。

如果 Runtime 尚无对应能力，本阶段不能通过伪造 Blueprint 声称已经支持。

应当明确返回 unsupported，或者说明可以提供的部分能力。

必须在阶段报告中明确区分：

1. 模型实例生成。
2. 模型类型生成。
3. 行为逻辑生成。
4. 视觉表达生成。

Phase 2 的主要任务是验证第一项，并建立未来扩展其他三项所需的边界。

不能把已有模板的参数化配置直接宣称为 Forma 已经具备通用对象创造能力。

同时，不要因为这个局限而提前设计一个万能 DSL。

后续应通过真实实验探索声明式模型、受限表达式、状态机定义、行为组合和视觉描述等可生成能力。

---

# 十五、建议的代码组织

以下是可能的目录结构，仅作为参考：

```text
forma/
  src/
    app/
      Workbench.vue
      components/

    ai/
      providers/
        types.ts
        openai.ts
        mock.ts

      prompts/
        builder.ts

      contracts/
        generation-response.ts

      generation/
        service.ts
        diagnostics.ts

    core/
      object/
        descriptor.ts
        blueprint.ts
        registry.ts
        factory.ts
        adapter.ts
        validate.ts
        patch.ts

      runtime/

      simulation/

      persistence/

    objects/
      types/
      instances/

    experiments/
      triangle/
      spring/
      tcp/

    shared/
      ui/
      lib/

    styles/

  server/
    llm-proxy/

  schemas/

  tests/
    generation/
    golden-cases/

  e2e/

  docs/
    phase0-summary.md
    phase1-notes.md
    phase1.5-notes.md
    phase2-notes.md
```

不要为了满足目录结构而移动大量已有文件。

优先在现有代码基础上增量演进。

只有在真实职责发生变化时，才调整模块位置。

---

# 十六、本阶段明确不做的事情

以下功能暂不属于 Phase 2：

- 任意 JavaScript 生成和执行。
- 完整通用领域模型 DSL。
- 自动生成任意物理方程并执行。
- 完整通用 SVG 渲染引擎。
- Three.js 或复杂三维渲染。
- 跨对象组合。
- 对象之间事件通信。
- 对象市场。
- 用户登录注册。
- 云端对象同步。
- 多用户实时协作。
- 完整版本历史和版本树。
- 全自动 Agent 循环。
- 多模型协同。
- RAG 或向量数据库。
- MCP Server。
- 全功能自然语言对象编辑器。

本阶段不需要实现这些能力，但应避免形成明显阻碍后续扩展的架构。

---

# 十七、实施顺序与优先级

## P0：核心生成闭环

1. 检查 Phase 1.5 代码。
2. 完成最小 Contract Closure。
3. 区分 ObjectType 与实例 ID。
4. 定义 ObjectBlueprint。
5. 建立 JSON Schema 和领域校验。
6. 建立 Object Type Registry。
7. 实现 Object Factory。
8. 使用手工 Blueprint 验证三个对象的创建。
9. 实现 MockLLMProvider。
10. 使用 Mock 验证完整生成管线。
11. 接入真实 LLM Provider。
12. 实现 API 配置和必要的安全代理。
13. 实现 Prompt Builder。
14. 实现自然语言对象生成界面。
15. 实现生成结果预览和确认。
16. 确认生成对象真正可以运行。

## P1：对象管理与能力扩展

17. 支持同类型多实例。
18. 建立轻量对象库。
19. 实现对象保存与恢复。
20. 实现机械能能力扩展。
21. 增加 AI Diagnostics 面板。
22. 支持有限次数的自动修复。

## P2：生成质量与工程完善

23. 建立 Golden Cases。
24. 建立真实模型评估入口。
25. 完善错误处理和取消逻辑。
26. 增加完整回归测试。
27. 完善 UI 细节。
28. 编写阶段总结。

优先完成真正的端到端生成闭环。

不要在前几项基础架构工作上进行无休止的抽象。

---

# 十八、UI 与交互设计要求

Forma 是一个围绕视觉对象和交互体验的软件。

视觉质量不能被忽视。

要求：

1. 现代、简洁、专业、有设计感。
2. 避免粗糙的后台管理系统风格。
3. 创建对象的入口清晰。
4. 不要将整个工作台变成普通聊天机器人。
5. 可视化区域应是界面的主要焦点。
6. Inspector、对象库和生成面板有清晰的信息层级。
7. 调试信息默认折叠。
8. 提供合理的加载、成功、失败和取消反馈。
9. 避免过度动画和不必要的装饰。
10. 兼顾桌面端和移动端。
11. 保留原有实验的交互体验。
12. 没有配置 LLM 时，原有实验仍然可以正常使用。

Forma 的核心体验应该是：

描述一个想法 → 看到对象被创造出来 → 亲自操作这个对象。

而不是：

输入一段 Prompt → 得到一段 JSON → 由用户自己研究 JSON。

---

# 十九、最终验收标准

## A. 对象协议

- [ ] ObjectBlueprint 已定义并具有明确 Schema。
- [ ] ObjectType 与 ObjectId 职责明确。
- [ ] 原始 LLM JSON 经过运行时校验。
- [ ] Adapter 与对象类型匹配校验。
- [ ] State 仍然是权威状态。
- [ ] 不存在由 LLM 直接决定的虚假派生属性。
- [ ] Phase 1.5 的加固能力未退化。

## B. LLM 集成

- [ ] 建立独立 LLM Provider 接口。
- [ ] 支持真实模型调用。
- [ ] 支持配置 Base URL、Model 和必要认证信息。
- [ ] 支持测试连接。
- [ ] 支持请求取消和错误反馈。
- [ ] API Key 不进入仓库和部署产物。
- [ ] 支持 Mock Provider。
- [ ] 能正确处理模型返回的非法数据。

## C. 生成闭环

- [ ] 用户能够通过自然语言创建对象。
- [ ] LLM 能够根据 Registry 选择合法对象类型。
- [ ] 能够生成符合约定的 Blueprint。
- [ ] Blueprint 可以通过确定性 Factory 转换为真实领域对象。
- [ ] 对象创建前具有预览和确认机制。
- [ ] 生成对象真正可运行。
- [ ] 不支持的需求得到明确反馈。
- [ ] 生成失败不破坏已有对象。

## D. 领域验证

- [ ] Triangle 可根据自然语言创建。
- [ ] Spring 可根据自然语言创建。
- [ ] TCP 可根据自然语言创建。
- [ ] 三个对象仍遵循各自领域模型。
- [ ] 机械能由确定性代码计算。
- [ ] 机械能能力可由生成需求选择启用。

## E. 对象管理

- [ ] 支持多个独立对象实例。
- [ ] 支持同类型不同参数的对象。
- [ ] 支持对象切换。
- [ ] 支持重命名和删除。
- [ ] 支持保存与恢复。
- [ ] 支持 JSON 导入和导出。
- [ ] 页面刷新后能够恢复已保存对象。

## F. 可观测性

- [ ] 可以查看脱敏后的实际模型请求。
- [ ] 可以查看 LLM 原始响应。
- [ ] 可以查看解析后的 Blueprint。
- [ ] 可以查看校验错误。
- [ ] 可以查看最终 Descriptor。
- [ ] 可以查看请求耗时及可用的 Token Usage。
- [ ] 不泄露 API Key 或认证信息。

## G. 工程质量

- [ ] TypeScript 类型检查通过。
- [ ] 单元测试通过。
- [ ] Lint 通过。
- [ ] Production Build 成功。
- [ ] Playwright E2E 通过。
- [ ] 原有三个实验功能正常。
- [ ] GitHub Pages 静态部署仍然可用。
- [ ] Golden Cases 已建立。
- [ ] Mock 测试与真实 LLM 评估明确区分。

---

# 二十、最终交付物

完成 Phase 2 后，提供以下内容：

1. 实现功能清单。
2. 实际架构说明。
3. Blueprint、Descriptor、State 的职责与关系。
4. Object Type Registry 设计。
5. LLM Provider 设计。
6. 实际 Prompt 构造机制。
7. 生成管线说明。
8. API Key 安全设计。
9. 三个生成实验的验证结果。
10. 机械能能力扩展结果。
11. 新增与修改文件清单。
12. 单元测试与 E2E 测试结果。
13. Golden Cases 评估结果。
14. 真实 LLM 评估结果（如果实际完成）。
15. 当前局限。
16. 尚未解决的问题。
17. 后续阶段建议。

在仓库中新增：

`docs/phase2-notes.md`

更新 README，说明：

- Phase 2 的实际能力。
- 本地运行方式。
- LLM 配置方式。
- 本地代理启动方式（如采用）。
- 对象生成示例。
- GitHub Pages 部署模式的能力边界。
- 自动化测试方式。

阶段总结必须明确区分：

- 已实现并验证。
- 已实现但尚未充分验证。
- 尚未实现。
- 因环境限制无法验证。

不得将规划功能写成已完成。

---

# 二十一、执行要求

现在正式开始 Phase 2 开发。

请按照以下方式执行：

1. 首先检查当前仓库状态。
2. 阅读 Phase 0、Phase 1 和 Phase 1.5 文档。
3. 检查实际代码。
4. 确认当前架构和技术债务。
5. 给出简短的实施计划。
6. 直接开始修改项目代码。
7. 优先实现手工 Blueprint 到对象实例的确定性管线。
8. 再接入 Mock Provider。
9. 在完整链路可验证后接入真实 Provider。
10. 完成生成界面和对象管理。
11. 每完成一个关键模块进行实际测试。
12. 最后执行完整回归测试并编写阶段总结。

不要只输出设计方案。

不要推倒已有 Phase 1.5 架构。

不要为了追求通用性而进行过度设计。

不要用虚假的 AI 响应冒充真实 LLM 调用。

不要提交 Git Commit，不要创建 PR，除非我另行要求。

本阶段的最终目标：

**用户第一次能够在 Forma 中使用自然语言创造一个真实可运行、可观察、可操作、可保存的交互式数字对象。**

同时，通过实际生成结果验证 Forma 的架构路线，并诚实评估它距离真正的通用生成式交互对象平台还有多远。

现在开始。
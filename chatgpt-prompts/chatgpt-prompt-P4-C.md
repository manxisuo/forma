# Forma — Phase 4-C：Generalized Capability Catalog

**阶段名称：Generalized Capability Catalog**

**核心目标：让 Forma 能够自动发现、理解、检索和复用已有对象能力。**

项目仓库：https://github.com/manxisuo/forma

当前阶段：Phase 4-B 完成后进入本阶段。

---

# 一、阶段背景

Forma 已经具备以下能力：

## 1. 单对象创建

- Built-in Objects。
- Declarative Objects。
- LLM 声明式对象生成。
- Definition Validation。
- DeepSeek Provider。
- Mock Provider。

## 2. Object Evolution

- ObjectEvolutionPatch。
- Structured Diff。
- Preview / Confirm。
- Revision / History。
- Undo / Redo。

## 3. Object Composition

- ObjectPort。
- Data / Event / Control Connection。
- Connection Validator。
- CompositeRuntime。
- Control Ownership。
- Event Propagation Protection。
- Persistence / Restore。

## 4. LLM Composition Generation

已经实现：

- Composition Planner。
- CompositionPlan。
- Capability Catalog 基础实现。
- Object Materialization。
- Object Reuse。
- Port Resolution。
- Connection Generation。
- Candidate Validation。
- Mock 完整生成闭环。
- 真实 DeepSeek 多场景测试。

## 5. Interactive Candidate Preview

Phase 4-B 已经完成或正在完成：

- Candidate Runtime Session。
- 候选组合持续运行。
- 子对象交互。
- 实时传播观察。
- Confirm / Cancel。
- 状态快照与恢复。
- 资源隔离和清理。

开始本阶段前，必须检查 Phase 4-B 的实际代码和交付文档，以当前代码为准。

不要假设尚未验证的能力已经完成。

---

# 二、Phase 4-C 要解决的问题

目前 Forma 已经能够：

1. 根据自然语言生成对象。
2. 将多个对象组合成系统。
3. 复用已有的对象 Definition。

但是，当前 Capability Catalog 仍然存在通用化不足的问题。

如果对象能力主要来自预先编写的 Fixture 或静态模板，就会产生以下限制：

### 问题 A：新对象无法自动进入能力目录

用户通过 LLM 创建了一个新的温度传感器。

它具有：

- temperature。
- accuracy。
- status。

但 Planner 不一定能够在下一次系统规划时发现它。

### 问题 B：能力描述与真实 Definition 可能不一致

如果 Catalog 中保存了一份独立的对象描述，而对象 Definition 后来发生变化，就可能出现：

- Catalog 显示存在某个端口，但 Definition 已经删除。
- Catalog 显示某个能力，但对象实际不支持。
- 端口类型与实际 Definition 不一致。
- 对象已经被删除，但 Catalog 仍然保留记录。

### 问题 C：对象检索不够智能

用户可能提出：

创建一个可以测量环境温度的智能温室。

但已有对象可能叫：

- Temperature Sensor。
- Ambient Temperature Monitor。
- Environment Thermometer。

不能仅依赖对象名称进行匹配。

### 问题 D：复用判断不够可靠

即使对象名称相似，也不代表它真的适合复用。

例如：

- 一个温度传感器输出摄氏度。
- 另一个输出华氏度。

它们语义相近，但可能需要转换。

又例如：

- 一个对象只能输出温度。
- 另一个对象还支持校准和精度参数。

Planner 应当知道这些差异。

**本阶段的目标是建立一个由真实 Definition 驱动的、可自动更新的对象能力发现与检索机制。**

---

# 三、核心设计原则

## 3.1 Definition 是唯一事实来源

这是本阶段最重要的原则。

对象的真实能力必须来自：

- Object Definition。
- 实际注册信息。
- ObjectPort Definition。
- 已有能力描述字段。
- 已验证的行为和参数 Schema。

Catalog 只是这些信息的派生索引。

禁止维护一份与 Definition 脱节的独立对象数据库。

原则：

```text
Object Definition
       |
       v
Capability Extractor
       |
       v
Capability Catalog
       |
       v
Semantic Retrieval
       |
       v
Composition Planner
```

Catalog 可以重建。

Catalog 可以更新。

Catalog 可以删除并重新生成。

但 Definition 才是事实来源。

## 3.2 复用 Definition，不默认共享 Instance

继续保持现有设计：

- Definition 可以复用。
- Instance 默认独立创建。
- 每个 Instance 拥有独立 Runtime State。
- 不同组合之间不能意外共享运行状态。
- 修改一个 Instance 不得意外修改其他 Instance。

不要因为本阶段增强对象检索，就改变现有实例生命周期语义。

## 3.3 优先使用确定性机制

对象能力提取应尽可能通过代码确定性完成。

例如：

- 端口来自 Definition。
- 端口类型来自 Definition。
- 参数来自 Definition Schema。
- 对象类型来自 Registry。
- Definition ID 来自实际对象定义。

LLM 可以辅助生成语义描述，但不能代替真实结构。

## 3.4 不过度设计

本阶段不需要：

- 独立向量数据库。
- 外部搜索服务。
- 云端知识库。
- 复杂 RAG 平台。
- 多 Agent 检索系统。

优先使用本地确定性索引和轻量级语义检索。

如果当前对象数量很少，可以先采用结构化过滤 + 关键词匹配 + 简单语义评分。

只有在实际规模和测试结果证明必要时，才引入 Embedding。

---

# 四、Phase 4-C.0：现有架构审查

首先检查：

```text
src/core/object/
src/core/declarative/
src/core/composition/
src/ai/composition/
src/core/persistence/
src/fixtures/
```

重点检查：

1. Object Definition 的统一结构。
2. Built-in Object Registry。
3. Declarative Object Registry。
4. Definition 的创建、更新和删除流程。
5. ObjectPort 的真实来源。
6. Capability Catalog 当前实现。
7. Composition Planner 如何获取 Catalog。
8. Object Reuse Resolver 的实现。
9. Definition Validation。
10. Persistence 和 Restore。
11. Phase 4-B 的资源管理和候选对象处理。

需要回答：

- 当前有哪些 Definition 注册入口？
- 所有已创建的 Declarative Definition 是否可以被发现？
- Built-in Definition 是否具有统一访问接口？
- 用户创建的 Definition 保存在哪里？
- Definition 更新后如何通知 Catalog？
- 删除 Definition 后如何清理索引？
- 是否存在重复 Definition？
- 复用引用是否稳定？

输出简短的架构审查记录，然后直接实施。

不要停留在分析报告。

---

# 五、Phase 4-C.1：Capability Model

建立统一的对象能力描述模型。

建议命名：

`ObjectCapability`

概念结构：

```typescript
interface ObjectCapability {
  id: string;

  definitionId: string;

  definitionVersion?: string;

  name: string;

  description: string;

  objectType: string;

  source:
    | "builtin"
    | "declarative";

  capabilities: CapabilityFeature[];

  ports: CapabilityPort[];

  parameters: CapabilityParameter[];

  tags: string[];

  limitations: string[];

  metadata: {
    createdAt?: number;
    updatedAt?: number;
  };
}
```

以上仅为设计参考。

必须优先检查当前项目是否已有相似类型。

不要为了引入新名称而创建重复模型。

## 5.1 CapabilityFeature

描述对象能够完成的事情。

例如：

```typescript
{
  id: "measure-temperature",
  name: "Measure Temperature",
  description: "Measures ambient temperature"
}
```

再例如：

```typescript
{
  id: "control-motor",
  name: "Control Motor",
  description: "Controls motor power and direction"
}
```

能力描述应该尽可能来自 Definition 中的真实信息。

如果需要补充语义描述，可以由 LLM 根据 Definition 生成，但必须作为可更新的描述性元数据保存。

不能把 LLM 生成的描述当作经过验证的执行能力。

## 5.2 CapabilityPort

必须反映真实 ObjectPort。

至少包含：

- Port ID。
- Port Name。
- Direction。
- Kind。
- Data Type。
- Description。
- 是否必需。
- 其他当前协议已经定义的约束。

不得复制一份与实际 Port 不一致的数据。

## 5.3 CapabilityParameter

描述对象可配置参数。

例如：

Temperature Sensor：

- initialTemperature。
- minTemperature。
- maxTemperature。
- accuracy。

Thermostat：

- upperThreshold。
- lowerThreshold。

参数结构必须来自真实 Definition Schema。

---

# 六、Phase 4-C.2：Capability Extractor

建立：

`CapabilityExtractor`

职责：

从现有 Object Definition 中自动提取能力信息。

输入：

```text
Object Definition
```

输出：

```text
ObjectCapability
```

## 6.1 提取内容

至少包括：

1. Definition ID。
2. 对象名称。
3. 对象描述。
4. 对象类型。
5. 对象来源。
6. 公开端口。
7. 端口方向。
8. 端口类型。
9. 参数定义。
10. 支持的行为。
11. 能力特征。
12. 已知限制。

## 6.2 提取原则

真实结构必须确定性提取。

例如：

Port 不允许让 LLM 自己重新编写。

如果 Definition 中没有声明某个端口，Catalog 就不能声称它拥有该端口。

LLM 可以生成补充描述：

```text
这个对象用于测量环境温度，
可以向其他对象提供温度数据。
```

但必须以实际端口和参数为依据。

## 6.3 Built-in 与 Declarative 统一

尽量通过统一的 Definition Adapter 或 Capability Extractor 接口完成提取。

不要在 Catalog 中为每一种对象类型编写大量特殊判断。

如果 Built-in Objects 当前缺少必要的统一接口：

- 先实现最小适配。
- 不进行大规模 Adapter 重构。
- 明确记录暂不支持的类型。
- 不得伪造不存在的能力。

---

# 七、Phase 4-C.3：Capability Catalog

建立或完善：

`ObjectCapabilityCatalog`

它负责管理所有可以被 Planner 使用的对象能力。

## 7.1 核心接口

建议提供：

```typescript
interface ObjectCapabilityCatalog {
  discover(): Promise<void>;

  register(definitionId: string): void;

  update(definitionId: string): void;

  unregister(definitionId: string): void;

  get(definitionId: string): ObjectCapability | undefined;

  list(): ObjectCapability[];

  rebuild(): Promise<void>;
}
```

实际实现应考虑现有同步/异步模型。

不要机械采用上述签名。

## 7.2 自动发现

Catalog 应当能够发现：

- 内置对象。
- 用户通过 LLM 创建的对象。
- 用户已有的声明式对象。
- 从其他组合中引用的对象 Definition。
- 其他通过正式 Registry 注册的 Definition。

注意：

组合中的子对象 Instance 不应重复注册为新的 Definition。

同一个 Definition 被多个组合引用，也不应该重复出现多个能力记录。

## 7.3 增量更新

以下操作发生时，Catalog 应保持一致：

- 创建 Definition。
- 更新 Definition。
- 删除 Definition。
- 导入 Definition。
- 恢复 Definition。
- 修改 Definition 版本。

优先采用现有 Registry 的事件机制或明确的服务层调用。

不要在每次查询时扫描所有对象并重新提取。

## 7.4 一致性校验

增加：

`CapabilityCatalogValidator`

检查：

- Definition 是否存在。
- Definition 是否有效。
- Catalog ID 是否匹配。
- Port 是否仍然存在。
- Port 类型是否一致。
- Parameter 是否一致。
- 是否存在重复记录。
- 是否存在失效记录。

## 7.5 重建能力

必须支持：

```text
Rebuild Catalog
```

删除派生索引后，可以从真实 Definition 完整重建。

重建结果应该与增量更新后的结果一致。

这是验证 Catalog 没有成为第二份事实来源的重要手段。

---

# 八、Phase 4-C.4：Capability Retrieval

这是本阶段最重要的 AI 集成能力。

建立：

`CapabilityRetriever`

目标：

根据用户的自然语言需求，从 Catalog 中找出最适合的对象。

## 8.1 检索策略

采用分层检索：

### 第一层：结构化过滤

根据：

- Object Type。
- Port Kind。
- Port Direction。
- Data Type。
- 必要参数。
- 已知限制。

排除明显不符合要求的对象。

### 第二层：关键词匹配

根据：

- Name。
- Description。
- Tags。
- Capability Features。

计算关键词匹配程度。

### 第三层：语义匹配

必要时可以增加 LLM 辅助语义判断。

例如：

用户要求：

```text
一个能够测量空气温度的对象
```

可能匹配：

- Temperature Sensor。
- Ambient Thermometer。
- Environment Monitor。

但是语义相似不代表结构一定兼容。

最终必须再次进行真实 Definition 和 Port 校验。

## 8.2 检索结果

建议：

```typescript
interface CapabilitySearchResult {
  capability: ObjectCapability;

  score: number;

  matchReasons: string[];

  warnings: string[];

  compatibility: "compatible" | "partial" | "incompatible";
}
```

具体类型以项目现有规范为准。

## 8.3 匹配评分

建议考虑：

| 匹配维度 | 参考权重 |
|---|---:|
| 能力语义匹配 | 35% |
| Port 兼容性 | 30% |
| 对象职责匹配 | 20% |
| 参数与约束匹配 | 10% |
| 来源和质量信息 | 5% |

这些权重仅作为初始参考。

实际评分应根据测试结果调整。

注意：

硬性约束不能通过高语义评分抵消。

例如：

要求 Data Output，但对象只有 Control Input。

即使名称非常相似，也必须判定不兼容。

## 8.4 Top-K

支持返回有限数量的候选对象。

默认建议 Top 5。

不能把全部对象无差别地注入 Planner Prompt。

如果没有合适对象：

应明确返回未找到。

不能强迫 Planner 选择一个不合适的对象。

---

# 九、Phase 4-C.5：Reuse Resolution

增强现有 Object Reuse Resolver。

目标：

不仅根据名称判断复用，而是综合判断对象是否满足规划需求。

## 9.1 复用判断

至少考虑：

1. 对象职责是否匹配。
2. 必需能力是否存在。
3. 必需 Port 是否存在。
4. Port 类型是否兼容。
5. 参数是否满足要求。
6. 已知限制是否冲突。
7. Definition 是否有效。

## 9.2 复用策略

建议：

```text
Exact Match
    |
    v
Compatible Match
    |
    v
Partial Match
    |
    v
Generate New Object
```

具体含义：

### Exact Match

完全符合需求。

优先复用。

### Compatible Match

满足主要需求，接口兼容。

可以复用，但需要记录适配情况。

### Partial Match

具有部分能力，但缺少必要能力。

默认不要直接复用。

可以：

- 补充生成新对象。
- 使用明确支持的适配器。
- 交给 Planner 重新规划。

### Incompatible

不能复用。

生成新对象或明确报告不支持。

## 9.3 不允许静默修改原对象

如果已有对象缺少某个能力：

不能为了满足当前组合而直接修改原 Definition。

应该：

- 创建独立的新 Definition。
- 或使用明确的 Evolution 流程。
- 或创建专门的 Adapter。

必须保留用户原有对象的完整性。

## 9.4 复用报告

在 Composition Candidate 中展示：

- 哪些对象被复用。
- 哪些对象是新生成的。
- 为什么选择该对象。
- 哪些能力匹配。
- 是否存在适配。
- 有哪些限制。

用户应该能够理解 Planner 的选择。

---

# 十、Phase 4-C.6：Planner Integration

将新的 Capability Catalog 和 Retriever 接入现有 Composition Planner。

保持现有 CompositionPlan 协议稳定。

不要为了本阶段重写整个 Planner。

## 10.1 Planner 输入

Planner 应获得：

- 用户需求。
- 系统已有对象能力摘要。
- Top-K 检索结果。
- 对象端口信息。
- 对象限制。
- 已知兼容性。
- 当前支持的连接类型。

不要直接把全部 Definition 和所有历史对象塞入 Prompt。

## 10.2 Planner 决策

Planner 需要决定：

- 复用哪个 Definition。
- 是否生成新对象。
- 是否需要多个对象共同实现某项能力。
- 是否需要 Adapter。
- 是否存在不支持的需求。

## 10.3 Planner 输出

Planner 输出仍然使用现有 CompositionPlan。

但是：

- reuseRef 必须引用真实 Definition。
- 不能编造对象 ID。
- 不能编造 Port ID。
- 不能编造连接类型。
- 不支持的能力必须明确标记。

## 10.4 后续校验

Planner 完成后仍然必须执行：

- Plan Validator。
- Object Materialization。
- Port Resolution。
- Connection Validator。
- Composition Validator。

Capability Catalog 只是规划辅助，不替代现有校验机制。

---

# 十一、Phase 4-C.7：UI 与可观察性

本阶段不需要开发完整的对象市场。

只增加必要的可观察能力。

## 11.1 对象能力查看

可以在现有对象 Inspector 或详情面板中增加：

- 对象描述。
- 能力列表。
- 公开端口。
- 参数。
- 限制。
- Definition 来源。

## 11.2 AI 创建系统中的复用说明

在候选预览中增加复用来源说明。

例如：

```text
温度传感器

来源：复用已有 Definition

匹配原因：
- 支持环境温度测量。
- 提供 temperature Data Output。
- 单位为摄氏度。

实例：本次组合创建独立 Instance。
```

## 11.3 Catalog 诊断

开发模式下可以查看：

- Definition 数量。
- Catalog 条目数量。
- 最后更新时间。
- 无效条目数量。
- 重建结果。
- 检索命中结果。
- 匹配理由。

不需要将内部调试信息全部展示给普通用户。

---

# 十二、Phase 4-C.8：测试与验收

本阶段必须使用 Mock Provider 建立确定性测试。

真实 DeepSeek 测试用于验证 Planner 的实际检索和复用效果。

## 12.1 Unit Tests

至少覆盖：

### Capability Extraction

- Built-in Definition 提取。
- Declarative Definition 提取。
- Port 提取。
- Parameter 提取。
- Capability Feature 提取。
- 无效 Definition。
- 不支持的对象类型。

### Catalog

- 自动发现。
- 注册。
- 更新。
- 删除。
- 重建。
- 重复 Definition。
- 失效条目。
- Definition 变更后的同步。

### Retrieval

- 名称匹配。
- 描述匹配。
- 标签匹配。
- 语义相似但接口不兼容。
- Top-K。
- 无匹配结果。
- 硬性约束过滤。

### Reuse Resolution

- Exact Match。
- Compatible Match。
- Partial Match。
- Incompatible。
- 不同 Definition 独立实例化。
- 原 Definition 不被意外修改。

## 12.2 Integration Tests

至少覆盖以下场景。

### T1：已有对象自动发现

1. 创建一个新的 Declarative Object。
2. 注册并保存 Definition。
3. Catalog 自动发现。
4. 查询能力。
5. 验证端口信息正确。

### T2：Definition 更新

1. 修改 Definition。
2. 更新端口。
3. Catalog 自动同步。
4. 验证旧端口不再出现在能力目录。

### T3：Definition 删除

1. 删除 Definition。
2. Catalog 清理失效记录。
3. Planner 不再检索到该对象。

### T4：语义复用

已有对象：

Ambient Thermometer。

用户需求：

创建一个空气温度监测系统。

验证：

能够找到并正确复用已有温度测量对象。

### T5：接口不兼容

已有对象：

Temperature Display。

用户需求：

创建一个温度传感器。

虽然两者名称都包含 Temperature，但 Display 不具备测量能力。

必须拒绝错误复用。

### T6：自动生成新对象

当 Catalog 没有适合对象时：

- Planner 应选择 generate。
- 不得强行复用不兼容对象。
- 新 Definition 创建后可以进入 Catalog。
- 后续查询能够发现新对象。

### T7：复用与独立实例

同一个 Definition 被两个组合使用。

验证：

- Definition 可以复用。
- Instance ID 不同。
- Runtime State 独立。
- 一个实例的修改不污染另一个实例。

## 12.3 真实 DeepSeek 测试

至少验证：

1. 已有温度传感器的语义检索与复用。
2. 不存在的湿度控制器生成。
3. 已有对象与新对象混合组合。
4. 名称不同但职责相同的对象复用。
5. 名称相似但职责不同的对象拒绝复用。
6. 智能温室重新生成。

记录：

- 检索命中情况。
- Planner 复用决策。
- 错误复用次数。
- 不必要的新对象生成次数。
- Definition 校验结果。
- 最终组合运行结果。
- Token 使用量（如果 Provider 返回）。

不能只以 Planner 输出 JSON 合法作为成功标准。

必须验证真实 Runtime 行为。

---

# 十三、性能与数据管理

Catalog 需要支持未来对象数量增长。

但本阶段不提前引入复杂数据库。

要求：

1. 避免每次 Planner 请求都全量扫描和提取 Definition。
2. 优先增量更新。
3. 支持完整重建。
4. 避免重复存储大量 Definition 内容。
5. Catalog 不得成为第二份事实来源。
6. 检索应当有明确数量上限。
7. 不需要时不调用额外 LLM。
8. 不引入不必要的外部服务。

如果当前对象规模较小，内存索引已经足够。

如果现有 Persistence 适合持久化派生索引，可以采用，但必须保证索引丢失后能够重建。

---

# 十四、明确不属于本阶段的内容

本阶段严格控制范围。

以下内容留给 Phase 5 或更后续阶段：

1. Runtime Capability Registry。
2. Runtime Plugin Architecture。
3. Physics Runtime。
4. Agent Runtime。
5. Network Simulation Runtime。
6. Workflow Runtime 重构。
7. 跨 Runtime 时间协调。
8. 统一 Renderer Plugin Architecture。
9. Three.js。
10. Canvas 2D。
11. Embedding 服务和独立向量数据库。
12. 复杂 RAG 系统。
13. 对象市场和分享社区。
14. 远程对象注册中心。
15. 分布式 Capability Catalog。
16. 完整的子系统市场。

尤其注意：

**本阶段的 Object Capability Catalog 与未来 Phase 5 的 Runtime Capability Registry 是两个不同概念。**

Object Capability Catalog：

描述已有对象 Definition 具备什么能力。

Runtime Capability Registry：

描述 Forma 平台具备哪些执行引擎，以及每个引擎能执行什么。

不要混淆两者。

---

# 十五、实施优先级

按照以下顺序实施。

## P0-1：Capability Model & Extractor

- 统一 ObjectCapability。
- 从真实 Definition 提取结构。
- 提取 Port。
- 提取 Parameter。
- 支持 Built-in / Declarative。
- 建立确定性测试。

验收：可以从已有 Definition 自动得到准确的能力描述。

## P0-2：Capability Catalog

- 自动发现。
- 注册。
- 更新。
- 删除。
- 重建。
- 一致性校验。

验收：新建、修改、删除 Definition 后，Catalog 保持一致。

## P0-3：Capability Retrieval

- 结构化过滤。
- 关键词检索。
- 语义评分。
- Top-K。
- 匹配原因。
- 兼容性判定。

验收：能够从自然语言需求找到合适对象，并排除接口不兼容对象。

## P0-4：Reuse Resolution

- Exact Match。
- Compatible Match。
- Partial Match。
- Incompatible。
- 独立 Instance。
- 复用诊断。

验收：正确复用合适对象，不错误复用相似但不兼容的对象。

## P0-5：Planner Integration

- 接入 Retriever。
- 更新 Planner Prompt。
- 复用决策。
- 不支持能力诊断。
- 保持现有 CompositionPlan 协议。

验收：真实 LLM 能够根据已有能力目录合理规划复用与生成。

## P1：UI 与诊断

- 对象能力展示。
- 复用原因展示。
- Catalog 诊断。
- 生成过程观察。

## P1：真实模型验收

- DeepSeek 多场景测试。
- 检索和复用质量评估。
- 性能与 Token 消耗记录。

---

# 十六、工程约束

继续使用现有技术栈：

- Vue 3。
- TypeScript strict。
- Vite。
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

1. 单对象创建。
2. DeepSeek Provider。
3. Mock Provider。
4. Object Evolution。
5. Object History。
6. Undo / Redo。
7. Data Binding。
8. Event Binding。
9. Control Binding。
10. 原有 Composition Fixture。
11. Composition Save / Restore。
12. AI Composition Generation。
13. Interactive Candidate Preview。

不要破坏 GitHub Pages 静态部署模式。

不要将 API Key 写入仓库。

Git 操作：

- 不提交 Commit。
- 不创建 PR。
- 不推送代码。
- 保护当前工作区已有修改。

---

# 十七、文档与交付

新增：

`docs/phase4-c-notes.md`

记录：

1. 本阶段目标。
2. 原有 Catalog 的限制。
3. ObjectCapability 模型。
4. Capability Extractor。
5. Catalog 自动发现。
6. 增量更新。
7. 一致性校验。
8. Capability Retrieval。
9. 匹配评分。
10. Reuse Resolution。
11. Planner Integration。
12. Built-in / Declarative 支持范围。
13. 测试结果。
14. 真实 DeepSeek 测试。
15. 已知限制。
16. 后续改进建议。

同时更新：

- README。
- docs/phase4-notes.md。
- 必要时更新相关架构文档。

准确区分：

- 已实现。
- 已通过 Mock 测试。
- 已通过真实模型测试。
- 已知限制。
- 尚未实现。

---

# 十八、开发执行指令

现在开始实施 Phase 4-C。

首先：

1. 检查 Git 工作区状态。
2. 检查当前分支。
3. 阅读 Phase 4、4-B 的交付文档。
4. 阅读现有 Capability Catalog。
5. 阅读 Object Definition 和 Registry。
6. 检查 Definition 的创建、更新和删除流程。
7. 确认真实对象能力的来源。

然后直接实施。

执行原则：

### 原则 1：不推倒现有架构

优先复用现有 Registry、Definition、Port 和 Composition Planner。

### 原则 2：Definition 是唯一事实来源

Catalog 只能是派生索引，不能成为另一份对象数据库。

### 原则 3：先确定性，再智能化

优先保证结构准确和接口兼容，再增加语义检索。

### 原则 4：先完成对象层通用化

本阶段不扩展 Runtime 能力。

### 原则 5：严格控制误复用

宁可生成一个新对象，也不要静默复用不兼容的对象。

### 原则 6：完整回归

保证原有 AI 创建系统和 Composition Runtime 不受影响。

### 原则 7：不要过度设计

不引入不必要的向量数据库、外部服务和复杂插件架构。

### 原则 8：不提交 Git

由我自行检查和提交。

完成后报告：

1. 架构审查结果。
2. 新的 Capability Model。
3. Definition 自动发现机制。
4. Catalog 更新与重建机制。
5. Retrieval 算法。
6. Reuse Resolution 逻辑。
7. Planner 集成情况。
8. Built-in / Declarative 支持范围。
9. 测试结果。
10. 真实 DeepSeek 测试结果。
11. 已知限制。
12. Git 工作区状态。

现在开始执行 Phase 4-C。
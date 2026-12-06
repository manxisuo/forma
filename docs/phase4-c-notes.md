# Phase 4-C 笔记：Generalized Capability Catalog

## 状态

**已实现（Mock / 单测验收）。** Definition 驱动的对象能力目录、检索与复用判定已接入 Composition Planner；真实 DeepSeek 多场景回归留给人工验收。

## 本阶段目标

让 Forma 能从真实 Object Definition **自动发现、理解、检索和复用**已有对象能力，避免 Capability Catalog 成为第二份脱节的事实来源。

## 原有 Catalog 的限制

| 限制 | 说明 |
| --- | --- |
| Fixture 静态列表 | `buildCompositionCapabilityCatalog()` 只收录手写夹具 |
| 端口双维护 | `SUGGESTED_PORTS` 与 Definition 脱节风险 |
| 无库对象发现 | `ObjectLibraryStore` 中的声明式对象对 Planner 不可见 |
| 无增量更新 | 创建 / 演化 / 删除后无索引同步 |
| 弱检索 | `findMatchingCatalogTemplate` 仅为 id / 子串 / 正则 |

## 架构原则

```text
Object Definition  (唯一事实来源)
       │
       ▼
Capability Extractor  (确定性提取)
       │
       ▼
ObjectCapabilityCatalog  (可重建派生索引)
       │
       ▼
CapabilityRetriever + ReuseResolution
       │
       ▼
Composition Planner / Materializer
```

- Catalog 可删除并 `rebuild()`；结果应与增量更新一致。
- 复用 Definition，每次组合仍创建独立 Instance。
- 不引入向量库 / 外部搜索 / Runtime Capability Registry（Phase 5）。

## ObjectCapability 模型

`src/ai/composition/capability/types.ts`

- `definitionId` / `name` / `description` / `source` (`builtin` | `declarative` | `library`)
- `capabilities[]`（特征，由 metadata / 参数 / 状态等派生）
- `ports[]`（profile 校验后的组合端口 + 推断端口；bind 必须落在 Definition 上）
- `parameters[]`（来自 Definition Schema）
- `tags` / `limitations`

## Capability Extractor

`extractCapabilityFromDefinition` / `extractPorts`

- 参数、变量、computed、事件、状态 → 确定性结构。
- 已知夹具端口 profile 仅在 bind 仍有效时应用；失效端口丢弃。
- 无 profile 时从 Definition 表面推断候选端口。

## Catalog 自动发现与增量更新

`ObjectCapabilityCatalog`（`capability/catalog.ts`）

| API | 行为 |
| --- | --- |
| `discover` / `rebuild` | 从 fixtures + library 定义重建 |
| `register` / `update` / `unregister` | 增量维护 |
| `validate` | 端口 / 参数 / id 一致性 |
| `toCompositionCatalog` | 桥接现有 Planner / Materializer |

应用层：

- `createObjectStore` 在 add / evolve / remove / load 时同步 shared catalog。
- `CompositionGenerationService` 接受 `libraryDefinitions`，生成时注入检索 Top-K。

## Capability Retrieval

分层：结构化过滤 → 关键词 → 轻量同义词语义评分 → Top-K（默认 5）。

硬性端口 / 能力约束不能被高语义分抵消。显示类对象在「测量 / 传感」查询下标记 `incompatible`。

## Reuse Resolution

`exact` → `compatible` → `partial` → `incompatible` / `generate`

- 综合职责、端口、参数与限制。
- 不静默修改原 Definition。
- 候选摘要展示 `reuseNote`（来源、匹配原因、独立 Instance 说明）。

## Planner Integration

- Prompt 注入 Definition 派生目录 + 本请求 Top matches。
- 明确：不得编造 `reuseRef` / port；名称相似 ≠ 可复用。
- 仍走 Plan Validator → Materialize → Port/Connection Validator → Runtime。
- Soft-reuse 拒绝「测量需求 → Display 模板」。

## Built-in / Declarative 支持范围

| 类型 | Catalog | Composition 子对象 |
| --- | --- | --- |
| Declarative fixtures | ✅ | ✅ |
| Library declarative | ✅（增量同步） | ✅（经 reuse / generate） |
| Built-in adapters（triangle / spring / tcp） | 单对象 LLM catalog 仍独立 | ❌（本阶段不变） |

## 测试结果

| 套件 | 结果 |
| --- | --- |
| `capability/extract|catalog|retrieve` | 通过（Mock / 确定性） |
| `ai/composition/*` + `object-store` | 通过 |
| `vue-tsc --noEmit` | 通过 |

覆盖：提取、发现 / 更新 / 删除 / 重建、语义命中、Display 误复用拒绝、硬端口过滤、Top-K。

## 真实 DeepSeek 测试

**尚未在本阶段自动化跑完。** 建议人工用「AI 创建系统」验收：

1. 已有温度传感器语义复用  
2. 不存在的湿度控制器生成  
3. 混合 reuse + generate  
4. Ambient Thermometer 类名称差异复用  
5. Temperature Display 拒绝作为传感器  
6. 智能温室六对象  

记录检索命中、复用决策、误复用次数、Runtime 行为与 Token。

## 已知限制

- 端口仍是「组合层」概念；Catalog 端口来自 profile + 推断，不是 Definition 字段。
- 语义检索为本地同义词 / 关键词，无 Embedding。
- Built-in 对象不进 Composition Catalog。
- Shared catalog 为进程内单例；多库并行测试需注意隔离（单测多用独立 `ObjectCapabilityCatalog`）。

## 后续改进建议

- Definition 上可选声明官方 `ports` 字段，进一步减少 profile。
- 规模增大后再评估 Embedding。
- 将 DeepSeek 检索 / 复用质量指标写入自动化 smoke。

## 关键文件

- `src/ai/composition/capability/*`
- `src/ai/composition/{catalog,prompt,service,materialize}.ts`
- `src/app/{object-store,CreateCompositionPanel,CompositionDiagnosticsPanel}.*`
- 提示词：`chatgpt-prompts/chatgpt-prompt-P4-C.md`

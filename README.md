# Forma

生成式交互对象（Generative Interactive Objects）。

核心问题不是如何更方便地画图，而是：如何让 LLM 创造出一个具有真实内部规律、可被理解与操作、并能持续演化的数字对象。

## 当前阶段

- **Phase 0**：三个可运行实验（几何 / 动力学 / 状态机）
- **Phase 1**：可序列化对象描述合同 + 统一 Inspector / Patch / 恢复，并用原三个实验验证
- **Phase 1.5**：对象协议加固（校验、State 权威、安全 Patch、Adapter、TCP 复合原子性）
- **Phase 2**：LLM 对象生成（Blueprint → 工厂 → 对象库），含 Mock 模式、本地代理与对象持久化
- **Phase 2.5**：声明式对象（`objectType: "declarative"`）：JSON 定义由共享运行时解释，无需为每个新对象写领域模型
- **Phase 3**：对象演化 + Composition Runtime（Data / Event / Control Binding）
- **Phase 4（进行中）**：LLM Composition Generation（自然语言 → 组合规划 → 物化 → 预览 → 确认）；4-C 已具备 Definition 驱动的 Capability Catalog / 检索复用

## Phase 2：用自然语言创建对象

1. 点击「创建对象」，输入需求（或点示例），点「生成」。
2. 预览显示类型、蓝图参数、启用能力、假设 / 警告 / 未支持部分；点「确认创建」后对象进入「我的对象」并立即可交互。
3. 对象自动保存到浏览器 localStorage，刷新后恢复（弹簧恢复为暂停）；可导出 / 导入 JSON。

三个内置示例标签页不依赖 LLM，照常可用。

### 模型配置（「模型设置」）

- **Mock（默认）**：本地关键词规则，**不是真实模型**，无需密钥，GitHub Pages 上也能演示完整流程。
- **OpenAI-compatible**：Chat Completions 接口。
  - **本地代理（推荐）**：浏览器 → `pnpm proxy` → API。
  - **直连（实验）**：浏览器直接请求 API，需要服务端允许 CORS，密钥对页面脚本可见。
- API Key 默认只保存在内存；可选「本标签页会话中记住」（sessionStorage）。不会写入 localStorage、仓库或 Vite 环境变量。

### 本地代理

```bash
# PowerShell
$env:FORMA_LLM_API_KEY = "sk-..."          # 可选；也可在设置里填写，由浏览器经 X-Forma-Api-Key 传给代理
$env:FORMA_LLM_BASE_URL = "https://api.openai.com/v1"   # 默认值
pnpm proxy                                  # 监听 http://127.0.0.1:8787

# bash
FORMA_LLM_API_KEY=sk-... pnpm proxy
```

环境变量：`FORMA_LLM_API_KEY`、`FORMA_LLM_BASE_URL`、`FORMA_LLM_ALLOWED_HOSTS`（逗号分隔，默认仅上游主机）、`FORMA_PROXY_PORT`、`FORMA_PROXY_ORIGINS`、`FORMA_PROXY_TIMEOUT_MS`。
代理只监听 127.0.0.1，只提供 `POST /health` 与 `POST /v1/chat/completions`，请求体上限 1 MB，只转发白名单字段，上游主机必须在允许列表内。需要 Node ≥ 22.18（原生 TypeScript 支持）。

### Pages 限制

GitHub Pages 是纯静态站点，无法运行代理：线上只能用 Mock，或在支持浏览器 CORS 的服务上用直连（不推荐）。

### 示例需求（Mock 与真实模型均适用）

- 创建质量 2kg、劲度 15、显示机械能的弹簧振子
- 创建一个等边三角形，边长 220
- 创建 TCP 客户端握手实验
- 创建一个交通信号灯 / 创建一个行人信号灯（声明式对象，Mock 返回内置夹具）
- 创建三维太阳系模拟器（会被标记为不支持）

## Phase 2.5：声明式对象

- 声明式对象是纯 JSON 数据（状态、转移、表达式 AST、定时器、SVG 场景白名单），由 `src/core/declarative` 的共享运行时解释；没有 `TrafficLight` 之类的领域类。
- **示例按钮**：工作台的「加载示例：交通信号灯」直接用手写夹具创建对象，不经过 LLM。
- **创建流程**：「创建对象」→ 点示例「交通信号灯」（或输入「交通信号灯 / traffic light / 行人信号灯」）→「生成」→ 预览（状态、关键参数、行为、可折叠的原始定义 JSON）→「确认创建」。Mock 模式返回夹具的副本，**不是真实模型的输出**。
- 模型响应可以是 `{ status, blueprint }`（内置类型，保持不变）或 `{ status, target: "declarative", definition }`；两者都经完整校验与工厂构建后才会预览。
- 详情与未实现项：`docs/phase2.5-notes.md`。

## Phase 3：修改已有对象（演化）

1. 在「我的对象」里选中一个对象（例如先点「加载示例：交通信号灯」），对象栏显示版本 `r1`。
2. 点「修改对象」，描述修改（例如「把绿灯时长改成 30 秒」，Mock 也认「让绿灯闪烁」），点「生成修改预览」。
3. 预览显示按分区的差异（参数 `greenDuration 20 s → 30 s`，其余「无变化」）和「修改前 / 修改后」的隔离预览；确认前不会改动正式对象。
4. 「确认应用修改」后版本 +1；「撤销 / 重做」也是新版本，「历史」可展开版本列表。过期的补丁（对象在预览期间变了）会被拒绝。
5. 内置对象只支持属性级修改（弹簧的质量 / 劲度 / 阻尼、三角形的辅助标注）；TCP 的修改会被标为不支持。

Mock 模式的修改是本地关键词脚本，**不是真实模型**。详情、运行时策略与未实现项：`docs/phase3-notes.md`。

### Composition（对象组合）

手写示例：

1. 「组合：温控系统」— Data + Control（传感器 → 温控器 → 风扇）。
2. 「组合：车灯+行人灯」— Control Binding。
3. 「组合：振子+显示」— Data Binding；「组合：信号灯+车辆」— Event Binding。

### Phase 4：AI 创建系统

1. 点「AI 创建系统」，输入自然语言（或点示例「温度控制」）。
2. Planner 使用 **Capability Catalog**（从 Definition / 夹具 /「我的对象」派生）做 Top-K 检索，再产出 **CompositionPlan**；物化声明式子对象、解析端口与连接，经 `validateComposition` 后给出候选预览（含复用说明）。
3. 候选预览内可直接运行真实 `CompositeRuntime`（改传感器、看传播、暂停/重置）；「确认创建并打开」按当前可持久化快照重建正式组合；取消销毁候选 Session。
4. Mock 可演示温度控制、湿度控制、灌溉闭环与车灯+行人灯；「智能温室」为温度→风扇 + 湿度→灌溉六对象 reuse。

详情：`docs/phase4-notes.md`、`docs/phase4-b-notes.md`。尚未实现：组合画布编辑器、Built-in 子对象、候选 Runtime promote。

## 三个实验

1. **交互式三角形** — 几何约束
2. **弹簧振子** — 连续动态
3. **TCP 状态机** — 离散事件

## 技术栈

- Vue 3 + TypeScript (strict) + Vite
- 原生 SVG（Vue 组件渲染）
- Vue Reactivity API（不使用 Pinia）
- `requestAnimationFrame` 固定步长仿真时钟
- Vitest / Playwright / ESLint / Prettier
- pnpm

## 目录

```
src/
  ai/                  Provider、Prompt、对象生成 / 演化 / 组合生成
  app/                 工作台壳层、对象库、创建 / 组合 / 设置面板
  core/
    object/            对象描述、校验、Blueprint、工厂、类型注册表
    declarative/       声明式对象：定义校验、表达式、状态机运行时、能力目录
    composition/       组合定义、连接校验、Data/Event/Control Runtime
    evolution/         对象演化 Patch / Diff / 历史
    persistence/       对象库 localStorage 持久化
    runtime/           事件总线
    simulation/        时钟与积分器
  experiments/         三个独立实验（领域模型 + descriptor 适配 + 视图）
  fixtures/            手写声明式 / 组合夹具
  shared/              公共 UI 与工具
server/llm-proxy/      本地 LLM 代理（Node 内置模块）
```

原则：领域模型可单测；Vue 只负责呈现与输入；视觉不持有第二套业务状态；每项抽象都用三个实验验证。

## 命令

```bash
pnpm install
pnpm dev
pnpm build
pnpm typecheck
pnpm test
pnpm test:generation   # 仅 src/ai
pnpm proxy             # 本地 LLM 代理
pnpm lint
pnpm test:e2e
```

首次跑 e2e 前如需浏览器：

```bash
pnpm exec playwright install chromium
```

## 在线访问

推送到 `main` 后，GitHub Actions 会构建并发布到 GitHub Pages：

https://manxisuo.github.io/forma/

## 阅读更多

- 产品与阶段规划：`chatgpt-prompt.md`
- Phase 0 横向分析：`docs/phase0-summary.md`
- Phase 1 对象合同：`docs/phase1-notes.md`
- Phase 1.5 协议加固：`docs/phase1.5-notes.md`
- Phase 2 LLM 生成（已实现 / 未实现）：`docs/phase2-notes.md`
- Phase 2.5 声明式对象（已实现 / 未实现）：`docs/phase2.5-notes.md`
- Phase 3 / 3-A / 3-B：`docs/phase3-notes.md`、`docs/phase3-a-notes.md`、`docs/phase3-b-notes.md`
- Phase 4 LLM 组合生成：`docs/phase4-notes.md`
- Phase 4-C Capability Catalog：`docs/phase4-c-notes.md`

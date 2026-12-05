# Forma

生成式交互对象（Generative Interactive Objects）的 Phase 0 技术验证。

通过三个可运行实验，验证 LLM 未来要创造的不是静态页面，而是具有结构、属性、状态与行为的数字对象：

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
  app/                 工作台壳层
  core/
    object/            对象类型与实验注册
    runtime/           事件总线
    simulation/        时钟与积分器
  experiments/         三个独立实验（模型 + 视图）
  shared/              公共 UI 与工具
```

原则：领域模型可单测；Vue 只负责呈现与输入；视觉不持有第二套业务状态。

## 命令

```bash
pnpm install
pnpm dev
pnpm build
pnpm typecheck
pnpm test
pnpm lint
pnpm test:e2e
```

首次跑 e2e 前如需浏览器：

```bash
pnpm exec playwright install chromium
```

## 阅读更多

- 产品与阶段规划：`chatgpt-prompt.md`
- Phase 0 横向分析：`docs/phase0-summary.md`

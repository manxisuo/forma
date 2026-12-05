# Forma

生成式交互对象（Generative Interactive Objects）。

核心问题不是如何更方便地画图，而是：如何让 LLM 创造出一个具有真实内部规律、可被理解与操作、并能持续演化的数字对象。

## 当前阶段

- **Phase 0**：三个可运行实验（几何 / 动力学 / 状态机）
- **Phase 1**：可序列化对象描述合同 + 统一 Inspector / Patch / 恢复，并用原三个实验验证
- **Phase 1.5**：对象协议加固（校验、State 权威、安全 Patch、Adapter、TCP 复合原子性）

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
  app/                 工作台壳层
  core/
    object/            对象描述、校验、检查器适配
    runtime/           事件总线
    simulation/        时钟与积分器
  experiments/         三个独立实验（领域模型 + descriptor 适配 + 视图）
  shared/              公共 UI 与工具
```

原则：领域模型可单测；Vue 只负责呈现与输入；视觉不持有第二套业务状态；每项抽象都用三个实验验证。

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

## 在线访问

推送到 `main` 后，GitHub Actions 会构建并发布到 GitHub Pages：

https://manxisuo.github.io/forma/

## 阅读更多

- 产品与阶段规划：`chatgpt-prompt.md`
- Phase 0 横向分析：`docs/phase0-summary.md`
- Phase 1 对象合同：`docs/phase1-notes.md`
- Phase 1.5 协议加固：`docs/phase1.5-notes.md`

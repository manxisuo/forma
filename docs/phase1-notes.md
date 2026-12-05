# Phase 1 笔记：对象描述合同

目标不是重构目录，而是证明：**同一个对象合同**可以描述、观察、操作、恢复三类实验，且不破坏它们各自的内部规律。

## 已落地的抽象

1. `ObjectDescriptor`：身份、结构、属性定义、属性值、状态快照、行为列表
2. `validateDescriptor`：恢复前校验
3. `ObjectPatch`：`setProperty` / `invoke`
4. 各实验适配器：`describe*` / `hydrate*` / `apply*Patch`
5. 共享 `ObjectInspector` + `DescriptorDock`

## 用三个实验验证了什么

| 抽象                | 三角形        | 弹簧            | TCP              |
| ------------------- | ------------- | --------------- | ---------------- |
| describe → validate | 通过          | 通过            | 通过             |
| hydrate 恢复        | 顶点/标注恢复 | x,v,t,参数恢复  | 状态/历史恢复    |
| patch 改属性        | showHelpers   | m/k/c/running   | 只读拒绝         |
| patch 调行为        | toggle/reset  | play/step/reset | 事件/握手/reset  |
| 规律仍在领域模型    | 拖动改几何    | 积分改动力学    | 转换表决定合法性 |

## 刻意没有做的事

- 没有把三个画布合成一个通用渲染引擎
- 没有引入 Pinia / XState / Zod（先用手写校验）
- 没有为了“架构完整”抽空壳 session 层
- 没有让 LLM 直接生成可执行脚本

## 对 Forma 终局的意义

LLM 未来应生成/修改的是 **ObjectDescriptor + Patch**，而不是一页 HTML。

Runtime 负责：

- 校验描述
- 把 patch 交给领域模型
- 保证视觉只读状态

领域模型负责：

- 几何约束、物理积分、协议转换这类**真实内部规律**

## 下一步（仍要实验验证）

1. 增量演化：追加只读属性 / 行为，而不整对象重生成
2. 版本 diff 与回滚
3. 把 descriptor 合同稳定成对外 JSON Schema，再接 LLM

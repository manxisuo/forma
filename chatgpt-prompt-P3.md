# Forma — Phase 3：Object Evolution & Composition

**对象演化与组合**

项目仓库：https://github.com/manxisuo/forma

在线版本：https://manxisuo.github.io/forma/

当前开发环境：本地 Cursor 工作区。

---

# 一、项目背景与发展脉络

Forma 是一个探索「生成式交互对象（Generative Interactive Objects）」的软件项目。

它的核心理念是：

**用户通过自然语言描述一个想法，LLM 负责理解并设计对象，Forma 负责校验、创建、解释执行、呈现和管理这些对象。**

Forma 不是普通的 AI 网页生成器，也不是一个简单的 SVG 生成工具。

我们希望创造的是一个能够容纳各种数字对象的通用运行环境。

一个数字对象可以具有：

- 自身的结构和属性。
- 内部状态。
- 状态变化规则。
- 事件和行为。
- 计算关系。
- 视觉表达。
- 用户交互。
- 与其他对象建立关系的能力。

项目已经历以下阶段。

## Phase 0：Technical Prototypes

完成三个不同领域的交互对象：

- Triangle：几何对象。
- Spring Oscillator：动力学对象。
- TCP State Machine：网络协议状态机。

验证了不同领域对象可以共享一层基础对象接口，同时保留各自的领域规律。

## Phase 1：Object Contract

建立统一对象描述协议：

- ObjectDescriptor。
- Descriptor Validator。
- ObjectPatch。
- ObjectAdapter。
- Object Factory。
- Object Inspector。
- 对象序列化与恢复。

## Phase 1.5：Object Contract Hardening

完成：

- 领域级校验。
- 权威数据关系。
- Patch 预校验。
- Adapter 统一协议。
- 复合行为原子性。
- 安全恢复。

## Phase 2：LLM Object Generation

实现：

- ObjectBlueprint。
- Object Type Registry。
- LLM Provider 抽象。
- Mock Provider。
- OpenAI-compatible Provider。
- DeepSeek API 接入。
- Prompt Builder。
- Blueprint 校验与自动修复。
- 对象生成预览与确认。
- 多实例管理。
- 保存、恢复、导入、导出。

已经使用 DeepSeek 实际测试原有对象生成能力，测试结果良好。

## Phase 2.5：Generative Model & Visualization

这是 Forma 的一次重要能力跃迁。

引入：

- DeclarativeObjectDefinition。
- Definition Validator。
- Expression AST Interpreter。
- State Machine Engine。
- Event Dispatcher。
- Timer Scheduler。
- Computed Properties。
- SVG Scene Graph。
- DeclarativeObjectAdapter。
- 通用 Declarative Runtime。
- 声明式对象的 LLM 生成流程。

已经使用真实 DeepSeek API 成功生成并运行以下对象：

1. 双色交通信号灯。
2. 无黄灯交通信号灯（带倒计时）。

它们不是手工编写的专用领域模型，而是通过自然语言生成声明式定义，再由 Forma 通用 Runtime 执行。

注意：Phase 2.5 阶段笔记中的真实模型验证状态需要根据上述实际测试进行修订。

## 当前阶段的意义

目前 Forma 已经具备：

1. 创建已有领域模型的实例。
2. 通过 LLM 创造新的声明式对象。
3. 解释执行对象内部规则。
4. 根据状态动态呈现 SVG。
5. 操作、观察、保存和恢复对象。

但当前对象主要还是独立存在的。

用户可以创造一个交通信号灯，却不能方便地让它与另一个交通信号灯建立协作关系。

用户可以生成一个对象，却还不能通过自然语言安全、持续地演化它。

**Phase 3 就是解决这两个问题。**

---

# 二、Phase 3 的核心目标

阶段名称：

**Object Evolution & Composition**

中文名称：对象演化与组合。

本阶段包含两个相互关联、但应分阶段实现的核心方向。

## 方向 A：Object Evolution（对象演化）

让用户能够持续修改已经创建的对象。

例如：

用户已经创建了一个交通信号灯，随后提出：

- 把绿灯持续时间从 20 秒改为 30 秒。
- 增加一个黄灯状态。
- 增加紧急状态。
- 增加一个剩余时间进度条。
- 把当前圆形倒计时改成环形倒计时。
- 增加一个手动控制按钮。
- 将红灯颜色改得更柔和一些。

LLM 需要理解当前对象的实际结构，根据用户要求提出增量修改，而不是每次重新生成整个对象。

修改必须经过：

```text
用户修改需求
      |
      v
读取当前对象
      |
      v
LLM 理解对象结构
      |
      v
生成 ObjectPatch
      |
      v
校验修改
      |
      v
生成修改后的候选对象
      |
      v
计算差异 Diff
      |
      v
预览修改结果
      |
      v
用户确认
      |
      v
原子应用
      |
      v
保存新版本
```

用户始终可以查看修改内容，并决定是否应用。

## 方向 B：Object Composition（对象组合）

让多个独立对象能够建立关系，组合成一个更复杂的系统。

例如：

用户提出：

> 创建一个十字路口模拟器，包含四组交通信号灯、两组行人信号灯和若干车辆。交通信号灯之间需要协调，车辆只能在对应方向绿灯时通行，行人绿灯时车辆必须停止。

Forma 不应该把它理解为一张包含很多图形的 SVG 图片。

它应该创建：

- 多个独立的交通信号灯对象。
- 多个行人信号灯对象。
- 车辆对象。
- 一个负责协调的组合系统。
- 对象之间的数据、事件和控制关系。

每个对象仍然具有自己的状态和行为，但它们可以协作。

**组合对象不是把多个 SVG 拼在一起，而是把多个有内部规律的对象组织成一个更大的数字系统。**

---

# 三、整体架构原则

本阶段必须建立在 Phase 0～2.5 已有架构之上。

首先阅读并理解以下文档：

- docs/phase0-summary.md
- docs/phase1-notes.md
- docs/phase1.5-notes.md
- docs/phase2-notes.md
- docs/phase2.5-notes.md

同时阅读相关源代码。

重点目录包括：

```text
src/core/object/
src/core/declarative/
src/core/persistence/
src/ai/
src/app/
src/shared/ui/
src/experiments/
src/fixtures/declarative/
```

实际目录以仓库为准。

## 3.1 保留两种对象体系

目前存在两种对象：

**Built-in Objects**

- triangle
- spring-oscillator
- tcp-state-machine

它们拥有专门的领域模型和 Adapter。

**Declarative Objects**

- 由 DeclarativeObjectDefinition 描述。
- 由通用 Declarative Runtime 执行。
- 由 SVG Scene Graph Renderer 呈现。

两种对象必须继续共存。

不能为了 Phase 3 而强行把所有已有对象迁移到声明式体系。

## 3.2 统一对象操作边界

未来无论是修改还是组合，都应尽量通过统一的对象协议完成。

建议明确以下概念：

```typescript
interface ObjectHandle {
  instanceId: string
  objectType: string
  source: "builtin" | "declarative"
}
```

对象操作应通过 Adapter 或受控 Runtime 接口完成。

不要让 LLM 直接操作 Vue 组件、DOM 或对象内部变量。

## 3.3 LLM 负责意图，Runtime 负责事实

这是整个项目必须坚持的原则。

LLM 可以提出：

- 增加一个状态。
- 修改一个参数。
- 增加一个事件。
- 建立对象间连接。
- 改变视觉布局。

但是：

- 对象 ID 由 Forma 管理。
- 状态由 Runtime 管理。
- 计算结果由表达式引擎产生。
- 修改是否合法由 Validator 判断。
- 修改是否生效由用户确认。
- 运行结果由实际执行产生。

不能把 LLM 返回的自然语言描述当作已经发生的对象状态变化。

---

# 四、Phase 3.1：Object Evolution 基础协议

这是本阶段的第一项核心任务。

需要建立一套专门用于对象演化的增量修改协议。

## 4.1 ObjectPatch 的扩展

当前项目已经有 ObjectPatch，但其能力主要用于现有对象的基础属性修改和行为调用。

需要检查现有协议，明确它与新协议的关系。

不要直接把所有修改操作塞进一个不断膨胀的 ObjectPatch。

可以考虑引入：

`ObjectEvolutionPatch`

其目标是描述对对象定义和实例的增量修改。

概念结构：

```typescript
interface ObjectEvolutionPatch {
  patchId: string

  targetObjectId: string

  baseRevision: number

  operations: EvolutionOperation[]

  reason?: string
}
```

其中 EvolutionOperation 可以包含：

### 属性修改

- set-parameter
- add-parameter
- remove-parameter

### State 修改

- add-state
- update-state
- remove-state

### Event 修改

- add-event
- update-event
- remove-event

### Transition 修改

- add-transition
- update-transition
- remove-transition

### Computed 修改

- add-computed
- update-computed
- remove-computed

### Behavior 修改

- add-behavior
- update-behavior
- remove-behavior

### Presentation 修改

- update-presentation
- add-scene-node
- update-scene-node
- remove-scene-node
- update-binding

以上为建议操作类别，最终以实际 Schema 和能力边界为准。

不要求所有操作都在第一版实现。

## 4.2 增量修改原则

最重要的原则：

**只修改用户要求修改的部分，尽可能保留其他部分。**

例如：

用户说：

「将绿灯时间改为 30 秒。」

理想结果：

- 修改绿灯持续时间参数。
- 不修改其他状态。
- 不修改事件。
- 不修改 SVG。
- 不修改其他对象属性。

不允许每次修改都重新生成整个 Definition 并覆盖原对象。

但是，如果某个修改确实需要多个相关字段协同变化，可以生成多个原子操作。

## 4.3 内置对象的修改

不能只支持 Declarative Objects。

还要考虑已有对象：

- Triangle。
- Spring Oscillator。
- TCP State Machine。

例如：

用户说：

「把弹簧振子的质量改成 2kg。」

应该通过已有 Adapter 的受控修改接口实现。

用户说：

「让三角形显示辅助标注。」

应该调用已有的能力或 Patch。

如果用户要求修改某种内置对象当前不支持的领域规则，应明确返回 unsupported，而不是生成一个看起来成功的修改。

对于内置对象的修改，必须保留其原有领域约束。

## 4.4 修改前的版本检查

每次修改都必须携带 baseRevision。

应用时检查：

- 当前对象是否存在。
- 当前版本是否仍然等于 baseRevision。
- 对象类型是否匹配。
- 修改目标是否存在。
- 修改操作是否仍然合法。

如果用户在生成修改期间又手动修改了对象，应拒绝过期 Patch，要求重新生成。

不能静默覆盖用户的新修改。

---

# 五、Phase 3.2：Object Diff 与修改预览

这是用户体验中非常重要的一部分。

LLM 不能修改完对象后直接把结果呈现出来。

必须先展示修改预览。

## 5.1 差异展示

至少支持以下差异：

| 差异类型         | 示例                 |
| ---------------- | -------------------- |
| Added            | 新增一个黄灯状态     |
| Modified         | 绿灯时间 20 → 30 秒  |
| Removed          | 删除一个事件         |
| Rebound          | SVG 元素绑定改变     |
| Changed Behavior | 自动循环规则发生变化 |

建议采用结构化 Diff，而不是简单地比较两个 JSON 字符串。

例如：

```text
对象：交通信号灯

修改内容：

Parameters
  greenDuration
    20 → 30

Transitions
  无变化

Events
  无变化

SVG Scene Graph
  无变化

Behaviors
  无变化
```

如果有视觉修改，还应提供修改前后的视觉对比。

## 5.2 修改预览

预览必须使用临时对象或隔离的候选状态。

要求：

- 不污染正式对象。
- 不修改正式对象的持久化数据。
- 不影响正式对象的运行。
- 不影响其他对象。
- 不产生正式对象的外部副作用。

对于声明式对象：

可以使用候选 Definition 创建临时 Runtime 实例。

对于内置对象：

应使用安全的候选状态或隔离的实例进行预览。

不能为了预览而暂停或破坏原对象。

## 5.3 预览交互

用户应能：

- 查看修改前。
- 查看修改后。
- 切换对比。
- 运行修改后的临时对象。
- 查看差异列表。
- 查看修改原因。
- 确认修改。
- 拒绝修改。

建议 UI：

```text
+---------------------------------------+
| 修改对象：交通信号灯                  |
+---------------------------------------+
| 修改摘要                              |
|                                       |
| 绿灯持续时间                          |
| 20 秒  →  30 秒                       |
|                                       |
| 视觉变化                              |
| 无                                    |
|                                       |
| 行为变化                              |
| 无                                    |
|                                       |
+---------------------------------------+
| [修改前]       [修改后]               |
|                                       |
|       对象预览区域                    |
|                                       |
+---------------------------------------+
| [拒绝]       [确认应用修改]           |
+---------------------------------------+
```

实际设计应融入现有 Forma UI。

不要机械照搬示意图。

## 5.4 原子应用

用户确认后：

1. 再次检查 baseRevision。
2. 再次验证 Patch。
3. 构建候选对象状态。
4. 验证候选对象。
5. 原子提交。
6. 更新对象版本。
7. 保存历史记录。
8. 更新 UI。

任何一步失败，都不能出现部分修改。

---

# 六、Phase 3.3：对象版本与历史管理

对象演化必须有历史。

否则用户不敢尝试修改。

## 6.1 Revision

每个对象增加 revision 概念。

例如：

```text
Traffic Light

Revision 1
  初始交通信号灯

Revision 2
  增加倒计时

Revision 3
  增加闪烁效果

Revision 4
  绿灯时间调整为 30 秒
```

每次成功应用修改产生新版本。

未成功应用的候选修改不能产生正式版本。

## 6.2 历史记录

至少记录：

- Revision ID。
- Parent Revision。
- 修改时间。
- 修改摘要。
- Patch。
- 修改前快照或必要的恢复数据。
- 修改来源。
- 用户确认状态。

修改来源可以是：

- User Edit。
- LLM Evolution。
- Import。
- System Migration。

不要在历史记录中保存 API Key 等敏感数据。

## 6.3 Undo / Redo

至少实现：

- Undo：撤销最近一次修改。
- Redo：恢复刚刚撤销的修改。
- History：查看历史版本。

要求：

- 不覆盖历史版本。
- 撤销也是一次受控的版本变更。
- 支持恢复到指定历史版本。
- 对象恢复后仍然需要通过完整校验。

对于运行状态：

要明确区分 Definition 版本和 Runtime State。

默认情况下，Undo/Redo 不应意外回退仿真时间或运行中的状态。

## 6.4 历史数据存储

沿用当前对象持久化架构，先评估 localStorage 的容量限制。

如果历史版本造成明显的存储压力，可以考虑：

- 差异存储。
- 定期快照。
- IndexedDB。

不要在没有必要时引入复杂数据库。

---

# 七、Phase 3.4：LLM 驱动的对象演化

有了 Patch、Diff、版本管理之后，才正式接入 LLM。

## 7.1 修改请求

用户可以针对一个对象发出自然语言指令。

例如：

```text
把当前交通信号灯的绿灯持续时间改成 30 秒，
并增加一个倒计时显示。
```

系统需要向 LLM 提供：

1. 当前对象类型。
2. 当前 Definition 或 Descriptor。
3. 当前 revision。
4. 对象属性。
5. 当前 State。
6. 已有 Events。
7. 已有 Behaviors。
8. 当前支持的修改操作。
9. 用户修改要求。

不应无差别地把整个应用的所有数据都塞进提示词。

## 7.2 结构化响应

LLM 返回：

- 修改理解。
- 修改计划。
- ObjectEvolutionPatch。
- 修改假设。
- 潜在影响。
- 不支持的部分。

建议结构：

```typescript
interface EvolutionResponse {
  status: "success" | "partial" | "unsupported" | "clarification"

  targetObjectId: string

  baseRevision: number

  patch?: ObjectEvolutionPatch

  summary?: string

  assumptions?: string[]

  warnings?: string[]

  unsupported?: string[]

  clarification?: string[]
}
```

根据现有 GenerationResponse 设计兼容的协议，不要破坏 Phase 2 和 Phase 2.5 的生成流程。

## 7.3 LLM 的职责

LLM 负责：

- 理解用户意图。
- 识别修改目标。
- 分析依赖关系。
- 选择合适的 Patch 操作。
- 提出修改方案。
- 说明修改影响。

Forma 负责：

- 校验 Patch。
- 检查 revision。
- 生成候选对象。
- 计算 Diff。
- 运行候选对象。
- 等待用户确认。
- 应用和保存。

## 7.4 修改能力目录

参考 Phase 2.5 的 Declarative Capability Catalog。

新增：

`buildEvolutionCapabilityCatalog()`

从实际代码生成当前支持的修改能力。

不要在 Prompt 中硬编码一份可能过时的操作列表。

## 7.5 有限自动修复

沿用现有生成服务的错误反馈机制。

如果 Patch 不合法：

1. 收集结构化错误。
2. 反馈给 LLM。
3. 允许有限次数修复。
4. 再次校验。

禁止无限修复。

---

# 八、Phase 3.5：Object Composition 基础模型

完成对象演化后，开始建立对象组合能力。

这是本阶段第二个核心方向。

首先明确：

**Object Composition 不是把多个对象放进一个容器，而是建立对象之间明确、可校验、可执行的关系。**

## 8.1 Composite Object

引入一个组合对象概念：

`CompositeObjectDefinition`

它描述一个由多个对象实例和连接关系构成的系统。

建议结构：

```typescript
interface CompositeObjectDefinition {
  schemaVersion: number

  compositionId: string

  metadata: {
    name: string
    description?: string
  }

  children: CompositeChild[]

  connections: ObjectConnection[]

  presentation?: CompositePresentation
}
```

其中：

CompositeChild：

```typescript
interface CompositeChild {
  childId: string

  objectRef: {
    definitionId?: string
    objectId?: string
    source: "builtin" | "declarative"
  }

  overrides?: Record<string, unknown>

  layout?: {
    x: number
    y: number
    width?: number
    height?: number
  }
}
```

以上仅为结构示意。

请结合当前对象模型设计最终 Schema。

尤其要明确：

- 复用已有 Definition。
- 引用已有对象实例。
- 创建新的子对象实例。
- 子对象独立持久化。
- 删除组合对象时如何处理子对象。

不要让 CompositeObject 变成多个对象完整 JSON 的简单复制品。

## 8.2 连接关系 ObjectConnection

对象之间需要明确的连接定义。

建议至少考虑三类：

### A. Data Binding

一个对象的输出成为另一个对象的输入。

例如：

```text
TemperatureSensor.temperature
            |
            v
Thermostat.currentTemperature
```

### B. Event Binding

一个对象发出的事件触发另一个对象的行为。

例如：

```text
TrafficLight.stateChanged
            |
            v
Vehicle.onSignalChanged
```

### C. Control Binding

一个对象的状态或条件影响另一个对象是否可以执行某种行为。

例如：

```text
PedestrianLight.state == "green"
            |
            v
Vehicle.movementEnabled = false
```

这三种关系可以有不同的执行语义。

不要简单地统一为任意表达式执行。

## 8.3 对象端口（Ports）

建议为对象建立明确的输入和输出端口概念。

例如：

```typescript
interface ObjectPort {
  id: string

  name: string

  direction: "input" | "output"

  dataType: "number" | "string" | "boolean" | "event" | "object"

  description?: string
}
```

对象端口用于描述对象可以向外提供什么，以及可以接收什么。

例如：

交通信号灯：

Inputs:

- setMode
- manualNext

Outputs:

- currentState
- remainingTime
- stateChanged

车辆：

Inputs:

- signalState
- movementAllowed

Outputs:

- position
- speed
- arrived

端口必须来自对象的实际能力定义。

不能让 LLM 连接不存在的端口。

## 8.4 Connection Validator

建立独立的组合关系校验机制。

至少验证：

- 源对象存在。
- 目标对象存在。
- 源端口存在。
- 目标端口存在。
- 端口方向正确。
- 数据类型兼容。
- 对象关系没有引用自身的非法情况。
- 不存在不允许的循环依赖。
- 不存在无效的事件映射。
- 不存在未授权的控制行为。

对于循环关系：

不能一概拒绝所有环。

需要区分：

- 允许的事件循环。
- 允许的反馈系统。
- 不允许的同步数据依赖循环。
- 可能导致无限递归的事件触发循环。

第一版优先支持简单、可预测的有向关系。

对无法安全解释的循环直接拒绝，并给出诊断。

---

# 九、Phase 3.6：Composition Runtime

组合关系定义完成后，需要建立运行机制。

## 9.1 Runtime 目标

组合对象必须能够：

- 创建子对象。
- 初始化子对象。
- 管理子对象生命周期。
- 建立连接。
- 传递数据。
- 分发事件。
- 处理控制关系。
- 观察整体运行状态。
- 暂停和恢复整个组合系统。
- 保存和恢复。

建议架构：

```text
Composite Runtime
       |
       +------------------+
       |                  |
       v                  v
   Child Manager     Connection Manager
       |                  |
       v                  v
   Object Runtime      Data/Event Router
       |                  |
       +---------+--------+
                 |
                 v
          System Scheduler
                 |
                 v
           System State
```

这只是逻辑架构。

优先复用现有 Runtime、Adapter、Event 和 Timer 机制。

不要复制出一套完全独立的对象运行体系。

## 9.2 子对象隔离

组合中的每个子对象仍然保持自己的：

- Instance ID。
- State。
- Parameters。
- Definition。
- Runtime。
- Revision。
- Event History。

组合对象只是管理和连接它们。

一个子对象发生错误，不应默认导致其他子对象的状态损坏。

需要明确组合级错误策略：

- 某个子对象失败。
- 某条连接失效。
- 事件无法传递。
- 数据类型不匹配。
- 整个组合系统暂停。

## 9.3 事件传播

需要防止事件循环。

例如：

```text
A.event
  -> B.event
  -> C.event
  -> A.event
```

应有：

- 单次事件传播的最大深度。
- 最大事件数量。
- 事件关联 ID。
- 传播链追踪。
- 重入保护。
- 诊断记录。

不能因为一个事件形成无限触发链而卡死整个应用。

## 9.4 数据传播

对于 Data Binding：

应明确采用哪种语义：

- 单向数据流。
- 事件触发更新。
- 受控双向绑定。

第一版建议以单向数据流为主。

避免无约束的双向绑定和隐式循环更新。

数据传播应具备明确的更新顺序和错误处理机制。

## 9.5 时间与调度

组合对象可能包含多个有时间行为的子对象。

例如：

- 交通灯每隔一段时间切换。
- 车辆持续移动。
- 行人持续等待。
- 倒计时持续变化。

需要明确：

- 时间基准。
- 时间推进机制。
- 暂停和恢复语义。
- 子对象时钟是否共享。
- 时间缩放。
- 定时任务管理。

优先研究复用现有 Timer Scheduler 的可能性。

不要简单地为每个子对象创建一套互不协调的 setInterval。

对于第一版：

建议提供一个组合级时钟，子对象可以选择跟随组合级时钟，或者使用独立时钟。

不必立即实现复杂的实时分布式调度。

---

# 十、Phase 3.7：组合对象的可视化工作台

组合对象需要一个不同于单对象的展示方式。

我建议引入：

**Composition Workspace**

它不是简单的对象列表，而是一个可以观察对象及其关系的工作空间。

## 10.1 基础布局

建议采用：

```text
+----------------------------------------------------+
| 组合系统名称              运行  暂停  重置  保存   |
+----------------------------------------------------+
|                                                    |
|                Composition Canvas                 |
|                                                    |
|       [Object A] ------> [Object B]                |
|             |                                      |
|             |                                      |
|             +----------> [Object C]                |
|                                                    |
|                                                    |
+----------------------+-----------------------------+
| 对象列表             | 属性 / 关系 Inspector       |
|                      |                             |
| Object A             | 当前状态                    |
| Object B             | 输入端口                    |
| Object C             | 输出端口                    |
|                      | 连接关系                    |
+----------------------+-----------------------------+
```

实际视觉风格沿用 Forma 现有设计。

## 10.2 画布能力

至少支持：

- 显示组合中的对象。
- 对象位置调整。
- 显示连接线。
- 显示连接方向。
- 选中对象。
- 查看对象详情。
- 查看连接详情。
- 添加子对象。
- 删除子对象。
- 调整布局。

第一版不要求实现完整流程图编辑器。

## 10.3 对象详情

点击子对象时：

可以进入其单对象视图。

用户仍然可以像以前一样：

- 观察 SVG。
- 查看 Inspector。
- 修改属性。
- 执行行为。
- 查看状态。

组合视图与单对象视图应该共享同一个对象实例，而不是创建两个互不相关的副本。

## 10.4 连接详情

点击连接线时，展示：

- 源对象。
- 源端口。
- 目标对象。
- 目标端口。
- 连接类型。
- 当前连接状态。
- 最近一次传播记录。
- 连接错误。

---

# 十一、Phase 3.8：LLM 驱动的对象组合

完成基础 Composition Runtime 后，再接入 LLM。

## 11.1 用户需求

例如：

```text
创建一个十字路口交通模拟系统。

包含：
1. 南北方向车辆信号灯。
2. 东西方向车辆信号灯。
3. 南北方向行人信号灯。
4. 东西方向行人信号灯。
5. 两辆演示车辆。

规则：
- 南北方向绿灯时，东西方向必须是红灯。
- 行人绿灯时，对应方向车辆必须停止。
- 两个方向不能同时允许车辆通行。
- 所有信号灯由统一的控制周期协调。
- 显示每个信号灯的当前状态和剩余时间。
- 可以暂停、继续和重置整个系统。
```

LLM 应该能够：

1. 理解整个系统。
2. 识别需要哪些对象。
3. 选择已有对象或生成新的声明式对象。
4. 为子对象分配独立 ID。
5. 定义必要端口。
6. 定义对象连接。
7. 定义系统级行为。
8. 生成 CompositeObjectDefinition。
9. 通过组合校验。
10. 生成系统预览。
11. 等待用户确认。
12. 创建组合对象。

## 11.2 组合生成协议

建议建立：

`CompositionGenerationResponse`

支持：

- success
- partial
- unsupported
- clarification

生成结果应包括：

- CompositeObjectDefinition。
- 子对象创建计划。
- 连接关系。
- 系统规则。
- 假设。
- 警告。
- 不支持的部分。

LLM 不应直接返回一段可执行的流程脚本。

## 11.3 复用现有对象

生成组合时，LLM 应优先选择已有对象能力。

如果已有交通灯 Definition 可以满足要求，就不应重复生成一套完全相同的对象定义。

但是：

每个子对象实例必须独立。

改变一个信号灯的参数，不应意外修改其他使用同一 Definition 的实例。

## 11.4 组合预览

确认前展示：

- 组合系统概述。
- 子对象清单。
- 每个子对象的类型。
- 对象之间的关系。
- 连接图。
- 系统级规则。
- 预览运行效果。

用户可以：

- 确认。
- 修改需求。
- 拒绝。
- 对部分子对象提出修改。

确认后再正式创建。

如果创建中途失败，必须能够回滚本次创建产生的资源，不留下不完整的组合对象。

---

# 十二、Phase 3.9：跨对象演化

这是 Object Evolution 和 Composition 真正结合的地方。

用户可以针对整个组合系统提出修改。

例如：

- 增加一组行人信号灯。
- 将南北方向绿灯时间改为 40 秒。
- 增加第三辆车辆。
- 修改车辆与信号灯之间的控制关系。
- 将两个交通灯的周期同步。
- 增加紧急车辆优先通行规则。

LLM 必须理解：

- 当前组合结构。
- 子对象 Definition。
- 子对象 Instance。
- 当前连接关系。
- 对象端口。
- 系统级约束。
- 当前组合 revision。

生成的修改可能涉及：

- 修改一个子对象。
- 修改多个子对象。
- 新增子对象。
- 删除子对象。
- 新增连接。
- 修改连接。
- 删除连接。
- 修改组合级规则。

## 12.1 CompositeEvolutionPatch

建议建立组合级修改协议。

概念示例：

```typescript
interface CompositeEvolutionPatch {
  compositionId: string

  baseRevision: number

  operations: CompositeEvolutionOperation[]
}
```

操作包括：

- add-child
- remove-child
- evolve-child
- add-connection
- update-connection
- remove-connection
- update-layout
- update-system-rule

具体 Schema 以实际实现为准。

## 12.2 跨对象 Diff

预览中必须能够看到：

```text
组合系统：十字路口

修改摘要：

新增对象：
  + 行人信号灯（南侧）

修改对象：
  车辆信号灯（南北方向）
    greenDuration: 30 → 40

新增连接：
  + pedestrian-south.state
      -> vehicle-north.movementAllowed

删除连接：
  无

其他对象：
  无变化
```

同时展示修改后的整体组合效果。

## 12.3 跨对象原子性

组合修改涉及多个对象时，必须保证事务性。

不能出现：

- A 对象已经修改。
- B 对象修改失败。
- 连接关系却已经更新。

应当：

1. 检查组合 revision。
2. 验证全部修改。
3. 构建候选组合状态。
4. 校验所有对象。
5. 校验全部连接。
6. 校验系统约束。
7. 生成完整 Diff。
8. 等待用户确认。
9. 原子提交。
10. 保存新版本。

失败时保留原有组合系统。

---

# 十三、Phase 3.10：统一对象历史与持久化

需要考虑对象和组合对象之间的持久化关系。

## 13.1 Definition 与 Instance

继续区分：

- Definition：对象定义。
- Instance：对象实例。
- Composition：组合定义。
- Composition Instance：组合实例。

不要把它们混成一个巨大的 JSON。

## 13.2 生命周期

需要明确：

- 独立对象可以独立存在。
- 对象可以被组合引用。
- 一个对象可以被多个组合引用，但是否共享实例必须显式指定。
- 默认不同组合使用独立实例。
- 删除组合不应误删独立对象。
- 删除子对象时必须检查组合依赖。
- 删除 Definition 时必须检查实例引用。

## 13.3 持久化

保存：

- Object Definitions。
- Object Instances。
- Object Revisions。
- Composition Definitions。
- Composition Instances。
- Connections。
- Layout。
- Runtime State。
- 必要的历史数据。

恢复时：

- 校验所有 Definition。
- 校验所有实例引用。
- 校验连接关系。
- 恢复对象状态。
- 重建事件订阅。
- 重建时间调度。
- 默认采用安全恢复策略。

不能直接恢复旧的定时器句柄或其他运行时资源引用。

## 13.4 导入与导出

支持：

- 单对象导出。
- 单对象导入。
- 组合系统整体导出。
- 组合系统整体导入。

导入组合系统时，应检查所有依赖对象是否齐全。

如果缺少 Definition、端口或连接目标，必须明确报告。

不要默默忽略缺失依赖。

---

# 十四、Phase 3.11：AI Assistant 的统一上下文

这是产品层面的一个重要改进。

当前 AI 主要围绕创建对象展开。

未来需要支持：

- 当前对象级交互。
- 当前组合级交互。
- 工作空间级交互。

三种上下文。

## 14.1 Object Context

用户针对某一个对象提问或发出修改命令。

例如：

「为什么这个交通灯没有切换？」

LLM 能看到：

- 对象定义。
- 当前状态。
- 当前参数。
- 运行状态。
- 事件历史。
- 最近的错误。

## 14.2 Composition Context

用户针对整个组合系统交互。

例如：

「为什么东西方向的车辆信号灯没有亮绿灯？」

LLM 能看到：

- 组合结构。
- 相关子对象。
- 连接关系。
- 相关状态。
- 事件传播记录。
- 系统级约束。

不需要把整个组合系统的所有内容无差别塞入 Prompt。

应根据问题检索相关上下文。

## 14.3 Workspace Context

用户可以针对当前工作空间提出更高层次的任务。

例如：

「把这个十字路口改造成一个包含四个方向和行人过街的完整模拟器。」

LLM 应理解当前已有对象和组合系统，在此基础上提出演化计划。

注意：

工作空间级交互不意味着可以任意修改全部对象。

所有修改仍然需要经过 Patch、Diff、校验和用户确认。

---

# 十五、Phase 3.12：测试与安全

本阶段引入的能力会显著增加系统复杂度，必须同步加强测试。

## 15.1 Object Evolution 测试

覆盖：

- 修改参数。
- 增加参数。
- 删除参数。
- 增加 State。
- 修改 State。
- 删除 State。
- 增加 Event。
- 修改 Transition。
- 修改 Computed。
- 修改 SVG。
- 修改交互绑定。
- 修改失败。
- 自动修复。
- Revision 冲突。
- Undo。
- Redo。
- 恢复历史版本。

## 15.2 Composition 测试

覆盖：

- 创建组合。
- 添加子对象。
- 删除子对象。
- 多个对象引用同一个 Definition。
- 多个独立实例。
- Data Binding。
- Event Binding。
- Control Binding。
- 端口类型不匹配。
- 端口不存在。
- 连接目标不存在。
- 事件循环。
- 数据循环。
- 子对象运行失败。
- 子对象暂停和恢复。
- 组合级 Reset。
- 组合保存和恢复。

## 15.3 事务测试

重点验证：

- 单对象 Patch 原子性。
- 组合级修改原子性。
- 创建失败回滚。
- 连接失败回滚。
- Revision 冲突。
- 并发修改。
- 恢复失败时的数据一致性。

## 15.4 LLM 测试

使用 Mock Provider 建立确定性测试。

同时使用 DeepSeek 进行实际测试。

测试场景包括：

### 对象修改

1. 修改参数。
2. 增加状态。
3. 增加行为。
4. 修改 SVG。
5. 同时修改多个相关部分。
6. 要求修改不支持的功能。
7. 模糊的修改要求。
8. 与当前对象冲突的要求。

### 对象组合

1. 创建两个对象的简单组合。
2. 创建多个对象的组合。
3. 建立 Data Binding。
4. 建立 Event Binding。
5. 建立 Control Binding。
6. 创建存在非法连接的组合。
7. 修改已有组合。
8. 增加子对象。
9. 删除子对象。
10. 修改多个对象及其连接关系。

需要记录：

- 首次生成成功率。
- 自动修复成功率。
- 修改准确率。
- Diff 准确率。
- 组合关系正确率。
- Runtime 执行正确率。
- 平均响应时间。
- Token 消耗。

区分 Mock 结果和真实模型结果。

不要将少量测试样例的成功率表述为普遍保证。

## 15.5 安全测试

继续坚持：

- 不执行任意 JavaScript。
- 不使用 eval。
- 不允许 LLM 直接访问 DOM。
- 不允许 LLM 直接操作浏览器全局对象。
- 不允许未经声明的网络请求。
- 不允许任意文件访问。
- 不允许任意动态 import。
- 不允许无限递归。
- 不允许无限事件传播。
- 不允许越权修改其他对象。
- 不允许绕过用户确认。

对于跨对象操作，必须进行权限和引用范围检查。

---

# 十六、UI 与产品体验要求

Forma 需要继续保持已有的现代、简洁、偏工具型的视觉风格。

不要为了新功能把界面做成复杂的传统低代码平台。

## 16.1 单对象工作区

保留目前的：

- 对象说明。
- 对象属性。
- 当前状态。
- 对象行为。
- SVG 视觉区域。
- Inspector。
- AI Diagnostics。

增加：

- 对象修改入口。
- 修改历史。
- Revision。
- Undo / Redo。

## 16.2 AI 修改交互

建议增加一个轻量的对象级 AI 操作区域。

用户输入：

「把绿灯时间改成 30 秒。」

系统生成修改方案。

预览展示：

- 修改摘要。
- 差异。
- 修改后的对象效果。
- 确认和拒绝操作。

不要把整个修改流程做成复杂的多步骤向导。

## 16.3 组合工作区

增加组合对象的工作台视图。

重点是：

- 对象。
- 连接。
- 整体运行。
- 局部观察。
- 系统级 Inspector。

不需要一次性实现完整的流程图编辑器。

## 16.4 视觉要求

- 现代简洁。
- 层级明确。
- 信息密度合理。
- 交互有反馈。
- 画布留白充足。
- 连接线清晰。
- 选中状态明确。
- 适配不同窗口尺寸。
- 支持移动端基础浏览。

保持现有 UI 风格，不进行无关的整体重设计。

---

# 十七、明确的范围边界

Phase 3 不等于把 Forma 变成一个完整的通用软件开发平台。

以下暂不属于本阶段：

1. 任意 JavaScript 生成和执行。
2. 任意 HTML 页面生成。
3. Python 代码执行。
4. 完整工作流/BPMN 引擎。
5. 分布式对象运行。
6. 云端多用户协作。
7. 实时多人编辑。
8. 对象市场和插件市场。
9. 任意第三方 API 集成。
10. 完整三维物理引擎。
11. 复杂的分布式事件总线。
12. 多 Agent 自主协作。
13. 任意跨对象脚本。
14. 自动化部署和云端运行。

本阶段只需要建立本地、可控、可验证的对象演化与组合机制。

不要过度设计。

---

# 十八、实施阶段与优先级

本阶段内容较多，必须严格分阶段推进。

不要一开始就同时开发所有能力。

## Phase 3.0：架构审查与协议设计

目标：

在现有代码基础上明确：

- Object Evolution。
- Object Revision。
- Object Diff。
- Composite Object。
- Object Ports。
- Object Connections。
- Composition Runtime。

交付：

- 架构分析。
- 数据模型。
- API 设计。
- 事务边界。
- 持久化方案。
- 实施计划。

首先检查现有代码，避免重复建设。

## Phase 3.1：Object Evolution Core

<badge color="success">P0</badge>

实现：

1. ObjectEvolutionPatch。
2. Patch Validator。
3. Revision。
4. Diff Engine。
5. 候选对象构造。
6. 原子应用。
7. Undo / Redo。
8. 历史记录。

首先通过手工 Patch 验证，不急于接入 LLM。

## Phase 3.2：Object Evolution UI

<badge color="success">P0</badge>

实现：

1. 对象修改入口。
2. 修改前后 Diff。
3. 候选对象预览。
4. 用户确认。
5. 拒绝修改。
6. Undo / Redo。
7. 历史版本查看。

使用手工 Patch 完成完整闭环。

## Phase 3.3：LLM Object Evolution

<badge color="success">P0</badge>

实现：

1. Evolution Prompt。
2. Evolution Response。
3. Patch 生成。
4. Revision 检查。
5. 自动修复。
6. 修改预览。
7. 用户确认。
8. 应用修改。

验收：使用 DeepSeek 成功修改一个已有交通信号灯，并且保留其他未修改内容。

同时验证至少一种内置对象的参数修改。

## Phase 3.4：Composition Model

<badge color="info">P1</badge>

实现：

1. CompositeObjectDefinition。
2. CompositeObjectInstance。
3. Object Ports。
4. Object Connections。
5. Connection Validator。
6. 组合持久化模型。

先通过手工定义完成测试。

## Phase 3.5：Composition Runtime

<badge color="info">P1</badge>

实现：

1. Child Object Manager。
2. Connection Manager。
3. Data Router。
4. Event Router。
5. Control Binding。
6. 事件循环保护。
7. 组合生命周期。
8. 组合级调度。

## Phase 3.6：Composition Workspace

<badge color="info">P1</badge>

实现：

1. 组合画布。
2. 子对象展示。
3. 连接线。
4. 选中与 Inspector。
5. 整体运行。
6. 局部对象观察。
7. 添加和删除子对象。

## Phase 3.7：LLM Composition Generation

<badge color="info">P1</badge>

实现：

1. Composition Prompt。
2. 子对象规划。
3. Definition 生成。
4. Connection 生成。
5. 组合校验。
6. 组合预览。
7. 用户确认。
8. 创建组合。

验收：通过 DeepSeek 创建一个由多个信号灯构成的协作系统。

## Phase 3.8：Composite Evolution

<badge color="warning">P2</badge>

实现：

1. 组合级 Patch。
2. 跨对象 Diff。
3. 跨对象候选预览。
4. 组合事务。
5. 跨对象 LLM 修改。
6. 组合历史版本。

## Phase 3.9：统一 AI Context

<badge color="warning">P2</badge>

实现：

- Object Context。
- Composition Context。
- Workspace Context。
- 上下文选择和裁剪。
- 相关对象检索。
- 运行状态摘要。
- 诊断信息注入。

---

# 十九、核心验收场景

必须用真实的使用场景证明能力，而不是只依靠单元测试。

## 验收 A：修改现有交通信号灯

已有对象：

一个三色交通信号灯。

用户输入：

```text
将绿灯持续时间改为 30 秒，
增加一个剩余时间显示，
并且剩余时间低于 5 秒时让绿灯闪烁。
```

预期：

1. LLM 读取现有对象。
2. 理解当前 Definition。
3. 生成增量 Patch。
4. 保留原有红灯和黄灯规则。
5. 增加必要的 Computed 或 Behavior。
6. 修改 SVG 视觉表达。
7. 生成修改前后的 Diff。
8. 预览修改结果。
9. 用户确认。
10. 正式应用。
11. 对象正常运行。
12. 可以 Undo。
13. 可以 Redo。
14. 刷新后修改仍然存在。

## 验收 B：修改内置对象

用户选择现有 Spring Oscillator。

输入：

```text
将质量改为 2kg，劲度系数改为 20N/m。
```

预期：

- LLM 正确识别对象。
- 生成两个参数修改。
- 通过现有 Adapter。
- 不绕过领域校验。
- 显示 Diff。
- 用户确认。
- 修改生效。
- Undo 可以恢复原参数。

## 验收 C：创建两个对象的简单组合

用户输入：

```text
创建两个交通信号灯。

第一个信号灯控制车辆通行。
第二个信号灯控制行人通行。

车辆信号灯为绿灯时，行人信号灯必须为红灯。
行人信号灯为绿灯时，车辆信号灯必须为红灯。

两个信号灯需要协调运行。
```

预期：

- 创建两个独立实例。
- 两个对象分别有自己的 Definition / State。
- 建立必要的端口。
- 建立控制连接。
- 组合 Runtime 能够运行。
- 状态切换符合规则。
- 能够暂停和恢复整体系统。
- 单独查看每个对象。
- 能够保存和恢复组合。

## 验收 D：修改组合系统

已有两个信号灯的组合系统。

用户输入：

```text
增加一个紧急状态。

当紧急状态触发时，
所有普通信号灯都切换到红灯，
并且禁止车辆通行。

增加一个手动解除紧急状态的操作。
```

预期：

- LLM 理解整个组合。
- 修改相关对象。
- 增加必要连接。
- 不影响无关对象。
- 展示跨对象 Diff。
- 通过完整组合校验。
- 用户确认后原子应用。
- 整个系统正常运行。
- 可以撤销。

这是 Phase 3 的高级验收场景。

---

# 二十、最终工程质量要求

继续沿用现有技术链：

- Vue 3。
- TypeScript strict。
- Vite。
- SVG。
- Vitest。
- Playwright。
- pnpm。
- GitHub Actions。

必须保持：

- Typecheck 通过。
- Lint 通过。
- Unit Tests 通过。
- Build 通过。
- E2E 通过。

原有功能必须完整回归：

1. Triangle。
2. Spring Oscillator。
3. TCP State Machine。
4. ObjectBlueprint 生成。
5. DeclarativeObjectDefinition 生成。
6. DeepSeek Provider。
7. Mock Provider。
8. 对象保存与恢复。
9. 导入和导出。
10. 原有 SVG 呈现。

GitHub Pages 静态部署模式仍然需要正常工作。

本地代理模式继续保留。

不要将 API Key 写入仓库。

---

# 二十一、文档与交付

完成后新增：

`docs/phase3-notes.md`

建议包括：

1. Phase 3 目标。
2. Object Evolution 架构。
3. ObjectEvolutionPatch 协议。
4. Diff Engine。
5. Revision 与历史管理。
6. Undo / Redo。
7. CompositeObjectDefinition。
8. Object Ports。
9. Object Connections。
10. Composition Runtime。
11. LLM Evolution Pipeline。
12. LLM Composition Pipeline。
13. 持久化设计。
14. 安全机制。
15. 测试结果。
16. 未完成事项。
17. 技术债务。
18. 下一阶段建议。

同时更新 README。

必须如实区分：

- 已实现并测试。
- 已实现但尚未充分验证。
- 规划中。
- 尚未实现。

Phase 2.5 的文档也应同步修正：

将用户通过 DeepSeek 实际生成的两个对象记录为真实模型验证案例：

- 双色交通信号灯。
- 无黄灯交通信号灯（带倒计时）。

注明这是实际人工验证的代表性案例，不虚构测试数量或统计成功率。

---

# 二十二、开发执行要求

现在开始执行 Phase 3。

首先检查：

1. 当前 Git 工作区状态。
2. 当前分支。
3. 现有代码。
4. Phase 0～2.5 的阶段文档。
5. 当前对象创建和运行流程。
6. 当前对象持久化机制。
7. 当前 DeepSeek 配置及生成服务。

然后给出：

- 现有架构分析。
- Phase 3 设计方案。
- 主要技术决策。
- 实施顺序。
- 可能的风险。

之后直接开始开发，不要停留在设计文档阶段。

执行原则：

### 原则 1：增量演进

不推倒现有架构。

不重写原有领域模型。

不破坏 Phase 2.5 的 Declarative Runtime。

### 原则 2：先完成 Object Evolution

先把单对象修改、Diff、预览、确认、Undo/Redo 做扎实。

通过完整测试后再进入 Composition。

### 原则 3：先手工验证 Runtime，再接入 LLM

与 Phase 2.5 一样：

先通过手工构造的 Patch 和 Composition Definition 验证执行能力。

再通过 Mock Provider 验证生成链路。

最后使用真实 DeepSeek API 验证生成质量。

### 原则 4：避免过度抽象

不要一开始就设计一个庞大的万能对象系统。

只实现当前实验真正需要的能力。

每增加一个抽象，都应有实际使用场景和测试证明其价值。

### 原则 5：保持安全边界

LLM 只能生成受约束的结构化修改和组合定义。

所有操作都必须经过 Validator。

所有正式修改都必须经过用户确认。

### 原则 6：持续测试

每完成一个模块，立即运行对应测试。

不要等到整个 Phase 3 结束才进行集成测试。

### 原则 7：不擅自扩大范围

如果发现当前架构存在无法直接解决的问题：

先分析问题，提出最小必要改造。

不要为了实现某个功能而擅自引入复杂的新技术栈。

### 原则 8：Git 操作

不要提交 Git Commit。

不要创建 PR。

不要推送代码。

由我自行检查和提交。

---

# 二十三、Phase 3 最终目标

Phase 3 完成后，我希望能够看到这样的使用过程：

第一步：

用户创建一个交通信号灯。

第二步：

用户告诉 Forma：

「增加倒计时，并让最后五秒闪烁。」

Forma 理解现有对象，生成增量修改，展示 Diff 和预览，等待确认，然后安全应用。

第三步：

用户创建另一个行人信号灯。

第四步：

用户告诉 Forma：

「让这两个信号灯协同工作，车辆绿灯时行人必须红灯。」

Forma 创建对象连接，建立组合系统。

第五步：

用户继续提出：

「增加紧急模式，触发时所有车辆信号灯变红。」

Forma 理解整个组合系统，修改多个对象及其关系，展示跨对象差异，等待确认，然后原子应用。

最终形成：

```text
              Natural Language
                     |
                     v
                  LLM
                     |
             +-------+-------+
             |               |
             v               v
       Object Evolution  Object Composition
             |               |
             v               v
       Evolution Patch   Composition Definition
             |               |
             v               v
        Diff / Preview   Composition Validator
             |               |
             +-------+-------+
                     |
                     v
              User Confirmation
                     |
                     v
               Runtime Apply
                     |
             +-------+-------+
             |               |
             v               v
        Object Runtime  Composition Runtime
             |               |
             +-------+-------+
                     |
                     v
            Interactive Digital System
```

**Forma 的目标不是让 LLM 生成越来越复杂的 JSON，而是让用户能够通过自然语言创造、理解、修改和组合数字对象。**

Phase 2.5 解决了「创造一个新对象」。

Phase 3 要解决：

- 对象如何持续演化？
- 对象之间如何建立关系？
- 多个对象如何协作？
- LLM 如何理解和修改整个系统？

这将是 Forma 从生成式对象平台迈向生成式数字系统平台的关键阶段。

现在开始执行 Phase 3。

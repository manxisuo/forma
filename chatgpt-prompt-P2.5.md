# Forma — Phase 2.5：Generative Model & Visualization

## 一、项目背景

Forma 是一个探索「生成式交互对象（Generative Interactive Objects）」的软件项目。

项目的核心理念：

**让 LLM 根据自然语言创造具有自身结构、属性、状态、行为和视觉表达的数字对象，使这些对象能够被观察、操作、探索和持续演化。**

Forma 不是普通的 AI 网页生成器、SVG 生成器或低代码平台。

我们希望探索一种不同的技术路线：

```text
用户自然语言
     |
     v
    LLM
     |
     v
生成式对象定义
     |
     v
Forma 校验与解释
     |
     v
通用 Runtime
     |
     +----------+
     |          |
     v          v
  Domain      Renderer
  Runtime     (SVG)
     |          |
     +----+-----+
          |
          v
   Interactive Object
```

核心原则：

- LLM 负责理解需求、设计对象结构、定义规则和生成视觉描述。
- Forma 负责校验、解释、执行和管理对象。
- 对象的运行结果必须来自真实的规则执行，而不是预设动画或伪造数据。
- 视觉呈现是对象的一部分，但不能取代对象本身的内部模型。
- 不允许将任意 LLM 生成的 JavaScript 直接注入主应用执行。

项目仓库：

https://github.com/manxisuo/forma

在线 Demo：

https://manxisuo.github.io/forma/

当前技术栈：

- Vue 3
- TypeScript（strict mode）
- Vite
- 原生 SVG
- Vue Reactivity API
- Vitest
- Playwright
- pnpm
- GitHub Actions / GitHub Pages

继续沿用现有技术栈，不进行无关的技术替换。

---

# 二、此前阶段的完成情况

## Phase 0：Technical Prototypes（完成）

完成三个不同类型的交互式对象：

| 对象 | 类型 | 核心机制 |
|---|---|---|
| Triangle | 几何对象 | 几何关系、约束与派生计算 |
| Spring Oscillator | 动力学对象 | 物理方程、数值积分、连续时间 |
| TCP State Machine | 状态机对象 | 状态转换、事件驱动 |

## Phase 1：Object Contract（完成）

建立了：

- ObjectDescriptor
- Descriptor Schema
- ObjectPatch
- ObjectInspector
- Object Factory / Hydrate
- 对象序列化与恢复
- 基础 Runtime 机制

## Phase 1.5：Object Contract Hardening（完成）

完成：

- 通用和领域级校验。
- State 与 Properties 的权威关系。
- Patch 安全校验。
- ObjectAdapter 统一操作协议。
- 复合行为事务语义。
- 对象恢复安全性。

## Phase 2：LLM Object Generation（完成）

已经实现：

- ObjectBlueprint。
- Object Type Registry。
- LLM Provider 抽象。
- Mock Provider。
- OpenAI-compatible Provider。
- DeepSeek API 实际接入测试。
- Prompt Builder。
- Blueprint 校验与自动修复。
- 对象生成预览与确认。
- 多实例对象管理。
- 对象保存、恢复、导入和导出。
- AI Diagnostics。
- Spring Mechanical Energy 能力。

已经使用真实 DeepSeek API 对三种对象进行了实际测试，包括正常生成、默认参数、能力选择、部分支持和不支持需求。

用户反馈实际测试场景的成功率基本达到 100%。

工程测试记录：

- Typecheck：通过。
- Unit Tests：131 项通过。
- Lint：通过。
- Build：通过。
- E2E：6 项通过。

详细文档：

- docs/phase0-summary.md
- docs/phase1-notes.md
- docs/phase1.5-notes.md
- docs/phase2-notes.md

开始开发前，必须阅读这些文档和实际代码。

如果文档与代码不一致，以实际代码为准。

---

# 三、Phase 2.5 的核心目标

阶段名称：

**Generative Model & Visualization**

中文名称：生成式模型与可视化。

本阶段最重要的目标：

**让 LLM 不再局限于选择已有对象类型和填写参数，而是能够定义一种新的、具有真实内部规则和交互行为的数字对象，并由 Forma 的通用运行时执行它。**

例如：

用户输入：

> 创建一个交通信号灯模拟器，包含红灯、黄灯、绿灯三种状态。绿灯持续 20 秒，黄灯持续 3 秒，红灯持续 25 秒。按照红、绿、黄、红的顺序循环。显示当前状态和倒计时，支持自动运行、暂停和手动切换。

当前 Phase 2 会返回 unsupported，因为没有预先实现交通信号灯对象。

Phase 2.5 希望实现：

1. LLM 理解交通信号灯的需求。
2. 设计对象内部状态。
3. 定义状态转换规则。
4. 定义时间触发条件。
5. 定义对象属性。
6. 设计 SVG 视觉表达。
7. 定义用户交互。
8. 生成 DeclarativeObjectDefinition。
9. Forma 校验定义。
10. 通用 Runtime 解释并运行。
11. SVG Renderer 根据对象状态动态呈现。
12. 用户可以暂停、恢复、手动操作和观察状态变化。
13. 对象能够保存、恢复和再次运行。

关键要求：

**整个过程中不需要为交通信号灯编写专门的 TrafficLightModel.ts、TrafficLight.vue 或 TrafficLightAdapter.ts。**

交通信号灯只是一个由声明式定义描述的对象。

Forma 使用已有的通用机制运行它。

这是本阶段最重要的验收目标。

---

# 四、核心架构设计：DeclarativeObjectDefinition

这是本阶段需要引入的新概念。

当前已有：

- ObjectBlueprint：描述如何创建一个已有类型的对象实例。
- ObjectDescriptor：描述一个已经存在的对象。
- Domain State：对象运行时的权威状态。

现在需要增加：

**DeclarativeObjectDefinition：描述一种新的、可以由 Forma 通用运行时解释执行的对象类型。**

它与 ObjectBlueprint 不是同一个概念。

## 4.1 三者关系

| 概念 | 职责 |
|---|---|
| ObjectBlueprint | 描述创建某个已有类型对象实例的意图 |
| DeclarativeObjectDefinition | 描述一种新对象的结构、状态、规则、行为和视觉表达 |
| ObjectDescriptor | 描述已经创建的对象实例及其当前状态 |

例如：

交通信号灯：

- DeclarativeObjectDefinition：定义交通信号灯是什么。
- ObjectDescriptor：某一个交通信号灯实例的当前数据。
- Domain State：当前亮的是红灯还是绿灯，剩余时间是多少。

一个 Definition 可以创建多个独立实例。

例如：

- 十字路口 A 的交通灯。
- 十字路口 B 的交通灯。

它们可以使用同一个 Definition，但拥有不同的实例 ID 和独立状态。

## 4.2 建议的数据结构

以下仅作为设计参考。

请根据实际项目代码确定最终类型。

```typescript
interface DeclarativeObjectDefinition {
  schemaVersion: number;

  definitionId: string;

  metadata: {
    name: string;
    description: string;
    category?: string;
  };

  parameters: ParameterDefinition[];

  state: StateDefinition[];

  initialState: Record<string, unknown>;

  computed: ComputedDefinition[];

  events: EventDefinition[];

  transitions: TransitionDefinition[];

  behaviors: BehaviorDefinition[];

  presentation: PresentationDefinition;
}
```

注意：

1. 不允许包含任意 JavaScript。
2. 不允许包含任意 TypeScript。
3. 不允许包含可执行脚本字符串。
4. 不允许包含任意动态 import。
5. 所有表达式必须使用受约束的结构化 AST。
6. 所有事件和行为必须经过校验。
7. 所有 SVG 元素必须属于允许的元素类型。
8. 不允许 Definition 自行突破 Runtime 的能力边界。

不要机械地照搬上述结构。

需要根据实际需求设计一个精简、稳定、可扩展的 Definition Schema。

---

# 五、Phase 2.5.1：架构设计与安全边界

在正式开发之前，先检查现有架构，明确新能力与现有能力之间的关系。

重点检查：

- ObjectBlueprint。
- ObjectDescriptor。
- ObjectAdapter。
- Object Type Registry。
- Object Factory。
- Runtime。
- Inspector。
- Object Persistence。
- Spring Simulation Clock。
- 现有 Renderer。

## 5.1 保留已有对象体系

Phase 2 的已有对象类型继续工作：

- triangle
- spring-oscillator
- tcp-state-machine

它们仍然使用各自的手工领域模型和 Adapter。

不要强行把它们改写为 DeclarativeObjectDefinition。

本阶段引入的是一条新的对象创建和执行路径。

```text
                    Forma
                      |
              Object Creation
                      |
             +--------+--------+
             |                 |
             v                 v
       Built-in Model    Declarative Model
             |                 |
             v                 v
        Existing Domain    Generic Runtime
          Adapter           Interpreter
             |                 |
             +--------+--------+
                      |
                      v
               Object Instance
                      |
                      v
                   Renderer
```

两种模式共存。

不要破坏已有对象。

## 5.2 Definition Validator

建立独立的 Definition 校验机制。

至少检查：

- schemaVersion。
- definitionId。
- 元数据。
- 参数定义。
- State 定义。
- InitialState。
- Computed。
- Events。
- Transitions。
- Behaviors。
- Presentation。
- SVG Scene Graph。

校验必须分层：

1. JSON 结构校验。
2. 类型校验。
3. 引用完整性校验。
4. 表达式 AST 校验。
5. 领域语义校验。
6. 资源限制校验。

例如：

- Transition 引用的 State 必须存在。
- Event 必须已定义。
- 表达式引用的变量必须存在。
- 参数类型必须匹配。
- State 的初始值必须符合定义。
- SVG 元素引用的属性必须有效。
- 不允许形成不支持的循环依赖。

LLM 返回的内容一律视为不可信数据。

不能使用 TypeScript 类型断言代替运行时校验。

## 5.3 资源限制

为了避免 LLM 生成过于庞大的对象定义，需要限制：

- Definition JSON 最大大小。
- State 数量。
- Parameter 数量。
- Transition 数量。
- Expression AST 最大节点数。
- 表达式嵌套深度。
- SVG 元素数量。
- SVG 层级深度。
- 文本长度。
- 定时任务数量。

具体限制应结合实际性能测试确定。

校验错误应给出明确路径和原因。

---

# 六、Phase 2.5.2：建立受限表达式引擎

这是通用声明式对象 Runtime 的重要基础。

对象不仅需要保存变量，还需要表达变量之间的关系。

例如：

交通信号灯：

```text
remainingTime = duration - elapsedTime
```

弹簧振子：

```text
acceleration = (-stiffness * position
                - damping * velocity) / mass
```

一个通用对象可能还需要：

```text
total = price * quantity
```

或者：

```text
isAdult = age >= 18
```

不能让 LLM 直接提供 JavaScript 表达式，然后通过 eval 执行。

需要设计受约束的 Expression AST。

## 6.1 支持的基本运算

建议第一版支持：

### 数值运算

- constant
- variable
- add
- subtract
- multiply
- divide
- modulo
- negate

### 比较运算

- equal
- notEqual
- greaterThan
- greaterThanOrEqual
- lessThan
- lessThanOrEqual

### 逻辑运算

- and
- or
- not

### 条件运算

- if
- conditional

### 数学函数

- abs
- min
- max
- round
- floor
- ceil
- sqrt
- pow
- sin
- cos
- tan

具体支持哪些运算，以实际需要为准。

第一版不要引入复杂的数学语言。

## 6.2 AST 示例

例如：

```json
{
  "op": "divide",
  "left": {
    "op": "subtract",
    "left": {
      "op": "variable",
      "name": "duration"
    },
    "right": {
      "op": "variable",
      "name": "elapsedTime"
    }
  },
  "right": {
    "op": "constant",
    "value": 1
  }
}
```

以上只是示例。

实际 AST 应采用简洁、一致的结构。

## 6.3 执行要求

表达式引擎必须：

- 纯函数式执行。
- 不访问浏览器全局对象。
- 不访问 DOM。
- 不执行网络请求。
- 不执行任意函数。
- 不读取任意文件。
- 不执行动态代码。
- 有明确的类型规则。
- 有明确的除零处理。
- 能够识别 NaN 和 Infinity。
- 有资源消耗限制。
- 可进行单元测试。

## 6.4 计算依赖

支持定义 Computed Properties。

例如：

```text
remainingTime
    depends on:
      duration
      elapsedTime
```

需要建立计算依赖关系。

优先使用拓扑排序或其他明确的依赖解析机制。

对于循环依赖：

- 检测并拒绝不支持的循环。
- 给出具体依赖链。
- 不允许无限递归。

派生属性必须由表达式引擎计算，不能由 LLM 生成当前数值后直接保存为权威数据。

## 6.5 测试

至少覆盖：

- 基本四则运算。
- 嵌套表达式。
- 变量引用。
- 比较。
- 条件。
- 数学函数。
- 除零。
- 非法变量。
- 类型错误。
- 循环依赖。
- NaN / Infinity。
- AST 深度限制。
- AST 节点数量限制。

---

# 七、Phase 2.5.3：建立声明式状态机引擎

状态机是第一种需要重点支持的生成式领域模型。

它具有清晰的结构，适合 LLM 生成，也容易验证。

## 7.1 状态定义

例如交通信号灯：

```json
{
  "states": [
    {
      "id": "red",
      "label": "红灯"
    },
    {
      "id": "green",
      "label": "绿灯"
    },
    {
      "id": "yellow",
      "label": "黄灯"
    }
  ]
}
```

状态 ID 必须唯一。

当前状态必须始终属于已定义的合法状态集合。

## 7.2 事件定义

例如：

- tick
- next
- pause
- resume
- reset

事件应包含必要的参数定义。

用户交互、定时器和内部事件都应该通过统一事件机制进入 Runtime。

## 7.3 转换规则

例如：

```text
red --timer--> green

green --timer--> yellow

yellow --timer--> red
```

转换规则可以包含：

- source。
- event。
- condition。
- target。
- actions。

示意：

```json
{
  "source": "red",
  "event": "timer",
  "target": "green",
  "actions": []
}
```

实际字段以最终 Schema 为准。

## 7.4 Actions

需要支持有限的声明式动作。

第一版建议支持：

- set：设置 State。
- increment：数值增加。
- decrement：数值减少。
- emit：发出内部事件。
- reset：恢复初始状态。

动作参数可以引用 Expression AST。

不允许通过动作执行任意代码。

## 7.5 转换执行

一次状态转换必须具有明确的事务语义：

1. 接收事件。
2. 查找匹配的转换。
3. 检查条件。
4. 计算动作。
5. 生成候选状态。
6. 校验候选状态。
7. 原子提交。
8. 记录事件历史。
9. 通知订阅者。

如果中途失败：

- 不提交部分状态。
- 返回明确错误。
- 保留必要的诊断信息。

## 7.6 时间语义

交通信号灯需要时间触发。

建议提供受控的定时机制。

第一版可以支持：

- after：经过指定时间触发事件。
- interval：周期性触发事件（如确有必要）。

但必须明确：

- 暂停时如何处理计时。
- 恢复时如何继续计时。
- Reset 时如何重置。
- 页面隐藏时如何处理。
- 定时器销毁机制。
- 多个定时器冲突时的处理。
- 定时器回调不能直接修改对象状态，必须通过事件进入 Runtime。

优先复用现有 Simulation Clock 或相关时间基础设施。

不要在每个对象的组件中各自创建独立的定时器。

如果当前时间基础设施不适合，可以进行最小扩展。

---

# 八、Phase 2.5.4：建立声明式 SVG Scene Graph

这是本阶段最重要的视觉能力。

之前讨论过，SVG 非常适合 LLM 生成，因为它本质上是一种结构化文本描述。

但是 Forma 不应该简单地把 LLM 生成的 SVG 字符串直接塞进页面。

应该将 SVG 作为对象定义的一部分，建立受约束的 Scene Graph。

## 8.1 核心目标

让 LLM 能够根据对象定义生成视觉表达。

例如交通信号灯：

- 一个灯箱。
- 三个圆形灯。
- 当前亮起的灯具有不同颜色和亮度。
- 显示当前状态。
- 显示倒计时。
- 显示状态转换关系。

灯光变化必须由真实 State 驱动。

不是生成三个静态 SVG 图形。

## 8.2 SVG 元素白名单

第一版建议支持：

- svg
- g
- rect
- circle
- ellipse
- line
- polyline
- polygon
- path
- text
- tspan

具体元素可以根据实现情况调整。

禁止：

- script
- foreignObject
- iframe
- image 外部资源引用
- 任意 HTML。
- 任意事件处理器字符串。
- 任意 CSS 执行入口。
- 外部 URL。
- 未经许可的 SVG 属性。

不建议直接使用 v-html 渲染 LLM 返回的 SVG。

应将 Scene Graph 转换成经过校验的结构化节点，再由 Vue SVG 组件渲染。

## 8.3 Scene Graph 数据结构

概念示例：

```json
{
  "type": "svg",
  "viewBox": "0 0 200 400",
  "children": [
    {
      "type": "rect",
      "attrs": {
        "x": 40,
        "y": 20,
        "width": 120,
        "height": 340,
        "rx": 16
      },
      "style": {
        "fill": "#252525"
      }
    },
    {
      "type": "circle",
      "attrs": {
        "cx": 100,
        "cy": 90,
        "r": 30
      },
      "bindings": {
        "fill": {
          "op": "conditional",
          "condition": {
            "op": "equal",
            "left": {
              "op": "variable",
              "name": "currentState"
            },
            "right": {
              "op": "constant",
              "value": "red"
            }
          },
          "then": {
            "op": "constant",
            "value": "#ff3030"
          },
          "else": {
            "op": "constant",
            "value": "#444444"
          }
        }
      }
    }
  ]
}
```

仅为说明思路。

实际实现应优先考虑可读性和简洁性。

## 8.4 数据绑定

SVG 属性应能够绑定：

- State。
- Parameters。
- Computed Properties。

例如：

- 圆形填充颜色绑定当前状态。
- 文字绑定剩余时间。
- 进度条长度绑定完成比例。
- 位置绑定数值。
- 元素是否显示绑定布尔条件。

所有绑定使用 Expression AST。

不要在 SVG 中执行 JavaScript。

## 8.5 交互绑定

需要允许部分 SVG 元素响应用户交互。

例如：

- 点击红灯：手动切换。
- 点击按钮：暂停。
- 拖动控制点：改变参数（如果定义允许）。
- 点击图形元素：触发已声明事件。

交互绑定只能引用 Definition 中已声明的 Event 或 Behavior。

不允许在 SVG 节点中嵌入任意脚本。

## 8.6 视觉质量

生成式 SVG 的目标不是让 LLM 随便画出几个图形。

应当建立一定的视觉质量约束：

- 合理的 viewBox。
- 合理的坐标布局。
- 元素不应无故溢出。
- 文字不能大量重叠。
- 图形比例合理。
- 支持响应式缩放。
- 颜色和对比度合理。
- 支持基本主题适配。

不要求本阶段实现复杂的自动布局算法。

但应避免生成明显不可用的视觉结构。

---

# 九、Phase 2.5.5：通用 Declarative Runtime

当表达式引擎、状态机引擎和 SVG Scene Graph 具备基础能力后，建立一个统一的声明式对象运行时。

建议职责：

```text
DeclarativeObjectRuntime
    |
    +-- Definition Validator
    |
    +-- State Store
    |
    +-- Expression Engine
    |
    +-- State Machine Engine
    |
    +-- Event Dispatcher
    |
    +-- Timer Scheduler
    |
    +-- Computed Property Engine
    |
    +-- Persistence Adapter
```

以上是逻辑模块，不要求机械拆分为大量文件。

## 9.1 Runtime API

提供统一的操作接口，例如：

```typescript
interface DeclarativeObjectRuntime {
  initialize(
    definition: DeclarativeObjectDefinition
  ): ObjectInstance;

  dispatch(
    event: ObjectEvent
  ): DispatchResult;

  getState(): ObjectState;

  getComputed(): Record<string, unknown>;

  pause(): void;

  resume(): void;

  reset(): void;

  dispose(): void;
}
```

实际类型应结合项目现有 ObjectAdapter 体系设计。

## 9.2 与现有 Object Runtime 的关系

不要另外创建一套完全独立于现有 Runtime 的对象管理体系。

应考虑通过 Adapter 接入现有对象生命周期。

但也不要为了形式统一而强行让所有声明式行为适配现有领域模型。

必要时可以为 DeclarativeObject 建立独立 Adapter。

## 9.3 对象实例隔离

同一个 Definition 可以创建多个对象实例。

例如：

- 交通信号灯 A：绿灯 20 秒。
- 交通信号灯 B：绿灯 30 秒。

必须保证：

- State 独立。
- Timer 独立。
- Event History 独立。
- 参数独立。
- 销毁一个实例不会影响另一个实例。

## 9.4 生命周期

至少支持：

- create
- initialize
- run
- pause
- resume
- reset
- serialize
- restore
- dispose

销毁实例时，必须清理定时器、事件订阅和其他资源。

---

# 十、Phase 2.5.6：LLM 生成新的声明式对象

这是整个阶段真正面向用户的核心功能。

## 10.1 扩展 Generation Response

Phase 2 现有的 GenerationResponse 不能被破坏。

需要扩展生成结果，使其能够区分：

1. 基于已有 Object Type 的 ObjectBlueprint。
2. 全新 DeclarativeObjectDefinition。
3. 部分支持的需求。
4. 不支持的需求。
5. 需要进一步澄清的需求。

概念上：

```typescript
type GenerationResult =
  | {
      status: "success";
      target: "existing";
      blueprint: ObjectBlueprint;
    }
  | {
      status: "success";
      target: "declarative";
      definition: DeclarativeObjectDefinition;
    }
  | {
      status: "partial";
      // ...
    }
  | {
      status: "unsupported";
      // ...
    }
  | {
      status: "clarification";
      // ...
    };
```

具体协议应兼容 Phase 2 的实现。

不要为了增加新能力而破坏现有生成链路。

## 10.2 Prompt Builder

扩展 Prompt Builder。

让 LLM 能够根据需求判断：

- 应该使用已有对象类型。
- 应该创建新的声明式对象。
- 当前能力不足，应返回 unsupported。
- 需求存在歧义，应请求澄清。

Prompt 中需要提供：

- 当前已有对象类型清单。
- Declarative Runtime 支持的表达式。
- 支持的状态机能力。
- 支持的事件和动作。
- 支持的时间语义。
- 支持的 SVG 元素。
- 支持的数据绑定。
- 所有资源限制。

能力清单必须从实际 Runtime 和 Schema 生成。

不要在 Prompt 中硬编码一套与实际执行能力脱节的规则。

## 10.3 生成过程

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
Generation Response
     |
     v
Response Validator
     |
     +-----------------------+
     |                       |
     v                       v
Existing Blueprint    Declarative Definition
     |                       |
     v                       v
Existing Factory       Definition Validator
     |                       |
     v                       v
Existing Runtime       Declarative Runtime
     |                       |
     +-----------+-----------+
                 |
                 v
            Object Preview
                 |
                 v
           User Confirmation
                 |
                 v
           Object Creation
```

## 10.4 自动修复

继续沿用 Phase 2 的有限修复机制。

对于 Definition 校验失败：

1. 收集结构化错误。
2. 反馈给 LLM。
3. 请求重新生成。
4. 最多允许有限次数修复。
5. 再次执行完整校验。

禁止无限循环。

Provider 网络错误不应通过反复生成解决。

修复失败时，不创建对象，不影响已有对象。

## 10.5 Definition Preview

预览界面需要增加声明式对象的专属信息：

- 对象名称。
- 对象描述。
- 参数定义。
- State 定义。
- 初始状态。
- 事件。
- 转换规则。
- 计算属性。
- SVG 视觉结构。
- 用户交互。
- 运行时限制。
- 校验结果。

建议提供两个视图：

**普通视图：**

面向普通用户，展示对象效果、参数、交互方式和必要说明。

**结构视图：**

面向开发者，展示 Definition、State Machine、Computed、Scene Graph 等结构。

不要把完整 JSON 默认展示给普通用户。

## 10.6 用户确认

必须保留 Phase 2 的用户确认机制。

确认后才正式创建对象。

生成失败或用户取消时，不影响已有对象。

---

# 十一、Phase 2.5.7：第一个真正的生成式对象——交通信号灯

这是本阶段的第一个核心实验。

要求：

**不能为交通信号灯编写专门的领域模型、专门的 Runtime 或专门的 Vue Renderer。**

必须通过 DeclarativeObjectDefinition 创建。

## 11.1 用户需求

测试提示词：

```text
创建一个交通信号灯模拟器。

包含红灯、绿灯、黄灯三种状态。

绿灯持续 20 秒，黄灯持续 3 秒，红灯持续 25 秒。

按照红灯、绿灯、黄灯、红灯的顺序循环。

要求：
1. 显示当前亮起的灯。
2. 显示当前状态名称。
3. 显示倒计时。
4. 支持自动循环。
5. 支持暂停和继续。
6. 支持手动切换到下一个状态。
7. 支持重置。
8. 使用 SVG 绘制真实的交通信号灯外观。
9. 灯光颜色必须随真实状态变化。
10. 倒计时必须由实际时间状态计算。
```

## 11.2 验收

- LLM 生成新的 DeclarativeObjectDefinition。
- 不存在手写 TrafficLightModel。
- 不存在手写 TrafficLightAdapter。
- 不存在手写 TrafficLight.vue。
- 三种灯光由 SVG Scene Graph 呈现。
- 灯光变化由 State 驱动。
- 倒计时由 Runtime 计算。
- 自动循环正确。
- 暂停、继续正确。
- 手动切换正确。
- Reset 正确。
- 定时器销毁正确。
- 刷新后恢复安全。
- 同一个 Definition 可以创建多个独立实例。

这是本阶段的 P0 验收目标。

---

# 十二、Phase 2.5.8：第二个生成式对象——行人过街信号灯

交通信号灯完成后，使用相同的通用 Runtime 生成第二种对象。

用户需求：

```text
创建一个行人过街信号灯。

包含：
- 红色禁止通行状态。
- 绿色允许通行状态。
- 绿色状态下显示行走动画。
- 显示剩余通行时间。
- 剩余时间较少时，绿色信号灯闪烁。
- 支持自动切换、暂停、继续和手动操作。
- 使用 SVG 绘制。
```

要求：

- 不编写专门的领域模型。
- 不编写专门的 Renderer。
- 使用声明式 State Machine。
- 使用 Expression AST。
- 使用 SVG Scene Graph。
- 闪烁行为由 Runtime 时间或状态驱动。
- 动画不能仅仅是与对象状态无关的 CSS 装饰。

该实验用于验证：

同一套通用引擎能否支持不同的状态结构、时间规则和视觉表达。

如果第一种对象可以运行，第二种对象也可以通过同一套引擎运行，才说明我们真正建立了可复用能力，而不是为一个例子写了特殊逻辑。

---

# 十三、Phase 2.5.9：探索数学与动态可视化对象

本阶段还需要对表达式引擎和 SVG 数据绑定进行一次独立验证。

建议实现一个简单的数学对象。

例如：

用户输入：

```text
创建一个二次函数 y = ax² + bx + c 的交互式可视化对象。

初始参数：
a = 1
b = 0
c = 0

要求：
1. 使用 SVG 绘制坐标系。
2. 绘制函数曲线。
3. 提供 a、b、c 三个可调参数。
4. 参数改变时，曲线实时更新。
5. 显示函数表达式。
6. 显示顶点坐标。
7. 显示与 x 轴的交点（如果存在）。
```

但需要明确：

本实验不要求实现完整数学绘图系统。

第一版可以使用受约束的数值采样：

1. 通过 Expression AST 计算 y。
2. 在指定 x 范围内采样。
3. 将结果转换成 SVG path 或 polyline。
4. 参数变化后重新计算。
5. 更新 SVG。

对于二次函数的顶点和根，可以使用确定性的数学计算。

要求：

- 不使用 LLM 生成运行时数值。
- 不使用 eval。
- 参数变化后曲线正确更新。
- 非法参数有明确处理。
- 图像在合理范围内缩放。
- SVG 不允许无界增长。

如果本阶段时间或工作量有限，数学对象可以作为 P1 实验，在交通信号灯和行人信号灯完成后实施。

---

# 十四、Phase 2.5.10：对象保存与恢复

声明式对象的持久化比现有对象稍有不同。

除了 ObjectDescriptor，还需要保存：

- DeclarativeObjectDefinition。
- 对象实例 ID。
- 当前参数。
- 当前 State。
- 必要的运行状态。
- 用户自定义名称。
- 创建时间。
- 修改时间。

要求：

1. Definition 与 Instance 分离保存。
2. 同一个 Definition 可以被多个实例引用。
3. 删除实例不应误删其他实例依赖的 Definition。
4. 恢复时重新校验 Definition。
5. 恢复时重新校验 State。
6. 不恢复已经过期的定时器句柄。
7. 恢复后默认处于安全暂停状态，除非有明确的恢复策略。
8. 定时器重新建立时遵循正确的剩余时间。
9. 对旧版本 Definition 有明确处理。
10. 支持 JSON 导出与导入。

继续使用现有 Persistence 机制进行增量扩展。

如果 localStorage 已经出现实际容量问题，可以评估 IndexedDB。

不要仅仅为了架构完整而提前引入复杂数据库。

---

# 十五、Phase 2.5.11：通用 Inspector

现有 Inspector 主要围绕预先定义的对象类型设计。

现在需要让它能够观察声明式对象。

至少展示：

### Properties

- 用户参数。
- 可修改参数。
- 单位。
- 数值范围。

### State

- 当前状态。
- 运行状态。
- 状态变量。

### Computed

- 派生属性。
- 表达式计算结果。

### Events

- 可触发事件。
- 事件历史。
- 最近一次状态转换。

### Behaviors

- 支持的操作。
- 是否允许执行。
- 当前执行条件。

### Presentation

- 当前视觉配置。
- 可调整的展示参数。

不同对象可以有不同的字段，但 Inspector 的基本交互和信息结构应保持统一。

不要为交通信号灯再开发一个专用属性面板。

---

# 十六、Phase 2.5.12：LLM 生成质量与安全测试

本阶段必须建立独立的测试集。

## 16.1 正常生成测试

至少包含：

1. 交通信号灯。
2. 行人过街信号灯。
3. 简单计数器。
4. 倒计时器。
5. 简单二次函数可视化。

其中前两个是 P0，后面几个可以根据实现进度安排。

## 16.2 非法 Definition 测试

包括：

- 未定义的 State。
- 未定义的 Event。
- 不存在的变量。
- 不合法的表达式。
- 循环依赖。
- 非法状态转换。
- 不支持的动作。
- 非法 SVG 元素。
- 非法 SVG 属性。
- 外部 URL。
- script 标签。
- foreignObject。
- 过深的 SVG 嵌套。
- 超出资源限制的 Definition。

## 16.3 安全测试

重点测试：

- 用户要求忽略系统约束。
- 用户要求执行 JavaScript。
- 用户要求访问浏览器存储。
- 用户要求发起网络请求。
- 用户要求引用任意外部资源。
- 用户要求无限循环。
- 用户要求大量创建 SVG 节点。
- 用户要求执行未经声明的行为。

所有此类需求都不能突破 Runtime 的能力边界。

## 16.4 Runtime 测试

至少覆盖：

- 初始化。
- 状态转换。
- 条件判断。
- 动作执行。
- 时间触发。
- 暂停和恢复。
- Reset。
- 定时器清理。
- 多实例隔离。
- 序列化和恢复。
- 事件失败回滚。

## 16.5 测试方式

继续使用 MockLLMProvider 完成确定性自动化测试。

同时使用 DeepSeek 进行真实生成测试。

必须区分：

- Mock 测试结果。
- 真实模型生成结果。
- Runtime 确定性执行结果。

不能用 Mock 成功率代替真实模型生成质量。

---

# 十七、UI 与产品体验要求

Forma 不能变成一个单纯展示 JSON 的开发者工具。

最终用户需要感受到：

**我描述一个想法，它就真的变成了一个可以操作的东西。**

因此需要对创建流程进行扩展。

## 17.1 创建对象

原有创建入口保留。

LLM 可以选择：

- 使用已有对象类型。
- 创建新的声明式对象。

普通用户不需要理解这两种技术路径的区别。

## 17.2 生成预览

普通视图展示：

- 对象效果。
- 对象名称。
- 对象说明。
- 参数。
- 初始状态。
- 主要交互方式。

开发者视图可以展开：

- Definition。
- State Machine。
- Computed。
- Events。
- SVG Scene Graph。
- 校验结果。

## 17.3 对象工作台

生成的对象进入现有「我的对象」。

应能：

- 查看对象。
- 切换对象。
- 重命名。
- 删除。
- 保存。
- 恢复。
- 导出。
- 重新创建实例。

不要让声明式对象和已有对象成为两个割裂的产品。

## 17.4 视觉设计

要求：

- 现代、简洁、有设计感。
- SVG 视觉表达是对象的核心组成。
- 保留可视化区域的足够空间。
- Inspector 信息清晰。
- 调试信息默认折叠。
- 交互有明确反馈。
- 支持桌面端和移动端。
- 不进行与本阶段无关的大规模 UI 重写。

---

# 十八、明确的范围边界

本阶段虽然目标是生成式对象，但不等于要开发一个通用编程语言。

以下内容不属于本阶段：

1. 任意 JavaScript 执行。
2. 任意 HTML 生成与执行。
3. 任意 Python 代码执行。
4. 通用插件市场。
5. 任意微分方程自动求解。
6. 完整物理仿真引擎。
7. 完整数学 CAS。
8. 完整 SVG 编辑器。
9. Three.js 和复杂三维渲染。
10. 跨对象复杂依赖图。
11. 多用户协作。
12. 云端对象同步。
13. 多模型 Agent 协作。
14. 任意文件系统访问。
15. 通用脚本沙箱。

尤其注意：

**不要把 DeclarativeObjectDefinition 设计成一个无限膨胀的万能 DSL。**

只增加经过实际实验验证的表达能力。

如果未来需要支持更复杂的领域模型，可以逐步引入不同类型的受限解释器，而不是把所有逻辑塞进一个巨大表达式引擎。

---

# 十九、实施顺序

本阶段采用分层推进，优先完成一个真正可用的端到端对象。

## P0：通用声明式对象基础

1. 检查现有代码和 Phase 2 架构。
2. 修复 Spring Reset 使用硬编码默认值的问题。
3. 修复对象展示配置持久化问题。
4. 明确 DeclarativeObjectDefinition 与现有三种对象协议的关系。
5. 设计 Definition Schema。
6. 实现 Definition Validator。
7. 实现受限 Expression AST。
8. 实现 Computed Properties。
9. 实现声明式状态机。
10. 实现统一事件机制。
11. 实现受控定时机制。
12. 实现 SVG Scene Graph Schema。
13. 实现 SVG Scene Renderer。
14. 实现 State 与 SVG 属性绑定。
15. 实现交互事件绑定。

## P0：第一个完整生成实验

16. 扩展 LLM Generation Response。
17. 扩展 Prompt Builder。
18. 实现 Declarative Definition 生成。
19. 实现 Definition 校验与有限修复。
20. 实现预览和用户确认。
21. 创建交通信号灯。
22. 验证自动运行。
23. 验证暂停、恢复、Reset。
24. 验证 SVG 动态呈现。
25. 验证保存和恢复。
26. 验证多实例隔离。

**只有交通信号灯完整通过上述测试，才认为本阶段核心目标达成。**

## P1：通用能力验证

27. 实现行人过街信号灯。
28. 实现通用 Inspector 扩展。
29. 实现数学函数可视化实验。
30. 完善对象 Definition 与 Instance 管理。
31. 完善导入导出。

## P2：质量与体验

32. 建立 Golden Cases。
33. 增加真实 DeepSeek 生成评估。
34. 完善 AI Diagnostics。
35. 完善 UI。
36. 执行完整回归测试。
37. 编写阶段总结。

---

# 二十、最终验收标准

## A. DeclarativeObjectDefinition

- [ ] 新对象定义具有明确 Schema。
- [ ] Definition 与 Blueprint、Descriptor 职责明确。
- [ ] 支持独立的 Definition Validator。
- [ ] 所有引用关系经过校验。
- [ ] 所有资源限制得到执行。
- [ ] 不包含任意可执行代码。

## B. Expression Engine

- [ ] 支持基础数值运算。
- [ ] 支持比较和逻辑运算。
- [ ] 支持条件表达式。
- [ ] 支持必要的数学函数。
- [ ] 支持变量引用。
- [ ] 支持 Computed Properties。
- [ ] 检测非法表达式和循环依赖。
- [ ] 不使用 eval 或 Function。

## C. State Machine Engine

- [ ] 支持状态定义。
- [ ] 支持事件定义。
- [ ] 支持状态转换。
- [ ] 支持条件判断。
- [ ] 支持声明式动作。
- [ ] 支持事务性状态提交。
- [ ] 支持受控定时。
- [ ] 支持暂停、继续和重置。
- [ ] 支持事件历史。

## D. SVG Renderer

- [ ] 支持白名单 SVG 元素。
- [ ] 支持 Scene Graph。
- [ ] 支持 State 数据绑定。
- [ ] 支持 Computed 数据绑定。
- [ ] 支持事件绑定。
- [ ] 支持基本响应式布局。
- [ ] 不直接执行 LLM 返回的 SVG 字符串。
- [ ] 不允许脚本和外部资源注入。

## E. LLM Generation

- [ ] LLM 能够生成新的 DeclarativeObjectDefinition。
- [ ] 能够识别已有对象和新声明式对象。
- [ ] 能够生成状态机定义。
- [ ] 能够生成 SVG Scene Graph。
- [ ] 能够生成属性绑定和事件绑定。
- [ ] 不合法定义能够得到结构化错误。
- [ ] 支持有限次数自动修复。
- [ ] 不支持的能力得到明确反馈。

## F. 第一个生成式对象

- [ ] 交通信号灯通过自然语言创建。
- [ ] 不存在专门手写的交通信号灯领域模型。
- [ ] 不存在专门手写的交通信号灯 Renderer。
- [ ] 红、绿、黄状态正确。
- [ ] 定时转换正确。
- [ ] 倒计时正确。
- [ ] 暂停、恢复和手动操作正确。
- [ ] SVG 随状态变化。
- [ ] 保存和恢复正确。
- [ ] 多实例相互独立。

## G. 回归与工程质量

- [ ] 原有 Triangle 正常。
- [ ] 原有 Spring 正常。
- [ ] 原有 TCP 正常。
- [ ] 原有 Phase 2 对象生成能力正常。
- [ ] Mock Provider 正常。
- [ ] DeepSeek Provider 正常。
- [ ] Typecheck 通过。
- [ ] Unit Tests 通过。
- [ ] Lint 通过。
- [ ] Build 通过。
- [ ] E2E 通过。
- [ ] GitHub Pages 静态模式仍然可用。

---

# 二十一、最终交付物

完成后，提供：

1. Phase 2.5 完成情况总结。
2. DeclarativeObjectDefinition 的完整结构说明。
3. Definition 与 Blueprint、Descriptor 的关系。
4. Expression AST 设计与实现说明。
5. State Machine Engine 设计与实现说明。
6. SVG Scene Graph 设计与实现说明。
7. Declarative Runtime 架构。
8. LLM Prompt 和 Generation Pipeline 说明。
9. 交通信号灯完整实验结果。
10. 行人信号灯实验结果（如果完成）。
11. 数学对象实验结果（如果完成）。
12. 安全校验与测试结果。
13. 文件修改清单。
14. 当前限制和技术债务。
15. 下一阶段建议。

在仓库中新增：

`docs/phase2.5-notes.md`

更新 README，说明：

- Declarative Object 的概念。
- 如何创建新的声明式对象。
- 支持的表达式。
- 支持的状态机能力。
- 支持的 SVG 元素。
- 安全边界。
- 如何运行测试。

严格区分：

- 已实现并测试。
- 已实现但未充分验证。
- 尚未实现。
- 因环境限制无法验证。

不要把规划中的能力写成已完成。

---

# 二十二、执行要求

现在开始执行 Phase 2.5。

首先检查仓库状态、现有代码和阶段文档。

然后：

1. 给出简短的架构分析和实施计划。
2. 明确新旧对象体系如何共存。
3. 优先实现最小可行 Declarative Runtime。
4. 先通过手工编写的 Definition 验证 Runtime。
5. 再通过 MockLLMProvider 验证生成管线。
6. 最后接入真实 DeepSeek API 验证生成质量。
7. 优先完成交通信号灯完整闭环。
8. 再实现其他实验。
9. 每完成一个模块就进行对应测试。
10. 最后进行完整回归测试。

不要只输出设计方案，要直接修改代码。

不要推倒 Phase 2 已有架构。

不要重写已有三个领域模型。

不要为了追求通用性而过度抽象。

不要把交通信号灯写成特殊案例。

不要为了完成验收而在后台偷偷硬编码对象逻辑。

不要生成并执行任意 JavaScript。

不要提交 Git Commit，也不要创建 PR，除非我另行要求。

**本阶段的最终目标：让 Forma 第一次能够创造一种此前没有被手工编写过领域模型的交互式数字对象。**

当用户输入一句自然语言，Forma 能够生成对象的内部规则、状态、行为和 SVG 视觉表达，再由通用 Runtime 解释执行。

这才是 Forma 从「AI 辅助创建已有对象」迈向「AI 创造新型数字对象」的关键一步。

现在开始。
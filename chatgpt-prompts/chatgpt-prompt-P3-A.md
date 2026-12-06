# Forma — Phase 3 Composition Hardening & Generalization

**阶段名称：Composition Hardening & Generalization**

**项目：** Forma — Generative Interactive Objects

**仓库：** https://github.com/manxisuo/forma

**在线版本：** https://manxisuo.github.io/forma/

**当前开发环境：** 本地 Cursor 工作区。

---

# 一、项目背景与当前进度

Forma 是一个探索生成式交互对象（Generative Interactive Objects）的项目。

核心理念：

用户通过自然语言描述需求，LLM 负责理解和设计对象，Forma 负责对象的校验、创建、执行、呈现、修改和管理。

Forma 的目标不是生成普通网页，而是让用户能够创造具有内部状态、行为规则、事件、计算关系和交互能力的数字对象，并进一步将多个对象组合成复杂的数字系统。

目前已经完成：

## 1. Phase 0～1.5：对象基础架构

包括：

- 统一对象协议。
- ObjectDescriptor。
- ObjectPatch。
- ObjectAdapter。
- Object Factory。
- Descriptor Validator。
- 对象持久化和恢复。
- 领域校验与原子性保证。

## 2. Phase 2：LLM Object Generation

包括：

- ObjectBlueprint。
- Object Type Registry。
- LLM Provider 抽象。
- Mock Provider。
- OpenAI-compatible Provider。
- DeepSeek API 接入。
- Prompt Builder。
- Blueprint Validator。
- 对象生成预览与确认。

## 3. Phase 2.5：Declarative Runtime

包括：

- DeclarativeObjectDefinition。
- Definition Validator。
- Expression AST Interpreter。
- State Machine Engine。
- Event Dispatcher。
- Timer Scheduler。
- Computed Properties。
- SVG Scene Graph。
- DeclarativeObjectAdapter。
- 通用声明式对象运行时。

已经使用真实 DeepSeek API 成功生成并运行：

- 双色交通信号灯。
- 无黄灯交通信号灯（带倒计时）。

## 4. Phase 3：Object Evolution

已经实现：

- ObjectEvolutionPatch。
- Patch Validator。
- 结构化 Diff。
- 候选对象隔离预览。
- 用户确认和原子应用。
- Revision。
- History。
- Undo / Redo。
- LLM Evolution Prompt 和 Mock 服务。
- 内置对象参数演化。

Evolution 的核心闭环已经完成。

## 5. Composition MVP：已经实现

当前已经有一个最小的双对象组合实验。

相关代码：

`src/core/composition/`

主要能力：

- CompositeObjectDefinition。
- 对象端口。
- Control Connection。
- Connection Validator。
- CompositeRuntime。
- 共享时钟。
- 独立子对象实例。
- 传播日志。
- 声明式 Runtime 新增外部控制接口 `forceState`。

当前示例：

`src/fixtures/composition/vehicle-pedestrian.ts`

业务语义：

- 车辆信号灯为 green / yellow 时，行人信号灯被强制切换到 stop 并暂停。
- 车辆信号灯为 red 时，行人信号灯解除外部控制，恢复自主运行。

UI 已经支持：

- 加载示例：车灯+行人灯。
- 两个对象并排展示。
- 查看子对象属性。
- 操作子对象。
- 查看连接传播记录。
- 运行和重置组合系统。

目前没有实现：

- Data Binding。
- Event Binding。
- 十字路口。
- 通用组合画布。
- LLM Composition Generation。
- 跨对象 Evolution。
- 组合级 Revision。

以上是当前项目的实际基础。

---

# 二、本阶段目标

本阶段名称：

**Composition Hardening & Generalization**

目标不是继续增加几个组合示例，而是把当前双对象实验提升为通用的对象组合基础设施。

分成两个部分。

## Part A：Composition Hardening

对当前已经实现的 Composition MVP 进行专项审查和加固。

重点：

1. 连接传播的正确性。
2. 传播幂等性。
3. 对象运行状态一致性。
4. 对象生命周期管理。
5. 共享时钟的语义。
6. 暂停、恢复、重置。
7. 外部控制的获取和释放。
8. 错误隔离。
9. 资源清理。
10. 持久化与恢复。

## Part B：Composition Generalization

将目前专用的 Control Binding 扩展为通用的对象连接机制。

支持三种连接类型：

1. Data Binding。
2. Event Binding。
3. Control Binding。

建立：

- 通用 Object Port。
- 通用 Object Connection。
- Connection Validator。
- Connection Runtime。
- Data Router。
- Event Router。
- Control Router。
- 组合级运行状态观察。

完成后，Forma 应该能够通过统一的连接机制，让不同类型的对象协同运行。

---

# 三、实施前：架构审查

开始修改代码之前，先全面阅读当前实现。

重点目录：

```text
src/core/composition/
src/core/declarative/
src/core/object/
src/core/evolution/
src/core/persistence/
src/app/
src/fixtures/composition/
```

同时阅读：

```text
docs/phase3-notes.md
docs/phase2.5-notes.md
docs/phase1.5-notes.md
```

重点分析：

1. CompositeObjectDefinition 的真实结构。
2. ObjectPort 的定义。
3. ObjectConnection 的定义。
4. CompositeRuntime 的运行机制。
5. 当前 Control Binding 的传播路径。
6. `forceState` 的实际语义。
7. 共享时钟的实现。
8. 子对象 Runtime 的生命周期。
9. 传播日志的生成位置。
10. 当前组合 UI 与 Runtime 的交互方式。

不要仅根据文档推断实现，必须阅读源代码。

## 3.1 特别检查：重复传播日志

目前浏览器中的 Composition 示例出现过大量类似记录：

```text
t=0.0s · vehicle.phase
→ set-running true already paused
```

相同类型的记录重复出现。

需要重点调查：

- 初始化时是否重复执行传播。
- 订阅是否重复注册。
- 状态未变化时是否仍然触发传播。
- 已经处于目标状态时是否重复执行控制操作。
- Reactivity / Vue Watch 是否造成重复回调。
- Reset 是否遗留旧订阅。
- Runtime 重建后是否重复注册连接。

这不一定代表功能错误，但必须找出真实原因。

不要简单地通过隐藏日志解决问题。

应该从连接传播和运行时状态管理层解决。

## 3.2 先给出审查报告

报告包括：

- 当前架构。
- 已有能力。
- 存在的问题。
- 潜在竞态条件。
- 生命周期风险。
- 数据一致性风险。
- 需要修改的模块。
- 建议的最小改造方案。

然后开始实施。

不要只输出报告就停止。

---

# 四、Part A：Composition Hardening

## 4.1 连接传播幂等性

这是第一项任务。

连接传播必须具备明确的幂等性语义。

例如：

车辆信号灯已经是 green。

行人信号灯已经处于 stop。

再次传播：

```text
vehicle.phase = green
```

不应该再次执行没有必要的状态修改。

建议区分：

- 输入状态发生变化。
- 连接条件发生变化。
- 目标对象状态实际发生变化。
- 传播操作被忽略。

传播日志应能区分：

- applied：实际应用。
- unchanged：目标状态已经满足。
- ignored：传播被忽略。
- failed：传播失败。

不要求完全采用这些名称，但必须有明确的语义。

### 验收

1. 相同输入重复传播，不应产生重复副作用。
2. 不应产生无限传播。
3. 不应因为状态未变化而不断生成日志。
4. 不应因为幂等性优化而遗漏真正需要的状态变化。
5. 连接重新激活后应能够正确传播当前状态。

## 4.2 连接订阅生命周期

每个 Connection 必须有明确的生命周期。

包括：

- 创建。
- 激活。
- 停用。
- 删除。
- 重建。
- 错误状态。

建立统一的订阅管理机制。

要求：

- 一个连接不能意外注册多个相同订阅。
- 连接删除后必须解除订阅。
- 组合关闭后必须释放订阅。
- Runtime 重建后不能保留旧订阅。
- 多次调用 dispose 必须安全。
- dispose 后不能再产生传播。

如果当前使用 Vue Watch、Event Dispatcher 或其他订阅机制，统一在连接层管理其清理函数。

避免把清理逻辑散落在 UI 组件中。

## 4.3 外部控制权管理

当前 `forceState` 是 Composition 中的重要接口。

需要明确外部控制的语义。

例如：

行人信号灯有自己的自主状态机：

```text
walk → stop → walk
```

车辆信号灯通过 Control Binding 控制行人信号灯。

当车辆绿灯时：

行人灯进入 stop，并禁止自主运行。

当车辆红灯时：

解除外部控制，行人灯恢复自主运行。

这里需要区分：

- 自主运行状态。
- 外部控制状态。
- 当前实际状态。

建议建立明确的控制权状态，而不是让 `forceState` 直接成为一个难以追踪的隐式修改。

至少明确：

```typescript
type ControlMode =
  | "autonomous"
  | "externally-controlled";
```

实际接口可以不同。

### 必须处理的情况

1. 获取控制权。
2. 更新外部控制目标。
3. 释放控制权。
4. 重复获取控制权。
5. 重复释放控制权。
6. 连接删除。
7. 组合暂停。
8. 组合重置。
9. 子对象被单独暂停。
10. 多个连接试图控制同一个目标。

特别是最后一种情况：

如果多个 Control Binding 同时控制同一个对象或属性，必须有明确的冲突策略。

第一版可以直接拒绝多个不兼容的控制者。

不要采用隐式的最后写入者获胜。

## 4.4 组合级运行生命周期

明确 CompositeRuntime 的生命周期。

建议至少支持：

```text
created
  |
  v
ready
  |
  v
running
  |
  v
paused
  |
  v
disposed
```

实际状态名称可以结合当前实现。

必须明确：

- 创建时是否自动运行。
- 初始化是否触发连接传播。
- 启动时如何同步子对象。
- 暂停时如何处理正在传播的事件。
- 恢复时是否重新同步连接。
- 重置时如何恢复子对象。
- 销毁时如何释放资源。

### 组合暂停

暂停组合时：

- 共享时钟停止。
- 子对象时间不再推进。
- 不产生新的定时器触发。
- 不丢失已经建立的连接。
- 不清除对象状态。

### 组合恢复

恢复组合时：

- 共享时钟继续。
- 子对象恢复其应该具有的运行状态。
- 外部控制仍然有效。
- 不应重复执行初始化。

### 组合重置

重置时：

- 子对象回到定义的初始状态。
- 运行时间回到初始值。
- 组合内部事件队列清空。
- 定时器重新初始化。
- 连接关系仍然有效。
- 传播日志按明确策略清理或保留。

特别注意：重置不能留下旧的订阅、定时器或事件。

## 4.5 共享时钟

当前已经实现共享时钟。

需要审查其准确语义。

明确：

- 组合时间是否是唯一时间基准。
- 子对象是否可以使用独立时间。
- 子对象暂停是否影响组合时间。
- 组合暂停是否影响所有子对象。
- 时间缩放是否支持。
- 定时器如何跟随共享时钟。
- Reset 如何重置时钟。

本阶段优先实现统一组合时钟。

不要求复杂的独立时间域。

不要为了扩展性过早设计复杂的多时钟调度系统。

## 4.6 错误隔离

一个子对象出错，不应该无条件破坏其他子对象。

例如：

- 子对象 Runtime 执行失败。
- 某条 Connection 传播失败。
- 某个目标端口失效。
- 某个事件处理器抛出错误。

需要定义：

- 子对象错误。
- 连接错误。
- 组合级错误。

并明确错误是否导致：

- 忽略当前传播。
- 暂停相关连接。
- 暂停整个组合。
- 要求用户重置。

第一版可以采用保守策略：

单个连接失败时记录错误并阻止该次传播，其他独立连接继续运行。

但如果出现无法保证系统安全的错误，可以暂停整个组合。

必须有明确的错误诊断信息。

---

# 五、Part B：Composition Generalization

完成 Hardening 后，开始通用化。

核心原则：

**对象之间只能通过公开的 Port 进行连接，不能直接访问其他对象的内部状态和实现。**

## 5.1 通用 Object Port

检查现有 ObjectPort。

在保留兼容性的前提下，将其扩展为统一端口模型。

建议概念结构：

```typescript
interface ObjectPort {
  id: string;

  name: string;

  direction: "input" | "output";

  kind: "data" | "event" | "control";

  dataType:
    | "number"
    | "string"
    | "boolean"
    | "object"
    | "event"
    | "state";

  description?: string;
}
```

以上为设计参考，最终结构以现有实现为基础。

### 端口要求

每个对象的端口必须有明确的定义。

端口至少包含：

- 唯一 ID。
- 名称。
- 输入或输出方向。
- 端口类型。
- 数据类型。
- 说明。

必要时可以增加：

- 默认值。
- 可空性。
- 单位。
- 值域。
- 版本信息。

但不要一次性引入过多不必要字段。

## 5.2 Port Provider

不同类型的对象应能提供自己的端口定义。

需要考虑：

### Declarative Objects

由 Definition 中的公开接口或明确的 Port Definition 提供端口。

不要默认把所有内部变量和状态都暴露给外部。

应该明确区分：

- 内部变量。
- 内部状态。
- 公开输出。
- 公开输入。

### Built-in Objects

通过 Adapter 或专门的 Port Provider 暴露接口。

例如：

Spring Oscillator：

Outputs:
- position
- velocity
- acceleration

Inputs:
- externalForce
- reset

Triangle：

Outputs:
- area
- sideLengths
- angles

Inputs:
- setVertex
- showHelpers

如果某种能力尚不支持，应明确标记为不可连接。

不能让组合系统绕过已有 Adapter 直接修改内置对象内部字段。

## 5.3 Connection 模型

将当前 Control Connection 扩展为通用连接。

建议概念结构：

```typescript
interface ObjectConnection {
  id: string;

  type: "data" | "event" | "control";

  source: {
    objectId: string;
    portId: string;
  };

  target: {
    objectId: string;
    portId: string;
  };

  enabled: boolean;
}
```

可以根据现有架构增加必要的配置字段。

连接定义必须可以序列化。

不要把回调函数、Runtime 引用或 Vue 响应式对象存进 Connection Definition。

## 5.4 Connection Validator

建立统一的连接校验机制。

至少检查：

1. 源对象存在。
2. 目标对象存在。
3. 源端口存在。
4. 目标端口存在。
5. 源端口为 output。
6. 目标端口为 input。
7. 端口类型兼容。
8. 数据类型兼容。
9. 不存在不允许的重复连接。
10. 不存在不允许的控制冲突。
11. 不存在非法的数据依赖循环。

需要注意：

不能简单地拒绝所有环。

事件系统和反馈系统可能存在合理循环。

但同步数据依赖循环和无限事件递归必须受到限制。

第一版可以采用保守策略：

- Data Binding：禁止有向依赖循环。
- Event Binding：允许合理的事件链，但必须具备传播保护。
- Control Binding：必须有明确的控制权规则。

校验结果应包含结构化诊断信息。

例如：

```typescript
interface ConnectionDiagnostic {
  code: string;

  severity: "error" | "warning";

  message: string;

  connectionId?: string;
}
```

---

# 六、三种连接类型的具体实现

这是本阶段最重要的工作。

必须明确三种连接的不同语义，不能只通过一个通用回调函数实现所有功能。

## 6.1 Data Binding

数据连接。

一个对象的输出成为另一个对象的输入。

例如：

```text
Spring Oscillator
    |
    | position
    v
Position Indicator
```

或者：

```text
Temperature Sensor
    |
    | temperature
    v
Thermostat
```

### 功能要求

- 读取源对象公开输出。
- 转换必要的数据类型。
- 更新目标对象输入。
- 支持源数据变化通知。
- 支持连接启用和禁用。
- 支持连接删除。
- 支持数据传播日志。
- 支持传播错误诊断。

### 数据流方向

第一版只支持单向数据流。

禁止隐式双向绑定。

例如：

```text
A.output → B.input
```

不能自动变成：

```text
A.output ↔ B.input
```

### 数据一致性

明确传播时机：

- 源值变化时传播。
- 初始化时同步一次。
- 连接重新启用时同步一次。

避免无意义的重复传播。

### 值类型

第一版支持：

- number。
- string。
- boolean。

object 可以暂缓，除非现有架构已经自然支持。

不支持的类型必须明确返回错误。

## 6.2 Event Binding

事件连接。

一个对象发出的事件触发另一个对象的行为。

例如：

```text
TrafficLight
    |
    | stateChanged
    v
Vehicle
    |
    | stop / start
    v
Vehicle Runtime
```

### 功能要求

- 声明式对象能够发出公开事件。
- 目标对象能够声明公开事件处理入口。
- Connection 将源事件映射到目标行为。
- 支持事件参数。
- 支持连接启用和禁用。
- 支持连接删除。
- 支持事件传播日志。

### 事件语义

事件必须是一次性发生的事情，而不是持续状态。

例如：

- stateChanged。
- collisionDetected。
- arrived。
- thresholdExceeded。

不能把持续的 `currentState = green` 和一次性的 `stateChanged` 混为一谈。

### 事件传播保护

必须实现：

- Event ID。
- 事件来源。
- 传播链。
- 最大传播深度。
- 最大事件数量。
- 重入保护。

防止：

```text
A.event
  → B.event
  → C.event
  → A.event
```

形成无限事件循环。

### 安全边界

Event Binding 不能执行任意 JavaScript。

只能映射到对象公开声明的行为或事件处理入口。

对于没有公开事件处理能力的对象，返回 unsupported。

## 6.3 Control Binding

控制连接。

一个对象的状态、条件或事件影响另一个对象的控制行为。

当前已经实现的：

车灯 → 行人灯

应迁移或兼容到通用 Control Connection。

### 功能要求

- 根据源对象状态计算控制条件。
- 控制目标对象公开的状态或行为。
- 明确控制权获取和释放。
- 支持优先级或冲突检测。
- 支持控制关系暂停和恢复。
- 支持控制关系删除。
- 支持传播诊断。

### 控制规则

例如：

```text
vehicle.state == "green"
    → pedestrian.forceState("stop")

vehicle.state == "red"
    → pedestrian.releaseControl()
```

实际实现不一定采用上述表达式形式。

必须使用安全的、受约束的控制定义。

### 控制权规则

必须处理：

- 自主运行。
- 外部控制。
- 多个控制源。
- 控制释放。
- 控制源消失。
- 组合重置。

第一版可以只允许一个有效控制源控制同一个目标端口。

多个控制源的复杂仲裁留待以后。

---

# 七、统一 Connection Runtime

三种连接都实现后，需要建立统一的连接运行时。

建议逻辑架构：

```text
             Composite Runtime
                    |
                    v
              Connection Manager
                    |
          +---------+---------+
          |         |         |
          v         v         v
      Data Router Event Router Control Router
          |         |         |
          +---------+---------+
                    |
                    v
              Object Ports
                    |
          +---------+---------+
          |                   |
          v                   v
       Object A             Object B
       Runtime              Runtime
```

要求：

1. Connection Definition 只保存数据。
2. Runtime Connection 保存运行时订阅和清理资源。
3. 所有连接由 Connection Manager 统一管理。
4. 不允许 UI 组件直接承担连接传播逻辑。
5. 不允许对象之间直接互相保存 Runtime 引用。
6. Connection Runtime 必须支持 dispose。
7. Runtime 重建后能够重新建立连接。

## 7.1 传播顺序

需要明确：

- 初始化传播。
- 数据传播。
- 事件传播。
- 控制传播。

不要依赖 JavaScript 当前偶然的回调执行顺序。

建立明确的调度策略。

第一版可以使用同步队列处理传播。

对于事件链，按队列顺序处理。

对于数据连接，确保同一个源值不会重复传播。

对于控制连接，确保目标控制状态与源条件一致。

## 7.2 传播日志

统一传播日志模型。

建议：

```typescript
interface PropagationRecord {
  id: string;

  timestamp: number;

  connectionId: string;

  type: "data" | "event" | "control";

  sourceObjectId: string;

  targetObjectId: string;

  sourcePortId: string;

  targetPortId: string;

  status:
    | "applied"
    | "unchanged"
    | "ignored"
    | "failed";

  summary: string;
}
```

实际结构可以结合现有日志模型。

要求：

- 记录真实传播。
- 不重复记录没有意义的操作。
- 能定位来源连接。
- 能定位目标对象。
- 能区分成功和失败。
- 日志数量有上限。
- 支持查看最近传播记录。

不要把每一次内部计算都记录为连接传播。

---

# 八、组合级运行状态与诊断

目前已经有子对象 Inspector 和传播记录。

本阶段需要增加组合级状态概览。

至少展示：

- 组合运行状态。
- 共享时间。
- 子对象数量。
- 活跃连接数量。
- 连接错误数量。
- 最近一次传播。
- 当前异常。

点击某个连接时，可以查看：

- 连接类型。
- 源对象和端口。
- 目标对象和端口。
- 最近传播值或事件摘要。
- 连接状态。
- 错误信息。

点击子对象时，仍然使用现有对象 Inspector。

不要重新实现一套独立的子对象属性系统。

---

# 九、测试方案

本阶段必须建立完整的确定性测试。

优先使用手工构造的 Definition 和 Fixture。

不要依赖真实 LLM 来验证 Runtime。

## 9.1 Hardening 测试

覆盖：

1. 初始化传播。
2. 重复传播。
3. 状态不变时的幂等性。
4. 连接重复订阅。
5. 连接删除。
6. Runtime dispose。
7. Runtime 重建。
8. 组合暂停。
9. 组合恢复。
10. 组合重置。
11. 子对象暂停。
12. 子对象恢复。
13. 外部控制获取。
14. 外部控制释放。
15. 多个控制源冲突。
16. 子对象异常。
17. 连接异常。
18. 定时器清理。
19. 事件队列清理。

## 9.2 Data Binding 测试

至少覆盖：

- number → number。
- string → string。
- boolean → boolean。
- 不兼容类型。
- 初始化同步。
- 值变化传播。
- 相同值不重复传播。
- 连接禁用。
- 连接恢复。
- 连接删除。
- 目标对象不存在。
- 源对象不存在。
- 数据依赖循环。

## 9.3 Event Binding 测试

至少覆盖：

- 单事件传播。
- 多个事件处理目标。
- 事件参数传递。
- 事件队列顺序。
- 连接禁用。
- 连接删除。
- 事件传播失败。
- 事件循环。
- 最大传播深度。
- 最大事件数量。
- 重入保护。

## 9.4 Control Binding 测试

至少覆盖：

- 获取控制权。
- 改变控制目标。
- 释放控制权。
- 重复获取。
- 重复释放。
- 多控制源冲突。
- 连接删除后恢复自主运行。
- 组合暂停和恢复。
- 组合重置。

## 9.5 集成测试

至少准备三个 Fixture。

### Fixture A：车灯与行人灯

沿用现有示例。

验证：

- 车灯绿灯 → 行人 stop。
- 车灯黄灯 → 行人 stop。
- 车灯红灯 → 行人恢复自主运行。
- 暂停、继续、重置正常。

### Fixture B：弹簧振子与数值显示器

通过 Data Binding：

```text
Spring Oscillator.position
       |
       v
Position Display.value
```

振子运动时，显示器实时显示位置。

验证：

- 初始同步。
- 连续数值更新。
- 暂停后停止更新。
- 恢复后继续更新。
- 删除连接后不再更新。

如果目前没有合适的数值显示对象，可以建立一个最小声明式测试对象，不需要为此开发新的大型领域模型。

### Fixture C：交通信号灯与车辆

通过 Event Binding：

```text
TrafficLight.stateChanged
       |
       v
Vehicle.onSignalChanged
```

验证：

- 信号灯状态变化时发送事件。
- 车辆接收事件。
- 车辆根据事件执行对应行为。
- 事件参数正确。
- 不产生重复事件或无限循环。

三个 Fixture 必须共用同一套 Composition Runtime。

不能为每个 Fixture 编写专用的连接执行代码。

---

# 十、UI 要求

保留目前的 Composition UI。

本阶段不开发完整画布编辑器。

但需要让用户能够观察三种连接。

建议：

### 组合信息

展示：

- 组合名称。
- 组合运行状态。
- 子对象数量。
- 连接数量。
- 运行控制。

### 子对象

继续并排展示对象。

保留：

- 对象视觉区域。
- Inspector。
- 独立操作。

### 连接信息

增加连接列表。

例如：

```text
Connections

1. Control
   Vehicle.phase → Pedestrian.control
   Active

2. Data
   Oscillator.position → Display.value
   Active

3. Event
   TrafficLight.stateChanged → Vehicle.onSignalChanged
   Active
```

用户可以查看连接详情。

第一版不要求支持拖拽创建连接。

连接可以通过 Fixture 或程序化定义建立。

### 传播记录

按 Data / Event / Control 分类。

可以查看：

- 最近传播。
- 来源。
- 目标。
- 结果。
- 错误。

避免让日志区域占据过多空间。

沿用现有 Forma 的视觉语言。

---

# 十一、持久化与恢复

本阶段必须检查 Composition Definition 的持久化能力。

至少支持：

- 组合定义序列化。
- 子对象引用序列化。
- Connection 序列化。
- Layout 序列化（如果当前已有）。
- 导入时校验。
- 恢复时重建 Runtime。

禁止持久化：

- JavaScript 回调函数。
- Runtime 实例引用。
- Vue 响应式对象。
- Timer Handle。
- Event Subscription。
- 其他运行时资源句柄。

恢复时：

1. 加载组合定义。
2. 验证子对象引用。
3. 创建子对象 Runtime。
4. 创建组合时钟。
5. 创建 Connection Runtime。
6. 恢复连接订阅。
7. 执行必要的初始同步。
8. 进入安全的初始运行状态。

默认恢复为暂停状态，除非现有产品语义已经有明确且合理的自动恢复机制。

必须避免恢复过程中重复传播和重复订阅。

---

# 十二、与 Object Evolution 的关系

当前已经有单对象 Evolution。

本阶段暂时不实现跨对象 Evolution。

但必须保证 Composition 架构不会阻碍未来实现。

需要明确：

- 子对象的 Definition 可以独立演化。
- 子对象的 Revision 独立管理。
- 组合引用的对象身份稳定。
- 对象演化后，端口可能发生变化。
- 如果删除或修改一个被 Connection 使用的端口，必须能够发现相关依赖。

建议在端口变化时进行依赖检查。

例如：

某对象原本提供：

```text
output: position
```

修改后删除了 position。

系统必须识别：

```text
Connection C1 references position
```

不能让组合系统继续保留一条指向不存在端口的连接。

本阶段只需要：

- 识别依赖。
- 阻止非法变更或标记连接失效。
- 提供明确诊断。

不需要实现自动跨对象修改。

---

# 十三、技术实现原则

继续沿用现有技术链：

- Vue 3。
- TypeScript strict。
- Vite。
- SVG。
- Vitest。
- Playwright。
- pnpm。
- GitHub Actions。

严格遵循：

## 13.1 复用现有 Runtime

不要为 Composition 重新开发一套完整的对象运行引擎。

尽可能复用：

- Declarative Runtime。
- ObjectAdapter。
- Event Dispatcher。
- Timer Scheduler。
- Object Store。
- Persistence。

## 13.2 保持定义与运行时分离

Composition Definition 只描述：

- 子对象。
- 连接。
- 规则。
- 布局。

Composition Runtime 管理：

- 子对象实例。
- 传播。
- 调度。
- 订阅。
- 运行状态。

不要混合。

## 13.3 不执行任意代码

不允许：

- eval。
- new Function。
- 任意 JavaScript。
- 任意动态 import。
- LLM 生成脚本直接执行。
- 任意 DOM 操作。
- 任意网络请求。

所有连接行为必须来自受约束的端口和操作定义。

## 13.4 避免过度抽象

不要为了未来可能出现的功能设计一个庞大的万能连接系统。

先支持：

- Data。
- Event。
- Control。

其他类型暂时不做。

## 13.5 保持向后兼容

当前车灯 + 行人灯示例必须继续工作。

尽量保持现有 CompositeObjectDefinition 的兼容性。

如果必须修改 Schema：

- 增加 schemaVersion。
- 提供迁移策略。
- 保留现有 Fixture。
- 测试旧数据恢复。

---

# 十四、实施顺序

严格按照以下顺序推进。

## Step 1：Composition Architecture Audit

审查当前实现。

输出架构分析和风险清单。

重点定位重复传播日志问题。

然后开始修复。

## Step 2：Composition Hardening

完成：

- 幂等性。
- 订阅生命周期。
- 控制权管理。
- 暂停、恢复、重置。
- 共享时钟。
- 错误隔离。
- 资源清理。

先完成全部对应测试。

## Step 3：Generalized Port Model

完成：

- 通用 ObjectPort。
- Port Provider。
- 内置对象端口适配。
- 声明式对象端口定义。
- Port Validator。

## Step 4：Generalized Connection Model

完成：

- 通用 ObjectConnection。
- Connection Validator。
- 连接生命周期。
- 连接诊断。

## Step 5：Data Binding

完成 Data Router。

使用弹簧振子与数值显示器验证。

## Step 6：Event Binding

完成 Event Router。

使用交通信号灯与车辆验证。

## Step 7：Generalized Control Binding

将现有车灯与行人灯迁移到通用 Control Connection。

保留现有行为。

## Step 8：Unified Composition Runtime

统一管理：

- Data Router。
- Event Router。
- Control Router。
- 传播调度。
- 传播日志。
- 生命周期。

确保三个 Fixture 使用同一套 Runtime。

## Step 9：UI 与持久化

完善连接查看、传播诊断和组合恢复。

## Step 10：完整回归

运行所有测试，修复回归问题。

不要跳过原有功能测试。

---

# 十五、最终验收标准

本阶段完成必须满足：

### 架构

- [ ] Composition Runtime 不再依赖某个特定业务 Fixture。
- [ ] 对象通过公开 Port 连接。
- [ ] Connection Definition 与 Runtime 分离。
- [ ] 三种连接使用统一管理机制。
- [ ] 子对象仍然独立存在。

### Hardening

- [ ] 重复传播不会产生重复副作用。
- [ ] 不存在重复订阅。
- [ ] dispose 后没有传播。
- [ ] 暂停、恢复、重置正确。
- [ ] 外部控制能够安全获取和释放。
- [ ] 多控制源冲突能够被识别。
- [ ] 事件循环受到保护。
- [ ] 连接错误不会无条件破坏整个系统。

### Data Binding

- [ ] 能够传递公开数据。
- [ ] 类型校验正确。
- [ ] 初始化同步正确。
- [ ] 值变化传播正确。
- [ ] 连接删除后停止传播。

### Event Binding

- [ ] 能够传递公开事件。
- [ ] 事件参数正确。
- [ ] 事件顺序明确。
- [ ] 能够处理传播循环。
- [ ] 连接删除后停止传播。

### Control Binding

- [ ] 现有车灯 + 行人灯示例继续正常。
- [ ] 外部控制和自主运行语义明确。
- [ ] 控制权释放正确。
- [ ] 冲突能够识别。

### 持久化

- [ ] Composition Definition 可保存。
- [ ] Connection 可恢复。
- [ ] Runtime 资源可以正确重建。
- [ ] 恢复不会产生重复订阅。

### 测试

- [ ] 所有新增 Unit Tests 通过。
- [ ] 所有原有 Unit Tests 通过。
- [ ] Lint 通过。
- [ ] Typecheck 通过。
- [ ] Build 通过。
- [ ] E2E 通过。
- [ ] 原有 Evolution 功能回归通过。
- [ ] 原有对象创建和运行功能回归通过。

---

# 十六、文档更新

完成后更新：

`docs/phase3-notes.md`

建议增加：

## Composition Hardening

- 当前架构。
- 重复传播问题及修复。
- 连接幂等性。
- 订阅生命周期。
- 控制权语义。
- 共享时钟。
- 错误处理。
- 暂停、恢复和重置。

## Composition Generalization

- ObjectPort。
- Port Provider。
- ObjectConnection。
- Data Binding。
- Event Binding。
- Control Binding。
- Connection Validator。
- Connection Runtime。
- Propagation Router。
- Propagation Log。

## 测试结果

记录：

- 新增测试数量。
- Unit Tests。
- E2E。
- Lint。
- Typecheck。
- Build。
- 真实浏览器验证结果。

## 未完成事项

明确记录：

- LLM Composition Generation 尚未实现。
- Composition Canvas 尚未实现。
- Composite Evolution 尚未实现。
- 组合级 Revision 尚未实现。

同时更新 README 中的项目阶段介绍。

---

# 十七、执行要求

现在开始执行。

第一步检查 Git 工作区状态和当前分支。

**不要提交 Git Commit，不要创建 PR，不要推送代码。**

由我自行检查和提交。

开发过程中：

1. 先审查现有代码，不要直接重写。
2. 先修复 Hardening 问题，再做 Generalization。
3. 每完成一个模块就运行对应测试。
4. 遇到架构问题，优先选择最小必要改造。
5. 不要擅自引入新的大型依赖。
6. 不要破坏现有对象创建、运行和 Evolution。
7. 不要把所有工作压缩成一个大型重构。
8. 重要设计决策记录在阶段文档中。
9. 如果某项能力受到当前对象协议限制，明确报告，不要伪装成已经支持。
10. 如果发现原定方案不合理，可以提出调整，但说明原因和影响。

本阶段不需要接入 LLM Composition Generation。

使用手工 Definition、Fixture 和 Mock 完成全部 Runtime 验证。

最终交付：

- 通用 Composition Model。
- 通用 Port Model。
- Data / Event / Control 三种连接。
- 统一 Connection Runtime。
- 完整的生命周期和错误处理。
- 三个可运行的集成示例。
- 完整测试。
- 更新后的阶段文档。

---

# 十八、本阶段最终愿景

完成本阶段后，Forma 应该具备这样的基础能力：

```text
                 Forma
                   |
          +--------+--------+
          |                 |
          v                 v
      Object A           Object B
          |                 |
      Output Ports      Input Ports
          |                 |
          +--------+--------+
                   |
             Connection Layer
                   |
       +-----------+-----------+
       |           |           |
       v           v           v
      Data        Event      Control
       |           |           |
       +-----------+-----------+
                   |
             Composition Runtime
                   |
                   v
          Interactive System
```

届时，Forma 不再只是能够创建多个独立对象。

它将具备一种真正通用的能力：

**让不同对象通过明确的接口和连接关系，组成一个可以运行、观察、控制和管理的数字系统。**

这就是本阶段需要建立的基础。

现在开始实施。
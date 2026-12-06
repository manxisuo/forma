# Forma — Phase 4：LLM Composition Generation

**阶段名称：LLM Composition Generation**

**核心目标：通过自然语言创造可运行的组合数字系统。**

项目仓库：https://github.com/manxisuo/forma

在线版本：https://manxisuo.github.io/forma/

当前开发环境：本地 Cursor 工作区。

---

# 一、阶段背景与当前技术基础

Phase 4 建立在已经完成的 Phase 0～3-B 之上。

目前 Forma 已经具备以下能力。

## 1. 单对象创建

支持两类对象：

- Built-in Objects：通过专用领域模型和 Adapter 实现的对象。
- Declarative Objects：通过 DeclarativeObjectDefinition 描述，由通用 Declarative Runtime 执行的对象。

LLM 已经能够通过自然语言生成声明式对象。

已经使用真实 DeepSeek API 验证：

- 双色交通信号灯。
- 无黄灯交通信号灯（带倒计时）。

## 2. Declarative Runtime

已经具备：

- State Machine。
- Expression AST Interpreter。
- Event Dispatcher。
- Timer Scheduler。
- Computed Properties。
- SVG Scene Graph。
- Event Handling。
- 外部状态控制。
- 变量读写接口。

LLM 生成的声明式对象可以通过通用 Runtime 运行，而不需要为每一种新对象编写专用执行代码。

## 3. Object Evolution

已经具备：

- ObjectEvolutionPatch。
- Patch Validator。
- Structured Diff。
- Candidate Preview。
- User Confirmation。
- Atomic Apply。
- Revision。
- History。
- Undo / Redo。

可以修改已有对象，而不必重新创建。

## 4. Object Composition

Phase 3-A 和 Phase 3-B 已经建立：

- CompositeObjectDefinition。
- ObjectPort。
- ObjectConnection。
- Connection Validator。
- CompositeRuntime。
- Data Binding。
- Event Binding。
- Control Binding。
- Connection Manager。
- 传播队列和幂等机制。
- 事件传播预算。
- Control Ownership。
- 共享时钟。
- 组合级运行生命周期。
- 保存和恢复。
- 传播日志。

目前有三个经过验证的组合 Fixture：

| Fixture | 连接类型 | 功能 |
|---|---|---|
| vehicle-pedestrian | Control | 车辆信号灯与行人信号灯协作 |
| spring-display | Data | 弹簧振子向数值显示器传递位置 |
| traffic-vehicle | Event | 交通信号灯事件驱动车辆行为 |

Phase 3-B 已经完成：

- 暂停状态与持久化修复。
- Restore 后控制权重建。
- Event 传播保护。
- Port / Connection 类型严格校验。

当前 Composition Runtime 已经具备基本的通用对象组合能力。

---

# 二、Phase 4 的核心目标

本阶段要实现：

**LLM Composition Generation：由 LLM 根据用户自然语言需求，自动创建一个由多个数字对象组成的可运行系统。**

例如用户输入：

```text
创建一个智能温室。

包含：
1. 温度传感器。
2. 湿度传感器。
3. 温控器。
4. 风扇。
5. 灌溉系统。

控制规则：
- 温度超过 30℃ 时启动风扇。
- 温度低于 26℃ 时关闭风扇。
- 湿度低于 40% 时启动灌溉。
- 湿度高于 60% 时关闭灌溉。

需要显示温度、湿度、风扇和灌溉系统的当前状态。
支持启动、暂停和重置整个系统。
```

Forma 应当能够自动完成：

1. 理解系统需求。
2. 拆解系统组成。
3. 规划需要的对象。
4. 复用已有对象或生成新对象。
5. 为对象定义公开端口。
6. 规划对象之间的连接。
7. 创建组合定义。
8. 校验整个系统。
9. 生成预览。
10. 等待用户确认。
11. 创建并运行组合系统。
12. 保存组合系统。

用户不需要自己手工创建每一个对象，也不需要手工定义每一条连接。

---

# 三、核心设计原则

## 3.1 LLM 负责设计，Forma 负责执行

这是本阶段最重要的原则。

LLM 可以决定：

- 系统由哪些对象组成。
- 每个对象需要具备什么能力。
- 哪些对象可以复用。
- 哪些对象需要新生成。
- 对象需要公开哪些端口。
- 对象之间需要建立什么连接。
- 系统需要什么控制规则。

但是：

- 对象 ID 由 Forma 分配。
- Definition 必须经过 Validator。
- Port 必须真实存在。
- Connection 必须经过 Connection Validator。
- Runtime 必须由 Forma 创建。
- 系统是否可以运行由实际 Runtime 决定。
- 正式创建必须经过用户确认。

LLM 不允许直接修改应用内部状态。

## 3.2 优先复用现有对象

LLM 在规划系统时，应优先考虑：

1. 当前项目已经存在的对象定义。
2. 已注册的 Built-in Object。
3. 已有的 Declarative Object Definition。
4. 当前可复用的 Fixture 或对象模板。
5. 最后才是生成全新的对象。

不能每次都重新创造所有对象。

例如，用户已经创建了一个交通信号灯，再创建一个交通系统时，应当优先复用现有的交通信号灯 Definition。

但必须区分：

- Definition 可以复用。
- Instance 必须根据组合需求独立创建。
- 不同实例不能意外共享运行状态。
- 修改一个实例不能意外修改其他实例。

## 3.3 组合必须具有真实运行语义

不能把多个 SVG 拼在一起，就认为创建了一个组合系统。

每个子对象必须拥有：

- 自己的 Definition。
- 自己的 Instance ID。
- 自己的 Runtime State。
- 自己的公开端口。
- 自己的行为规则。

对象之间必须通过 Data / Event / Control Connection 建立真实关系。

组合创建成功后，必须能够运行并观察到实际的协作行为。

## 3.4 优先采用声明式对象

目前 CompositeRuntime 的实际子对象执行能力需要以当前代码为准。

尤其需要注意：

不能因为已有 ObjectAdapter，就假定所有 Built-in Objects 都已经可以直接进入 Composition Runtime。

开始开发前必须检查：

- CompositeChild 的实际结构。
- CompositeRuntime 的实际子对象类型。
- ObjectAdapter 是否已经具备完整的组合接口。
- Built-in Objects 是否能够暴露公开端口。
- Runtime 生命周期是否一致。

**本阶段优先保证 Declarative Objects 的完整生成与组合闭环。**

如果 Built-in Objects 尚不能安全接入，则：

- 不要绕过现有 Adapter。
- 不要为此进行大规模重构。
- 明确报告暂不支持的对象类型。
- 将其作为后续扩展事项。

不能为了宣称支持通用对象而牺牲运行时正确性。

---

# 四、整体生成架构

建议建立一条清晰的 Composition Generation Pipeline。

```text
             User Request
                   |
                   v
          Composition Planner
                   |
                   v
          Composition Plan
                   |
                   v
         Plan Validation
                   |
                   v
       Object Materialization
             /         \
            /           \
           v             v
    Reuse Existing    Generate New
       Objects           Objects
            \           /
             \         /
                   v
          Port Resolution
                   |
                   v
        Connection Planning
                   |
                   v
       Composition Definition
                   |
                   v
       Composition Validation
                   |
                   v
        Candidate Composition
                   |
                   v
         Isolated Preview
                   |
                   v
          User Confirmation
                   |
                   v
          Atomic Creation
                   |
                   v
          Composition Runtime
                   |
                   v
         Interactive System
```

这是逻辑架构。

具体实现应复用现有 LLM Generation、Declarative Runtime、Composition Runtime 和 Persistence。

不要复制出第二套对象生成和运行体系。

---

# 五、Phase 4.0：架构审查与协议设计

首先全面阅读现有代码。

重点目录：

```text
src/core/object/
src/core/declarative/
src/core/composition/
src/core/evolution/
src/core/persistence/
src/ai/
src/app/
src/fixtures/
```

重点阅读：

- docs/phase2-notes.md
- docs/phase2.5-notes.md
- docs/phase3-notes.md
- docs/phase3-a-notes.md
- docs/phase3-b-notes.md

需要明确：

1. 现有 LLM Provider 接口。
2. 现有 Prompt Builder。
3. 现有 Declarative Object Generation 流程。
4. Definition Validator。
5. Object Type Registry。
6. ObjectPort Provider。
7. Connection Validator。
8. CompositeRuntime。
9. Composition Persistence。
10. 现有对象预览和确认流程。

重点分析对象生成流程与组合创建流程如何衔接。

交付一份简短的架构设计记录。

之后立即开始实现，不要只停留在架构报告。

---

# 六、Phase 4.1：Composition Planning

这是整个阶段的第一项核心能力。

用户输入自然语言需求后，LLM 不应该直接生成最终的 CompositeObjectDefinition。

首先生成一个中间的、结构化的系统规划。

建议引入：

`CompositionPlan`

## 6.1 CompositionPlan 结构

建议概念结构：

```typescript
interface CompositionPlan {
  planId: string;

  name: string;

  description: string;

  objects: PlannedObject[];

  connections: PlannedConnection[];

  assumptions: string[];

  warnings: string[];

  unsupported: string[];
}
```

PlannedObject：

```typescript
interface PlannedObject {
  plannedId: string;

  name: string;

  description: string;

  objectType: string;

  source:
    | "reuse"
    | "generate";

  reuseRef?: string;

  generationSpec?: unknown;

  requiredCapabilities: string[];
}
```

PlannedConnection：

```typescript
interface PlannedConnection {
  plannedId: string;

  type:
    | "data"
    | "event"
    | "control";

  sourceObjectId: string;

  sourcePort: string;

  targetObjectId: string;

  targetPort: string;

  description?: string;
}
```

以上仅为设计参考。

最终 Schema 必须与当前项目的实际 Definition、Port 和 Connection 模型一致。

不要为了使用这些字段而引入重复数据模型。

## 6.2 Planner 职责

LLM 应当：

1. 理解用户的系统目标。
2. 识别系统中的独立对象。
3. 分析每个对象需要承担的职责。
4. 识别对象之间的数据关系。
5. 识别事件关系。
6. 识别控制关系。
7. 确定对象的复用或新建策略。
8. 生成系统级规则。
9. 标注假设和不确定性。
10. 识别当前平台不支持的需求。

例如：

用户输入：

```text
创建一个自动调节温度的系统。

包含温度传感器、温控器和风扇。
温度超过 30 度时打开风扇，
低于 26 度时关闭风扇。
```

Planner 应产生类似的规划：

```text
System:
  Smart Temperature Control

Objects:
  1. Temperature Sensor
     source: generate

  2. Thermostat
     source: generate

  3. Fan
     source: generate

Connections:
  1. Data
     Sensor.temperature
       -> Thermostat.temperature

  2. Control
     Thermostat.fanCommand
       -> Fan.power

Rules:
  temperature > 30
    -> fan on

  temperature < 26
    -> fan off
```

注意：这只是示意。

实际连接必须使用对象真实存在的端口。

不能让 Planner 凭空假定某个对象拥有不存在的端口。

## 6.3 复用能力目录

建立：

`CompositionCapabilityCatalog`

用于向 Planner 提供当前系统可以使用的对象能力。

至少包含：

- Built-in Object Types。
- 已有 Declarative Definitions。
- 可复用的对象模板。
- 各对象公开端口。
- 各端口类型。
- 各对象可用行为。
- 当前可支持的连接类型。

目录必须来自实际注册信息和 Definition。

不能手工维护一份长期可能过时的对象能力清单。

### 重要

不要直接把全部历史对象实例塞进 Prompt。

Planner 需要的是可复用能力，而不是无差别的历史数据。

可以先提供：

- 对象类型。
- 对象描述。
- 公开端口。
- 能力摘要。
- 必要的复用引用。

## 6.4 Planner 输出校验

CompositionPlan 必须经过 Validator。

检查：

- plannedId 唯一。
- 对象引用有效。
- 复用目标存在。
- 对象类型受支持。
- 连接引用的对象存在。
- 规划结构完整。
- 不支持的需求得到标记。

如果规划存在歧义：

允许返回 clarification。

不要强迫 LLM 在信息不足时编造设计。

---

# 七、Phase 4.2：Object Materialization

Planner 完成后，系统需要将计划中的对象真正创建出来。

这里分成两条路径。

## 7.1 Reuse Existing Object

如果对象选择复用：

1. 根据 reuseRef 找到 Definition。
2. 验证 Definition。
3. 检查是否满足要求的能力。
4. 检查公开端口。
5. 为组合创建独立实例。
6. 分配新的 Instance ID。

注意：

不能直接复用一个正在运行的对象实例，除非明确支持共享实例语义。

第一版默认：

**复用 Definition，创建独立 Instance。**

## 7.2 Generate New Object

如果对象需要生成：

调用已有 Declarative Object Generation Pipeline。

不要另写一套独立的 Declarative Generator。

流程：

```text
PlannedObject
      |
      v
Generation Specification
      |
      v
Existing LLM Object Generator
      |
      v
DeclarativeObjectDefinition
      |
      v
Definition Validator
      |
      v
Candidate Definition
```

要求：

- 生成的 Definition 必须通过现有 Validator。
- 生成失败可以有限次数自动修复。
- 修复失败应明确报告。
- 不得静默使用不完整的对象。
- 生成的对象必须满足规划中的能力要求。

## 7.3 多对象生成策略

第一版可以采用串行生成。

优先保证：

- 生成顺序可预测。
- 错误容易定位。
- Token 消耗可控。
- 失败能够恢复。

后续如果确认多个对象之间不存在生成依赖，可以考虑并行生成。

不要为了追求速度过早引入复杂的并行编排。

## 7.4 对象生成结果

建立：

`MaterializedObject`

用于记录：

- plannedId。
- 实际 Definition。
- Definition 来源。
- 对象类型。
- 公开端口。
- 校验结果。
- 生成诊断。

Materialization 完成后，必须得到一个完整的对象集合。

---

# 八、Phase 4.3：Port Resolution & Connection Generation

这是本阶段非常重要的环节。

LLM 规划连接时可能使用的是语义名称。

真正创建组合时，必须解析为真实 Port ID。

## 8.1 Port Resolution

例如 Planner 提出：

```text
Temperature Sensor:
  temperature

Thermostat:
  currentTemperature
```

系统必须：

1. 查询源对象实际公开端口。
2. 查询目标对象实际公开端口。
3. 找到匹配的端口。
4. 检查方向。
5. 检查类型。
6. 生成真实连接定义。

不能直接信任 LLM 返回的 Port ID。

## 8.2 Connection Generation

建立：

`Connection Resolver`

将 PlannedConnection 转换为正式 ObjectConnection。

例如：

```typescript
{
  id: generatedConnectionId,

  type: "data",

  source: {
    objectId: actualSourceInstanceId,
    portId: actualSourcePortId
  },

  target: {
    objectId: actualTargetInstanceId,
    portId: actualTargetPortId
  },

  enabled: true
}
```

实际结构以现有协议为准。

## 8.3 Connection Validation

每一条连接都必须经过现有 Connection Validator。

检查：

- 对象存在。
- 端口存在。
- 端口方向。
- 端口类型。
- Data 类型兼容。
- Event 入口与出口匹配。
- Control 规则合法。
- 控制权冲突。
- 数据循环。
- 事件传播风险。

如果某条连接不合法：

- 尝试让 LLM 修复规划。
- 或明确标记为 unsupported。
- 或要求用户澄清。

不能通过绕过 Validator 来提高生成成功率。

## 8.4 系统级规则

一些需求可能不适合直接表达为单条连接。

例如：

```text
温度超过 30℃ 时启动风扇。
低于 26℃ 时关闭风扇。
```

这涉及：

- 阈值。
- 状态保持。
- 滞回控制。
- 状态变化条件。

需要明确这些规则由哪个对象负责。

建议将控制逻辑放在 Thermostat 对象内部：

```text
Thermostat
  inputs:
    temperature

  outputs:
    fanCommand

  internal rules:
    temperature > 30
      -> fan on

    temperature < 26
      -> fan off
```

这样组合连接只负责：

```text
Sensor.temperature
    -> Thermostat.temperature

Thermostat.fanCommand
    -> Fan.power
```

不要把所有系统逻辑都塞进 CompositeRuntime。

**组合层负责连接和协作，对象内部负责自己的领域行为。**

---

# 九、Phase 4.4：Composition Candidate

所有对象和连接准备好之后，生成一个完整的候选组合。

建议建立：

`CompositionCandidate`

它包含：

- CompositeObjectDefinition。
- 子对象 Definitions。
- 子对象实例配置。
- Object Connections。
- 系统描述。
- 生成来源。
- 校验结果。
- 警告和假设。

候选组合必须是完整的、自包含的。

不能依赖尚未创建的对象。

不能包含无效连接。

不能存在引用缺失。

不能包含未经过校验的 Definition。

## 9.1 原子性

候选组合构建过程必须具有事务性。

如果第 4 个对象生成失败：

不能留下前 3 个对象的正式实例。

如果第 3 条连接失败：

不能留下已经创建的半成品组合。

整个创建过程应当：

1. 在隔离环境中生成。
2. 完成全部校验。
3. 生成候选结果。
4. 等待用户确认。
5. 用户确认后统一创建。
6. 创建失败时清理本次产生的资源。

正式创建之前，候选对象不应污染现有 Workbench。

---

# 十、Phase 4.5：Composition Validation & Preview

这是用户体验的核心。

用户不能只看到一个 JSON 或对象清单。

必须能够在正式创建之前理解整个系统。

## 10.1 结构校验

至少执行：

### Object Validation

- Definition 是否有效。
- 子对象是否完整。
- Instance ID 是否唯一。
- 对象类型是否受支持。

### Port Validation

- Port 是否存在。
- 方向是否正确。
- 类型是否兼容。

### Connection Validation

- 连接是否合法。
- 是否存在控制冲突。
- 是否存在非法循环。

### Runtime Validation

- 子对象是否可以初始化。
- 连接是否能够建立。
- 组合时钟是否正常。
- 初始化同步是否正常。
- 是否存在运行时异常。

## 10.2 隔离预览

使用候选组合创建临时 Composition Runtime。

预览期间：

- 不污染正式对象。
- 不写入正式持久化数据。
- 不影响现有组合。
- 不触发正式创建副作用。
- 可以运行和暂停。
- 可以观察对象状态。
- 可以观察连接传播。

用户拒绝后：

- 释放候选 Runtime。
- 清理所有订阅。
- 清理定时器。
- 清理临时资源。
- 不留下正式对象。

## 10.3 预览 UI

建议采用以下结构：

```text
+----------------------------------------------------+
| 创建组合系统：智能温室                             |
+----------------------------------------------------+
|                                                    |
| 系统概述                                           |
| 自动监控温度与湿度，并控制风扇和灌溉               |
|                                                    |
+----------------------------------------------------+
|                                                    |
| 对象组成                                           |
|                                                    |
| [温度传感器]       [温控器]                         |
|       |                |                           |
|       +---- Data ------+                           |
|                        |                           |
|                        +---- Control ---- [风扇]    |
|                                                    |
| [湿度传感器]       [灌溉控制器]                     |
|       |                |                           |
|       +---- Data ------+                           |
|                        |                           |
|                        +---- Control ---- [灌溉]    |
|                                                    |
+----------------------------------------------------+
| 校验结果                                           |
|                                                    |
| 5 个对象 · 4 条连接 · 全部通过                     |
|                                                    |
+----------------------------------------------------+
| [取消]                       [确认创建并运行]      |
+----------------------------------------------------+
```

这只是布局示意。

应沿用 Forma 现有 UI 风格。

不要在本阶段开发完整自由画布编辑器。

## 10.4 用户可以查看

- 系统名称。
- 系统描述。
- 对象列表。
- 每个对象的职责。
- 对象复用或新建来源。
- 每个对象的端口。
- 对象连接关系。
- 连接类型。
- 系统规则。
- 假设和警告。
- 运行预览。

如果有部分功能不支持，必须在确认之前明确展示。

---

# 十一、Phase 4.6：用户确认与正式创建

正式创建必须由用户主动确认。

建议流程：

```text
User Request
     |
     v
Composition Plan
     |
     v
Materialization
     |
     v
Connection Resolution
     |
     v
Validation
     |
     v
Candidate Runtime
     |
     v
Preview
     |
     v
User Confirmation
     |
     v
Atomic Apply
     |
     v
Persist Composition
```

## 11.1 用户确认前

允许：

- 查看系统结构。
- 运行临时预览。
- 暂停临时预览。
- 查看子对象。
- 查看连接。
- 查看诊断。

不允许：

- 正式保存。
- 覆盖已有对象。
- 修改其他 Workbench 内容。
- 自动启动正式系统。

## 11.2 用户确认后

执行：

1. 再次校验候选对象。
2. 检查引用完整性。
3. 创建正式子对象实例。
4. 创建正式 Composition。
5. 创建 Connection Runtime。
6. 完成初始化同步。
7. 保存组合。
8. 进入正式 Composition View。

如果正式创建失败：

- 回滚本次创建。
- 清理已经创建的资源。
- 保留原 Workbench。
- 向用户显示明确错误。

## 11.3 用户取消

取消时必须：

- Dispose 候选 Runtime。
- 释放所有连接订阅。
- 清理定时器。
- 清理临时对象。
- 不产生正式持久化数据。

---

# 十二、Phase 4.7：LLM Provider 与生成策略

继续复用现有 LLM Provider。

当前 DeepSeek API 已经验证过单对象声明式生成。

本阶段应沿用现有：

- Provider Interface。
- Model Configuration。
- Base URL。
- API Key。
- Model Name。
- Request Handling。
- Error Handling。
- Token Usage。

不要单独建立另一套 LLM 配置。

## 12.1 Composition Planner Prompt

Planner Prompt 应包含：

- 用户需求。
- Composition Capability Catalog。
- 可用对象类型。
- 可复用对象定义摘要。
- 支持的连接类型。
- 支持的端口类型。
- 当前生成协议。
- 明确的安全约束。

不要将整个应用历史无差别注入。

## 12.2 Object Generator Prompt

每个需要新建的对象，继续使用已有 Declarative Object Generator。

但需要额外传入：

- 当前组合中的对象职责。
- 该对象需要提供的输出。
- 该对象需要接收的输入。
- 必须实现的端口。
- 与其他对象的协作约束。

这样可以避免生成的对象虽然独立运行正常，却无法与其他对象连接。

## 12.3 自动修复

建议建立有限次数的生成修复流程。

例如：

```text
Generate
   |
   v
Validate
   |
   +---- Success
   |
   +---- Failure
           |
           v
      Build Diagnostics
           |
           v
      LLM Repair
           |
           v
        Validate
```

分别对：

- CompositionPlan。
- DeclarativeObjectDefinition。
- Port Resolution。
- Connection Definition。

进行必要的修复。

必须有最大修复次数。

不能无限循环。

## 12.4 真实模型测试

最终必须使用 DeepSeek API 验证。

Mock Provider 用于确定性测试。

不能把 Mock 成功描述为真实模型生成成功。

---

# 十三、Phase 4.8：交互体验

本阶段增加一个统一的创建入口。

建议：

Workbench 增加：

**AI 创建系统**

用户输入自然语言需求。

例如：

```text
创建一个可以自动调节室内温度的系统。
```

然后进入生成流程。

## 13.1 生成状态

需要展示当前阶段：

- 正在分析需求。
- 正在规划对象。
- 正在生成对象。
- 正在解析端口。
- 正在建立连接。
- 正在验证系统。
- 正在准备预览。

不能只显示一个无限旋转的 Loading。

## 13.2 生成进度

显示：

- 已完成对象数量。
- 总对象数量。
- 当前对象名称。
- 当前处理步骤。
- 失败对象。
- 修复次数。

如果生成失败，应提供可理解的诊断。

## 13.3 生成失败处理

区分：

- Planner 失败。
- Definition 生成失败。
- Port Resolution 失败。
- Connection Validation 失败。
- Runtime 初始化失败。
- 预览失败。
- 正式创建失败。

不要统一显示「生成失败」。

尽量定位到具体对象或连接。

---

# 十四、核心验收场景

本阶段必须通过真实使用场景证明能力。

至少完成以下三个场景。

## 验收 A：温度控制系统

用户输入：

```text
创建一个自动温度控制系统。

包含：
- 温度传感器。
- 温控器。
- 风扇。

规则：
温度超过 30℃ 时启动风扇。
温度低于 26℃ 时关闭风扇。

显示当前温度和风扇状态。
```

预期：

1. LLM 规划三个对象。
2. 生成或复用三个对象 Definition。
3. 生成独立实例。
4. 建立温度 Data Binding。
5. 建立风扇 Control Binding。
6. 校验所有端口。
7. 生成组合预览。
8. 用户确认。
9. 正式创建。
10. 系统能够运行。

验证：

- 温度达到 31℃，风扇启动。
- 温度降到 25℃，风扇关闭。
- 温度在 26～30℃ 区间时保持原有状态，避免频繁切换。

最后一项需要特别注意滞回控制的语义。

## 验收 B：交通路口协作系统

用户输入：

```text
创建一个简单的交通路口系统。

包含：
- 车辆交通信号灯。
- 行人信号灯。
- 一辆演示车辆。

规则：
车辆绿灯时，行人必须停止。
车辆黄灯时，行人继续停止。
车辆红灯时，行人允许通行。
车辆收到绿灯事件后开始行驶。
车辆收到红灯事件后停止。
```

预期：

- 创建多个独立对象。
- 建立 Control Connection。
- 建立 Event Connection。
- 组合 Runtime 正常运行。
- 能够观察传播记录。
- 可以整体暂停、恢复和重置。

## 验收 C：多传感器智能温室

用户输入：

```text
创建一个智能温室系统。

包含：
- 温度传感器。
- 湿度传感器。
- 温控器。
- 风扇。
- 灌溉系统。
- 一个数据显示面板。

规则：
温度超过 30℃ 启动风扇。
温度低于 26℃ 关闭风扇。
湿度低于 40% 启动灌溉。
湿度超过 60% 关闭灌溉。

数据显示面板实时显示温度、湿度、
风扇状态和灌溉状态。
```

预期：

- 自动规划至少六个对象。
- 创建多个 Data Connection。
- 创建多个 Control Connection。
- 能够运行整个系统。
- 数据显示面板正确反映状态。
- 可以暂停、恢复和重置。
- 保存后刷新能够恢复组合。

这是本阶段的综合验收场景。

---

# 十五、测试策略

## 15.1 Unit Tests

必须覆盖：

- CompositionPlan Schema。
- Planner Response Validator。
- Capability Catalog。
- Object Reuse Resolver。
- Object Materialization。
- Port Resolution。
- Connection Generation。
- Composition Candidate。
- Candidate Validation。
- 自动修复次数限制。
- 事务回滚。

## 15.2 Integration Tests

使用 Mock Provider 构建确定性测试。

至少测试：

1. 两对象简单组合。
2. 三对象 Data + Control 组合。
3. 多对象组合。
4. Definition 复用。
5. 独立 Instance 创建。
6. 端口解析失败。
7. Connection Validation 失败。
8. 部分对象生成失败。
9. 自动修复成功。
10. 自动修复失败。
11. Candidate Runtime 创建。
12. 用户取消。
13. 正式创建成功。
14. 正式创建失败回滚。
15. 保存与恢复。

## 15.3 E2E

至少覆盖：

- AI 创建系统入口。
- 自然语言输入。
- 生成进度。
- 组合预览。
- 对象和连接查看。
- 用户确认。
- 正式运行。
- 保存与恢复。
- 用户取消。

## 15.4 真实模型测试

使用现有 DeepSeek 配置。

至少完成：

- 温度控制系统。
- 交通路口协作系统。
- 多对象组合系统。

记录：

- 首次生成成功率。
- 自动修复次数。
- 最终生成成功率。
- 对象数量。
- 连接数量。
- Definition 校验结果。
- Runtime 初始化结果。
- 实际运行结果。
- Token 消耗。
- 平均响应时间。

必须区分 Mock 与真实模型测试。

不要仅凭生成结果看起来合理就判定成功。

最终需要实际运行并验证对象之间的协作。

---

# 十六、架构边界与安全要求

继续坚持：

1. 不执行任意 JavaScript。
2. 不使用 eval。
3. 不使用 new Function。
4. 不允许 LLM 直接操作 DOM。
5. 不允许任意动态 import。
6. 不允许任意网络请求。
7. 不允许任意文件访问。
8. 不允许绕过 Definition Validator。
9. 不允许绕过 Connection Validator。
10. 不允许绕过用户确认。
11. 不允许生成失败后留下半成品。
12. 不允许一个对象的运行状态意外污染其他对象。

LLM 只能生成受约束的结构化数据。

所有 Definition、Port、Connection 都必须经过 Forma 自己的校验。

另外：

**不要为了 Phase 4 把 Declarative Runtime 变成一个通用 JavaScript 执行环境。**

Forma 的价值在于受约束的对象模型和通用 Runtime，而不是允许 LLM 随意生成代码。

---

# 十七、明确不属于本阶段的内容

本阶段只实现 Create Mode。

以下暂不实现：

1. 对已有组合进行跨对象演化。
2. CompositeEvolutionPatch。
3. 组合级 Revision。
4. 完整自由画布编辑器。
5. 拖拽连线编辑。
6. 多 Agent 协作。
7. 自动运行任意工作流。
8. 分布式对象运行。
9. 云端多用户协作。
10. 任意第三方 API 集成。
11. 任意脚本执行。
12. 完整的 Built-in Adapter 通用化重构。
13. 自动删除或覆盖现有对象。
14. 复杂的多轮自主规划与无限修复。

如果当前实现遇到 Built-in Object 接入限制，应明确报告，不要擅自扩大本阶段范围。

---

# 十八、实施阶段与优先级

建议按以下顺序实施。

## Phase 4.0：Architecture Audit

<badge color="success">P0</badge>

- 阅读现有代码。
- 明确 Planner、Generator、Resolver、Validator、Runtime 的职责。
- 确认对象复用机制。
- 确认事务边界。
- 明确实际支持的对象类型。

交付架构设计记录。

## Phase 4.1：Composition Planning

<badge color="success">P0</badge>

- CompositionPlan。
- Composition Planner。
- Capability Catalog。
- Plan Validator。
- Clarification / Unsupported。

验收：Mock 能根据自然语言生成合法的结构化组合计划。

## Phase 4.2：Object Materialization

<badge color="success">P0</badge>

- 复用已有 Definition。
- 生成新 Definition。
- 独立 Instance。
- 多对象生成。
- Materialization Result。
- 失败清理。

验收：成功将计划转化为一组合法的独立对象。

## Phase 4.3：Port & Connection Resolution

<badge color="success">P0</badge>

- Port Resolution。
- Connection Generation。
- Connection Validation。
- 系统级规则检查。

验收：合法的对象组合可以形成完整 CompositeObjectDefinition。

## Phase 4.4：Candidate & Preview

<badge color="success">P0</badge>

- CompositionCandidate。
- 隔离 Runtime。
- 系统预览。
- 连接展示。
- 诊断信息。
- 资源清理。

验收：候选系统可以运行预览，但不污染正式 Workbench。

## Phase 4.5：Confirmation & Atomic Apply

<badge color="success">P0</badge>

- 用户确认。
- 正式对象创建。
- 正式 Composition 创建。
- 事务回滚。
- 持久化。

验收：完整实现自然语言到可运行系统的创建闭环。

## Phase 4.6：真实 DeepSeek 验证

<badge color="info">P1</badge>

- 温度控制系统。
- 交通路口协作系统。
- 多对象智能温室。

根据实际测试结果改进 Prompt、Schema 和自动修复机制。

## Phase 4.7：产品体验完善

<badge color="info">P1</badge>

- AI 创建系统入口。
- 生成进度。
- 生成诊断。
- 组合预览 UI。
- 错误反馈。
- 创建历史。

---

# 十九、技术栈与工程要求

继续沿用当前技术链：

- Vue 3。
- TypeScript strict。
- Vite。
- SVG。
- Vitest。
- Playwright。
- pnpm。
- GitHub Actions。

LLM 沿用当前 Provider 抽象和 DeepSeek API 配置。

不得在代码仓库中写入 API Key。

必须保持：

- Typecheck 通过。
- Lint 通过。
- Build 通过。
- Unit Tests 通过。
- E2E 通过。

原有功能必须完整回归：

1. Triangle。
2. Spring Oscillator。
3. TCP State Machine。
4. ObjectBlueprint Generation。
5. Declarative Object Generation。
6. DeepSeek Provider。
7. Mock Provider。
8. Object Evolution。
9. Object History。
10. Undo / Redo。
11. Data Binding。
12. Event Binding。
13. Control Binding。
14. 三个原有 Composition Fixture。
15. Composition Save / Restore。

GitHub Pages 静态部署模式必须继续正常工作。

本地代理模式继续保留。

不要因为新增 Composition Planner 而破坏现有单对象生成流程。

---

# 二十、文档与交付

新增：

`docs/phase4-notes.md`

记录：

1. Phase 4 目标。
2. 整体架构。
3. CompositionPlan 协议。
4. Capability Catalog。
5. Composition Planner。
6. Object Materialization。
7. Port Resolution。
8. Connection Generation。
9. Composition Validation。
10. Candidate Runtime。
11. Preview。
12. User Confirmation。
13. Atomic Apply。
14. LLM Prompt 设计。
15. Mock 测试。
16. DeepSeek 实测。
17. 性能与 Token 消耗。
18. 已知限制。
19. 后续改进建议。

更新 README。

准确区分：

- 已实现并测试。
- 已实现但未充分验证。
- 真实模型已验证。
- 规划中。
- 尚未实现。

---

# 二十一、开发执行要求

现在开始实施 Phase 4。

首先：

1. 检查 Git 工作区状态。
2. 检查当前分支。
3. 阅读 Phase 0～3-B 相关文档。
4. 阅读现有核心代码。
5. 确认实际对象组合能力。
6. 输出简明的架构审查与实施方案。

然后直接开始开发。

执行原则：

### 原则 1：增量开发

不推倒现有架构。

优先复用已有对象生成、Runtime、Validator 和 Persistence。

### 原则 2：先打通完整闭环

优先完成：

```text
Natural Language
      |
      v
Composition Plan
      |
      v
Object Generation
      |
      v
Connection Resolution
      |
      v
Validation
      |
      v
Preview
      |
      v
User Confirmation
      |
      v
Atomic Apply
      |
      v
Running System
```

不要先开发大量独立功能，最后才尝试集成。

### 原则 3：先 Mock，后真实模型

使用 Mock Provider 建立确定性测试。

确保协议和 Runtime 正确后，再使用 DeepSeek API 测试。

### 原则 4：控制复杂度

第一版优先支持：

- Declarative Objects。
- Data / Event / Control。
- 有限对象数量。
- 有限自动修复。
- 本地组合运行。

不追求一次性支持任意数字系统。

### 原则 5：失败必须可恢复

无论是对象生成、连接生成、校验还是 Runtime 初始化失败，都不能留下半成品。

### 原则 6：保持用户确认机制

任何正式创建都必须由用户明确确认。

候选预览不等于正式创建。

### 原则 7：Git 操作

不要提交 Git Commit。

不要创建 PR。

不要推送代码。

由我自行检查和提交。

---

# 二十二、Phase 4 最终验收标准

Phase 4 完成时，我希望能够亲自进行这样的操作：

打开 Forma，点击「AI 创建系统」。

输入：

```text
创建一个智能温室。

它可以自动监测温度和湿度，
根据环境数据控制风扇和灌溉系统。

温度超过 30℃ 时启动风扇，
低于 26℃ 时关闭风扇。

湿度低于 40% 时启动灌溉，
高于 60% 时停止灌溉。

显示温度、湿度、风扇和灌溉状态。
```

Forma 自动完成：

1. 理解需求。
2. 规划系统。
3. 生成多个对象。
4. 为对象建立端口。
5. 建立 Data / Event / Control Connections。
6. 校验整个系统。
7. 生成可交互的预览。
8. 等待我确认。
9. 创建正式组合。
10. 运行整个系统。
11. 可以暂停、恢复、重置。
12. 可以查看每个子对象。
13. 可以查看对象之间的连接。
14. 可以查看传播记录。
15. 可以保存和恢复。

**最终，用户只需要描述想要什么系统，而不需要关心内部究竟需要几个对象、每个对象有什么端口、对象之间应该如何连接。**

这就是 Phase 4 的目标。

Forma 从此不再只是一个能够通过 LLM 创造数字对象的工具，而是开始成为一个能够通过 LLM 创造可运行数字系统的平台。

现在开始执行 Phase 4。
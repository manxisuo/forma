import type { CompositeObjectDefinition } from "@/core/composition/types"
import type { DeclarativeObjectDefinition } from "@/core/declarative/types"
import { NUMBER_DISPLAY_DEFINITION } from "@/fixtures/declarative/number-display"
import { SPRING_OSCILLATOR_LITE_DEFINITION } from "@/fixtures/declarative/spring-oscillator-lite"

function cloneDefinition(definition: DeclarativeObjectDefinition): DeclarativeObjectDefinition {
  return structuredClone(definition)
}

/**
 * Fixture B — Data Binding: oscillator.position → display.value
 */
export const SPRING_DISPLAY_COMPOSITION: CompositeObjectDefinition = {
  schemaVersion: 1,
  compositionId: "spring-display-pair",
  metadata: {
    name: "振子 + 数值显示",
    description: "弹簧振子的 position 通过 Data Binding 写入数值显示器。",
  },
  children: [
    {
      childId: "oscillator",
      label: "弹簧振子",
      definition: (() => {
        const def = cloneDefinition(SPRING_OSCILLATOR_LITE_DEFINITION)
        def.definitionId = "spring-oscillator-composite"
        def.initial = { ...def.initial, running: false }
        return def
      })(),
      ports: [
        {
          id: "position",
          name: "位置",
          direction: "output",
          dataType: "number",
          kind: "data",
          bind: { kind: "computed", key: "position" },
        },
      ],
      layout: { x: 40, y: 40 },
    },
    {
      childId: "display",
      label: "数值显示器",
      definition: (() => {
        const def = cloneDefinition(NUMBER_DISPLAY_DEFINITION)
        def.definitionId = "number-display-composite"
        def.initial = { ...def.initial, running: false }
        return def
      })(),
      ports: [
        {
          id: "valueIn",
          name: "输入值",
          direction: "input",
          dataType: "number",
          kind: "data",
          bind: { kind: "variable", key: "value" },
        },
      ],
      layout: { x: 320, y: 40 },
    },
  ],
  connections: [
    {
      id: "position-to-display",
      type: "data",
      from: { childId: "oscillator", portId: "position" },
      to: { childId: "display", portId: "valueIn" },
    },
  ],
}

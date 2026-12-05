import { springAdapter } from "@/experiments/spring/adapter"
import {
  buildSpringFromBlueprint,
  SPRING_DAMPING_SPEC,
  SPRING_MASS_SPEC,
  SPRING_POSITION_SPEC,
  SPRING_STIFFNESS_SPEC,
  SPRING_VELOCITY_SPEC,
} from "@/experiments/spring/factory"
import { tcpAdapter } from "@/experiments/tcp/adapter"
import { buildTcpFromBlueprint, TCP_SCENARIOS } from "@/experiments/tcp/factory"
import { triangleAdapter } from "@/experiments/triangle/adapter"
import {
  buildTriangleFromBlueprint,
  TRIANGLE_BASE_SPEC,
  TRIANGLE_HEIGHT_SPEC,
  TRIANGLE_LEG_A_SPEC,
  TRIANGLE_LEG_B_SPEC,
  TRIANGLE_SHAPES,
  TRIANGLE_SIDE_SPEC,
} from "@/experiments/triangle/factory"
import type { ObjectAdapter } from "./adapter"
import type { ObjectBlueprint } from "./blueprint"
import type { BuildStateResult, NumberFieldSpec } from "./blueprint-fields"
import { declarativeAdapter } from "@/core/declarative/adapter"
import type { BuiltinObjectTypeId, ObjectKind } from "./types"
import { OBJECT_TYPE_IDS } from "./types"

export type CapabilityCategory = "observable" | "behavior" | "presentation"

export interface CapabilityDefinition {
  id: string
  name: string
  description: string
  category: CapabilityCategory
  /** Enabled when the blueprint omits `capabilities`. Defaults to true. */
  defaultEnabled?: boolean
  /** Capabilities that must also be enabled (resolved automatically by the factory). */
  dependsOn?: string[]
}

export interface ParameterDefinition {
  key: string
  type: "number" | "boolean" | "enum" | "vertices"
  description: string
  unit?: string
  default?: number | boolean | string
  min?: number
  max?: number
  options?: readonly string[]
  aliases?: string[]
  /** Free-text condition, e.g. `shape = "right"`. */
  appliesWhen?: string
}

export interface ObjectTypeDefinition {
  typeId: BuiltinObjectTypeId
  kind: ObjectKind
  name: string
  description: string
  parameters: ParameterDefinition[]
  initialConditions: ParameterDefinition[]
  capabilities: CapabilityDefinition[]
  presentation: ParameterDefinition[]
  /** Caveats surfaced to the LLM catalog (limits, what is not persisted, etc.). */
  notes: string[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  adapter: ObjectAdapter<any>
  /** Map a structurally valid blueprint onto domain state (no identity, no descriptor). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  build: (blueprint: ObjectBlueprint, capabilities: string[]) => BuildStateResult<any>
}

function num(
  spec: NumberFieldSpec,
  description: string,
  unit?: string,
  extra: Partial<ParameterDefinition> = {},
): ParameterDefinition {
  return {
    key: spec.key,
    type: "number",
    description,
    unit,
    default: spec.default,
    min: spec.min,
    max: spec.max,
    aliases: spec.aliases,
    ...extra,
  }
}

const SPRING: ObjectTypeDefinition = {
  typeId: "spring-oscillator",
  kind: "dynamics",
  name: "弹簧振子",
  description: "Damped 1-D mass-spring oscillator integrated with a fixed time step.",
  parameters: [
    num(SPRING_MASS_SPEC, "Mass of the bob", "kg"),
    num(SPRING_STIFFNESS_SPEC, "Spring stiffness k", "N/m"),
    num(SPRING_DAMPING_SPEC, "Viscous damping coefficient c (0 = undamped)", "N·s/m"),
  ],
  initialConditions: [
    num(SPRING_POSITION_SPEC, "Initial displacement from equilibrium", "m"),
    num(SPRING_VELOCITY_SPEC, "Initial velocity", "m/s"),
  ],
  capabilities: [
    {
      id: "position",
      name: "Position",
      description: "Displacement x from equilibrium.",
      category: "observable",
    },
    {
      id: "velocity",
      name: "Velocity",
      description: "Velocity v of the bob.",
      category: "observable",
    },
    {
      id: "acceleration",
      name: "Acceleration",
      description: "Acceleration a derived from the current state.",
      category: "observable",
    },
    {
      id: "mechanical-energy",
      name: "Mechanical energy",
      description:
        "Read-only kinetic Ek=1/2 m v^2, potential Ep=1/2 k x^2 and total E; total decays when damping > 0.",
      category: "observable",
      defaultEnabled: false,
      dependsOn: ["position", "velocity"],
    },
    {
      id: "displacement-chart",
      name: "Displacement chart",
      description: "Rolling x(t) chart.",
      category: "presentation",
      dependsOn: ["position"],
    },
    {
      id: "pause",
      name: "Pause",
      description: "Pause the simulation (toggle behavior).",
      category: "behavior",
    },
    {
      id: "resume",
      name: "Resume",
      description: "Resume the simulation (toggle behavior).",
      category: "behavior",
    },
    {
      id: "reset",
      name: "Reset",
      description:
        "Reset to the initial position/velocity the object was created with, keeping current parameters.",
      category: "behavior",
    },
    {
      id: "step",
      name: "Single step",
      description: "Advance exactly one fixed time step while paused.",
      category: "behavior",
    },
  ],
  presentation: [
    {
      key: "showChart",
      type: "boolean",
      description: "Show the displacement chart (currently always shown; not persisted).",
      default: true,
    },
  ],
  notes: [
    "Objects always start paused.",
    "Only mechanical-energy changes domain output today; other capabilities are always available.",
    "Out-of-range values are rejected, not clamped.",
  ],
  adapter: springAdapter,
  build: buildSpringFromBlueprint,
}

const TRIANGLE: ObjectTypeDefinition = {
  typeId: "triangle",
  kind: "geometry",
  name: "交互式三角形",
  description: "Draggable triangle with live side lengths, interior angles and area.",
  parameters: [
    {
      key: "shape",
      type: "enum",
      options: TRIANGLE_SHAPES,
      default: "default",
      description:
        "Initial geometry preset built deterministically by Forma (never by coordinates from the model, except custom).",
    },
    num(TRIANGLE_SIDE_SPEC, "Side length", "px", { appliesWhen: 'shape = "equilateral"' }),
    num(TRIANGLE_LEG_A_SPEC, "Length of leg AB (horizontal); right angle at A", "px", {
      appliesWhen: 'shape = "right"',
    }),
    num(TRIANGLE_LEG_B_SPEC, "Length of leg AC (vertical); right angle at A", "px", {
      appliesWhen: 'shape = "right"',
    }),
    num(TRIANGLE_BASE_SPEC, "Base length AB", "px", { appliesWhen: 'shape = "isosceles"' }),
    num(TRIANGLE_HEIGHT_SPEC, "Height of apex C above the base", "px", {
      appliesWhen: 'shape = "isosceles"',
    }),
    {
      key: "vertices",
      type: "vertices",
      description:
        "Object {A:{x,y},B:{x,y},C:{x,y}} inside the 600x400 canvas (x 24..576, y 24..376).",
      appliesWhen: 'shape = "custom"',
    },
  ],
  initialConditions: [],
  capabilities: [
    {
      id: "sides",
      name: "Side lengths",
      description: "Lengths a, b, c.",
      category: "observable",
    },
    {
      id: "angles",
      name: "Interior angles",
      description: "Angles A, B, C.",
      category: "observable",
    },
    { id: "area", name: "Area", description: "Triangle area.", category: "observable" },
    {
      id: "drag-vertices",
      name: "Drag vertices",
      description: "Vertices can be dragged on the canvas.",
      category: "behavior",
    },
    {
      id: "helpers",
      name: "Helper annotations",
      description: "Side/angle labels on the canvas (toggleable at runtime).",
      category: "presentation",
    },
  ],
  presentation: [
    {
      key: "showHelpers",
      type: "boolean",
      description: 'Initial helper annotation state; defaults to whether "helpers" is enabled.',
      default: true,
    },
  ],
  notes: [
    "Shapes only set the initial vertices; dragging does not preserve constraints (e.g. equilateral).",
    "Triangles must fit the canvas; oversize values are rejected.",
  ],
  adapter: triangleAdapter,
  build: buildTriangleFromBlueprint,
}

const TCP: ObjectTypeDefinition = {
  typeId: "tcp-state-machine",
  kind: "state-machine",
  name: "TCP 状态机",
  description: "Simplified TCP connection state machine driven by events.",
  parameters: [
    {
      key: "scenario",
      type: "enum",
      options: TCP_SCENARIOS,
      default: "blank",
      description:
        "blank = CLOSED; client-handshake / server-handshake = run the domain handshake to ESTABLISHED.",
    },
  ],
  initialConditions: [],
  capabilities: [
    {
      id: "events",
      name: "Events",
      description: "Fire individual TCP events valid for the current state.",
      category: "behavior",
    },
    {
      id: "client-handshake",
      name: "Client handshake",
      description: "Composite behavior: active_open + recv_syn_ack (from CLOSED).",
      category: "behavior",
    },
    {
      id: "server-handshake",
      name: "Server handshake",
      description: "Composite behavior: passive_open + recv_syn + recv_ack (from CLOSED).",
      category: "behavior",
    },
    {
      id: "reset",
      name: "Reset",
      description: "Return to CLOSED with fresh history.",
      category: "behavior",
    },
    {
      id: "history",
      name: "History",
      description: "Log of transitions and rejected events.",
      category: "observable",
    },
  ],
  presentation: [],
  notes: ["History only contains transitions the domain actually produced."],
  adapter: tcpAdapter,
  build: buildTcpFromBlueprint,
}

const TYPES: Record<BuiltinObjectTypeId, ObjectTypeDefinition> = {
  triangle: TRIANGLE,
  "spring-oscillator": SPRING,
  "tcp-state-machine": TCP,
}

export function listObjectTypes(): ObjectTypeDefinition[] {
  return OBJECT_TYPE_IDS.map((id) => TYPES[id])
}

export function getObjectType(typeId: string): ObjectTypeDefinition | undefined {
  return (OBJECT_TYPE_IDS as readonly string[]).includes(typeId)
    ? TYPES[typeId as BuiltinObjectTypeId]
    : undefined
}

/**
 * Adapter for any restorable objectType: builtin blueprint types plus `declarative`.
 * `getObjectType` stays builtin-only so the LLM blueprint/catalog path is unchanged.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getObjectAdapter(typeId: string): ObjectAdapter<any> | undefined {
  if (typeId === "declarative") return declarativeAdapter
  return getObjectType(typeId)?.adapter
}

function describeParam(p: ParameterDefinition): string {
  const bits: string[] = [p.type === "enum" ? `one of ${p.options?.join(" | ")}` : p.type]
  if (p.unit) bits.push(p.unit)
  if (p.min !== undefined && p.max !== undefined) bits.push(`range ${p.min}..${p.max}`)
  if (p.default !== undefined) bits.push(`default ${JSON.stringify(p.default)}`)
  if (p.aliases?.length) bits.push(`alias: ${p.aliases.join(", ")}`)
  if (p.appliesWhen) bits.push(`only when ${p.appliesWhen}`)
  return `- ${p.key} (${bits.join("; ")}): ${p.description}`
}

/**
 * Generate the capability/parameter catalog for LLM prompts from the registry.
 * Never hardcode this text elsewhere: edit the type definitions instead.
 */
export function buildLlmCapabilityCatalog(): string {
  const lines: string[] = []
  for (const def of listObjectTypes()) {
    lines.push(`## objectType "${def.typeId}" - ${def.name} (kind: ${def.kind})`)
    lines.push(def.description)
    lines.push("parameters:")
    def.parameters.forEach((p) => lines.push(describeParam(p)))
    lines.push("initialConditions:")
    if (def.initialConditions.length)
      def.initialConditions.forEach((p) => lines.push(describeParam(p)))
    else lines.push("- (none)")
    lines.push("presentation:")
    if (def.presentation.length) def.presentation.forEach((p) => lines.push(describeParam(p)))
    else lines.push("- (none)")
    lines.push("capabilities (use these ids only):")
    for (const cap of def.capabilities) {
      const extras = [
        cap.category,
        `default ${cap.defaultEnabled === false ? "off" : "on"}`,
        cap.dependsOn?.length ? `requires ${cap.dependsOn.join(", ")}` : "",
      ].filter(Boolean)
      lines.push(`- ${cap.id} [${extras.join("; ")}]: ${cap.description}`)
    }
    if (def.notes.length) {
      lines.push("notes:")
      def.notes.forEach((note) => lines.push(`- ${note}`))
    }
    lines.push("")
  }
  return lines.join("\n").trimEnd()
}

import {
  OBJECT_SCHEMA_VERSION,
  type ObjectDescriptor,
  type ObjectPatch,
  type PatchResult,
} from "@/core/object/descriptor"
import { deg, fmt } from "@/shared/lib/format"
import {
  createTriangleState,
  resetTriangle,
  setShowHelpers,
  type Point2,
  type TriangleState,
  type VertexId,
} from "./model"

const PROPERTY_DEFS = [
  { key: "sideA", label: "边 a (BC)", type: "number" as const, unit: "px" },
  { key: "sideB", label: "边 b (AC)", type: "number" as const, unit: "px" },
  { key: "sideC", label: "边 c (AB)", type: "number" as const, unit: "px" },
  { key: "angleA", label: "∠A", type: "string" as const },
  { key: "angleB", label: "∠B", type: "string" as const },
  { key: "angleC", label: "∠C", type: "string" as const },
  { key: "area", label: "面积", type: "number" as const, unit: "px²" },
  { key: "showHelpers", label: "辅助标注", type: "boolean" as const, writable: true },
]

export function describeTriangle(state: TriangleState): ObjectDescriptor {
  return {
    schemaVersion: OBJECT_SCHEMA_VERSION,
    id: "triangle-demo",
    name: "交互式三角形",
    kind: "geometry",
    summary: "三点构成的几何对象，拖动顶点时边长、内角与面积同步更新。",
    structure: {
      vertices: cloneVertices(state.vertices),
    },
    propertyDefs: PROPERTY_DEFS,
    properties: {
      sideA: round2(state.sides.a),
      sideB: round2(state.sides.b),
      sideC: round2(state.sides.c),
      angleA: deg(state.angles.A),
      angleB: deg(state.angles.B),
      angleC: deg(state.angles.C),
      area: round2(state.area),
      showHelpers: state.showHelpers,
    },
    state: {
      vertices: cloneVertices(state.vertices),
      showHelpers: state.showHelpers,
    },
    behaviors: [
      {
        id: "toggleHelpers",
        label: state.showHelpers ? "隐藏辅助标注" : "显示辅助标注",
      },
      { id: "reset", label: "重置三角形" },
    ],
  }
}

export function hydrateTriangle(descriptor: ObjectDescriptor): TriangleState {
  const state = descriptor.state
  const vertices = (state.vertices as Record<VertexId, Point2> | undefined) ?? {
    A: { x: 160, y: 320 },
    B: { x: 460, y: 320 },
    C: { x: 300, y: 90 },
  }
  const showHelpers =
    typeof state.showHelpers === "boolean"
      ? state.showHelpers
      : Boolean(descriptor.properties.showHelpers)
  return createTriangleState(cloneVertices(vertices), showHelpers)
}

export function applyTrianglePatch(
  state: TriangleState,
  patch: ObjectPatch,
): PatchResult<TriangleState> {
  if (patch.op === "setProperty") {
    if (patch.key === "showHelpers" && typeof patch.value === "boolean") {
      return {
        ok: true,
        message: `showHelpers = ${patch.value}`,
        state: setShowHelpers(state, patch.value),
      }
    }
    return {
      ok: false,
      message: `property ${patch.key} is not writable`,
      state,
    }
  }

  if (patch.behaviorId === "toggleHelpers") {
    return {
      ok: true,
      message: "toggled helpers",
      state: setShowHelpers(state, !state.showHelpers),
    }
  }
  if (patch.behaviorId === "reset") {
    return { ok: true, message: "reset", state: resetTriangle() }
  }

  return { ok: false, message: `unknown behavior ${patch.behaviorId}`, state }
}

function cloneVertices(vertices: Record<VertexId, Point2>): Record<VertexId, Point2> {
  return {
    A: { ...vertices.A },
    B: { ...vertices.B },
    C: { ...vertices.C },
  }
}

function round2(n: number): number {
  return Number(fmt(n, 2))
}

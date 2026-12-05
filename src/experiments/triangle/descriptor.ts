import { assertProjectionAgreement } from "@/core/object/authority"
import {
  OBJECT_SCHEMA_VERSION,
  type ObjectDescriptor,
  type ObjectIdentity,
  type ObjectPatch,
  type PatchResult,
} from "@/core/object/descriptor"
import { validatePatch } from "@/core/object/patch"
import {
  formatIssues,
  isFiniteNumber,
  isRecord,
  type ValidationIssue,
  type ValidationResult,
} from "@/core/object/validate"
import { deg, fmt } from "@/shared/lib/format"
import {
  createTriangleState,
  resetTriangle,
  setShowHelpers,
  type Point2,
  type TriangleState,
  type VertexId,
} from "./model"

export const TRIANGLE_PROPERTY_DEFS = [
  { key: "sideA", label: "边 a (BC)", type: "number" as const, unit: "px" },
  { key: "sideB", label: "边 b (AC)", type: "number" as const, unit: "px" },
  { key: "sideC", label: "边 c (AB)", type: "number" as const, unit: "px" },
  { key: "angleA", label: "∠A", type: "string" as const },
  { key: "angleB", label: "∠B", type: "string" as const },
  { key: "angleC", label: "∠C", type: "string" as const },
  { key: "area", label: "面积", type: "number" as const, unit: "px²" },
  { key: "showHelpers", label: "辅助标注", type: "boolean" as const, writable: true },
]

const VERTICES: VertexId[] = ["A", "B", "C"]

export const TRIANGLE_DEMO_IDENTITY = {
  id: "triangle-demo",
  name: "交互式三角形",
  summary: "三点构成的几何对象，拖动顶点时边长、内角与面积同步更新。",
}

export function describeTriangle(
  state: TriangleState,
  identity?: ObjectIdentity,
): ObjectDescriptor {
  return {
    schemaVersion: OBJECT_SCHEMA_VERSION,
    id: identity?.id ?? TRIANGLE_DEMO_IDENTITY.id,
    objectType: "triangle",
    name: identity?.name ?? TRIANGLE_DEMO_IDENTITY.name,
    kind: "geometry",
    summary: identity?.summary ?? TRIANGLE_DEMO_IDENTITY.summary,
    structure: {
      vertices: cloneVertices(state.vertices),
    },
    propertyDefs: TRIANGLE_PROPERTY_DEFS,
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

export function validateTriangleDomain(descriptor: ObjectDescriptor): ValidationResult {
  const issues: ValidationIssue[] = []
  const vertices = parseVertices(descriptor.state.vertices, issues)
  if (!vertices) {
    return { ok: false, issues }
  }

  for (const id of VERTICES) {
    const point = vertices[id]
    if (!isFiniteNumber(point.x) || !isFiniteNumber(point.y)) {
      issues.push({
        code: "non_finite",
        path: `state.vertices.${id}`,
        message: "vertex coordinates must be finite numbers",
      })
    }
  }

  if (typeof descriptor.state.showHelpers !== "boolean") {
    issues.push({
      code: "invalid_type",
      path: "state.showHelpers",
      message: "showHelpers must be boolean",
    })
  }

  // Collinear / zero-area triangles are legal degenerate geometry.
  // Reject only indistinguishable coincident vertices that break interaction.
  if (issues.length === 0) {
    const { A, B, C } = vertices
    if (samePoint(A, B) || samePoint(B, C) || samePoint(A, C)) {
      issues.push({
        code: "domain_invalid",
        path: "state.vertices",
        message: "vertices must be pairwise distinct",
        hint: "zero-area collinear triangles are allowed; coincident vertices are not",
      })
    }
  }

  if (issues.length) return { ok: false, issues }

  const candidate = createTriangleState(vertices, descriptor.state.showHelpers as boolean)
  const projected = describeTriangle(candidate)
  const agreement = assertProjectionAgreement({
    projected,
    incomingProperties: descriptor.properties,
    authoritativeKeys: ["showHelpers"],
    derivedNumberKeys: ["sideA", "sideB", "sideC", "area"],
    epsilon: 0.05,
  })
  return agreement
}

export function materializeTriangle(descriptor: ObjectDescriptor): TriangleState {
  const vertices = descriptor.state.vertices as Record<VertexId, Point2>
  return createTriangleState(cloneVertices(vertices), descriptor.state.showHelpers as boolean)
}

/** @deprecated Prefer restore via adapter; kept for tests that already validated. */
export function hydrateTriangle(descriptor: ObjectDescriptor): TriangleState {
  const domain = validateTriangleDomain(descriptor)
  if (!domain.ok) {
    throw new Error(formatIssues(domain.issues))
  }
  return materializeTriangle(descriptor)
}

export function applyTrianglePatch(
  state: TriangleState,
  patch: ObjectPatch,
): PatchResult<TriangleState> {
  const current = describeTriangle(state)
  const gate = validatePatch(current, patch)
  if (!gate.ok) {
    return { ok: false, message: gate.message, state }
  }

  if (patch.op === "setProperty") {
    if (patch.key === "showHelpers" && typeof patch.value === "boolean") {
      return {
        ok: true,
        message: `showHelpers = ${patch.value}`,
        state: setShowHelpers(state, patch.value),
      }
    }
    return { ok: false, message: `property ${patch.key} is not writable`, state }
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

function parseVertices(value: unknown, issues: ValidationIssue[]): Record<VertexId, Point2> | null {
  if (!isRecord(value)) {
    issues.push({
      code: "invalid_type",
      path: "state.vertices",
      message: "vertices must be an object",
    })
    return null
  }
  const result = {} as Record<VertexId, Point2>
  for (const id of VERTICES) {
    const point = value[id]
    if (!isRecord(point)) {
      issues.push({
        code: "invalid_type",
        path: `state.vertices.${id}`,
        message: "vertex must be an object with x,y",
      })
      continue
    }
    result[id] = { x: point.x as number, y: point.y as number }
  }
  return issues.length ? null : result
}

function samePoint(a: Point2, b: Point2): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) < 1e-9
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

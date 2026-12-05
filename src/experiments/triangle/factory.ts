import type { ObjectBlueprint } from "@/core/object/blueprint"
import {
  isRecord,
  readBooleanField,
  readEnumField,
  readNumberField,
  rejectUnknownKeys,
  type BuildStateResult,
  type NumberFieldSpec,
} from "@/core/object/blueprint-fields"
import type { ValidationIssue } from "@/core/object/validate"
import {
  createTriangleState,
  resetTriangle,
  type Point2,
  type TriangleState,
  type VertexId,
} from "./model"

export const TRIANGLE_SHAPES = ["default", "equilateral", "right", "isosceles", "custom"] as const
export type TriangleShape = (typeof TRIANGLE_SHAPES)[number]

/** Canvas is 600x400; vertices must stay inside the drag bounds used by moveVertex. */
export const TRIANGLE_BOUNDS = { minX: 24, minY: 24, maxX: 576, maxY: 376 }
const CENTER: Point2 = { x: 300, y: 200 }

export const TRIANGLE_SIDE_SPEC: NumberFieldSpec = { key: "side", default: 200, min: 20, max: 400 }
export const TRIANGLE_LEG_A_SPEC: NumberFieldSpec = {
  key: "legA",
  aliases: ["a"],
  default: 200,
  min: 20,
  max: 550,
}
export const TRIANGLE_LEG_B_SPEC: NumberFieldSpec = {
  key: "legB",
  aliases: ["b"],
  default: 150,
  min: 20,
  max: 350,
}
export const TRIANGLE_BASE_SPEC: NumberFieldSpec = { key: "base", default: 240, min: 20, max: 550 }
export const TRIANGLE_HEIGHT_SPEC: NumberFieldSpec = {
  key: "height",
  default: 200,
  min: 20,
  max: 350,
}

/** Parameters each shape accepts (besides `shape`). */
export const TRIANGLE_SHAPE_PARAMS: Record<TriangleShape, string[]> = {
  default: [],
  equilateral: ["side"],
  right: ["legA", "a", "legB", "b"],
  isosceles: ["base", "height"],
  custom: ["vertices"],
}

/** Axis-aligned box of the given size centred in the canvas; returns top-left origin. */
function centredOrigin(width: number, height: number): Point2 {
  return { x: CENTER.x - width / 2, y: CENTER.y - height / 2 }
}

function clone(points: Record<VertexId, Point2>): Record<VertexId, Point2> {
  return { A: { ...points.A }, B: { ...points.B }, C: { ...points.C } }
}

function inBounds(p: Point2): boolean {
  const b = TRIANGLE_BOUNDS
  return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY
}

/**
 * Deterministic geometry constructors (never LLM-supplied coordinates, except `custom`).
 * Y grows downward; A bottom-left, B bottom-right, C apex, matching the demo layout.
 */
export function equilateralVertices(side: number): Record<VertexId, Point2> {
  const h = (side * Math.sqrt(3)) / 2
  const o = centredOrigin(side, h)
  return {
    A: { x: o.x, y: o.y + h },
    B: { x: o.x + side, y: o.y + h },
    C: { x: o.x + side / 2, y: o.y },
  }
}

/** Right angle at A: AB is horizontal (length legA), AC is vertical (length legB). */
export function rightVertices(legA: number, legB: number): Record<VertexId, Point2> {
  const o = centredOrigin(legA, legB)
  const A = { x: o.x, y: o.y + legB }
  return { A, B: { x: A.x + legA, y: A.y }, C: { x: A.x, y: A.y - legB } }
}

/** Base AB horizontal, apex C above the midpoint. */
export function isoscelesVertices(base: number, height: number): Record<VertexId, Point2> {
  const o = centredOrigin(base, height)
  return {
    A: { x: o.x, y: o.y + height },
    B: { x: o.x + base, y: o.y + height },
    C: { x: o.x + base / 2, y: o.y },
  }
}

export function buildTriangleFromBlueprint(
  blueprint: ObjectBlueprint,
  capabilities: string[],
): BuildStateResult<TriangleState> {
  const issues: ValidationIssue[] = []
  const assumptions: string[] = []
  const params = blueprint.parameters

  const shape = readEnumField(params, "shape", TRIANGLE_SHAPES, "default", "parameters", issues)
  rejectUnknownKeys(
    params,
    ["shape", ...(TRIANGLE_SHAPE_PARAMS[shape] ?? [])],
    "parameters",
    issues,
    (key) =>
      ["side", "legA", "legB", "a", "b", "base", "height", "vertices"].includes(key)
        ? `"${key}" is not used by shape "${shape}"`
        : undefined,
  )
  rejectUnknownKeys(blueprint.initialConditions, [], "initialConditions", issues)
  rejectUnknownKeys(blueprint.presentation, ["showHelpers"], "presentation", issues)

  const showHelpers = readBooleanField(
    blueprint.presentation,
    "showHelpers",
    capabilities.includes("helpers"),
    "presentation",
    issues,
  )

  let vertices: Record<VertexId, Point2> | null = null
  if (shape === "default") {
    vertices = clone(resetTriangle().vertices)
  } else if (shape === "equilateral") {
    const side = readNumberField(params, TRIANGLE_SIDE_SPEC, "parameters", issues)
    vertices = equilateralVertices(side)
  } else if (shape === "right") {
    const legA = readNumberField(params, TRIANGLE_LEG_A_SPEC, "parameters", issues)
    const legB = readNumberField(params, TRIANGLE_LEG_B_SPEC, "parameters", issues)
    vertices = rightVertices(legA, legB)
  } else if (shape === "isosceles") {
    const base = readNumberField(params, TRIANGLE_BASE_SPEC, "parameters", issues)
    const height = readNumberField(params, TRIANGLE_HEIGHT_SPEC, "parameters", issues)
    vertices = isoscelesVertices(base, height)
  } else {
    vertices = parseCustomVertices(params.vertices, issues)
  }

  if (vertices && !issues.length) {
    for (const id of ["A", "B", "C"] as VertexId[]) {
      if (!inBounds(vertices[id])) {
        issues.push({
          code: "out_of_range",
          path: shape === "custom" ? `parameters.vertices.${id}` : "parameters",
          message: `triangle does not fit the canvas (vertex ${id} outside ${JSON.stringify(TRIANGLE_BOUNDS)})`,
          hint: "reduce the size or choose coordinates inside the canvas",
        })
        break
      }
    }
  }

  if (vertices && !issues.length) {
    const { A, B, C } = vertices
    const same = (p: Point2, q: Point2) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-9
    if (same(A, B) || same(B, C) || same(A, C)) {
      issues.push({
        code: "domain_invalid",
        path: "parameters.vertices",
        message: "vertices must be pairwise distinct",
      })
    }
  }

  if (issues.length || !vertices) return { ok: false, issues }

  assumptions.push(`shape "${shape}" only sets the initial vertices`)
  assumptions.push("dragging vertices does not preserve shape constraints (e.g. equilateral)")
  if (shape === "default") assumptions.push("no size given; using the default demo triangle")
  if (blueprint.presentation?.showHelpers === undefined) {
    assumptions.push(`showHelpers = ${showHelpers} (from "helpers" capability)`)
  }

  return { ok: true, state: createTriangleState(vertices, showHelpers), assumptions }
}

function parseCustomVertices(
  value: unknown,
  issues: ValidationIssue[],
): Record<VertexId, Point2> | null {
  if (value === undefined) {
    issues.push({
      code: "missing_field",
      path: "parameters.vertices",
      message: 'shape "custom" requires vertices {A,B,C} each with finite x,y',
    })
    return null
  }
  if (!isRecord(value)) {
    issues.push({ code: "invalid_type", path: "parameters.vertices", message: "must be an object" })
    return null
  }
  rejectUnknownKeys(value, ["A", "B", "C"], "parameters.vertices", issues)
  const out = {} as Record<VertexId, Point2>
  for (const id of ["A", "B", "C"] as VertexId[]) {
    const point = value[id]
    const path = `parameters.vertices.${id}`
    if (!isRecord(point)) {
      issues.push({ code: "invalid_type", path, message: "vertex must be an object with x,y" })
      continue
    }
    rejectUnknownKeys(point, ["x", "y"], path, issues)
    if (typeof point.x !== "number" || !Number.isFinite(point.x)) {
      issues.push({ code: "non_finite", path: `${path}.x`, message: "x must be a finite number" })
      continue
    }
    if (typeof point.y !== "number" || !Number.isFinite(point.y)) {
      issues.push({ code: "non_finite", path: `${path}.y`, message: "y must be a finite number" })
      continue
    }
    out[id] = { x: point.x, y: point.y }
  }
  return issues.length ? null : out
}

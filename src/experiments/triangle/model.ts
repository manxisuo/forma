import type { InteractiveObject, PropertyRow } from "@/core/object/types"
import { dist, round } from "@/shared/lib/math"
import { deg, fmt } from "@/shared/lib/format"

export type VertexId = "A" | "B" | "C"

export interface Point2 {
  x: number
  y: number
}

export interface TriangleStructure {
  vertices: Record<VertexId, Point2>
}

export interface TriangleState {
  vertices: Record<VertexId, Point2>
  sides: { a: number; b: number; c: number }
  angles: { A: number | null; B: number | null; C: number | null }
  area: number
  showHelpers: boolean
}

export type TriangleSnapshot = InteractiveObject<TriangleStructure, TriangleState>

const DEFAULT_VERTICES: Record<VertexId, Point2> = {
  A: { x: 160, y: 320 },
  B: { x: 460, y: 320 },
  C: { x: 300, y: 90 },
}

export function createTriangleState(
  vertices: Record<VertexId, Point2> = DEFAULT_VERTICES,
  showHelpers = true,
): TriangleState {
  return deriveTriangle(vertices, showHelpers)
}

export function resetTriangle(): TriangleState {
  return createTriangleState(
    {
      A: { ...DEFAULT_VERTICES.A },
      B: { ...DEFAULT_VERTICES.B },
      C: { ...DEFAULT_VERTICES.C },
    },
    true,
  )
}

export function moveVertex(
  state: TriangleState,
  id: VertexId,
  point: Point2,
  bounds = { minX: 24, minY: 24, maxX: 576, maxY: 376 },
): TriangleState {
  const next = {
    ...state.vertices,
    [id]: {
      x: Math.min(bounds.maxX, Math.max(bounds.minX, point.x)),
      y: Math.min(bounds.maxY, Math.max(bounds.minY, point.y)),
    },
  }
  return deriveTriangle(next, state.showHelpers)
}

export function setShowHelpers(state: TriangleState, showHelpers: boolean): TriangleState {
  return { ...state, showHelpers }
}

export function toTriangleObject(state: TriangleState): TriangleSnapshot {
  return {
    id: "triangle-demo",
    name: "交互式三角形",
    kind: "geometry",
    summary: "三点构成的几何对象，拖动顶点时边长、内角与面积同步更新。",
    structure: {
      vertices: {
        A: { ...state.vertices.A },
        B: { ...state.vertices.B },
        C: { ...state.vertices.C },
      },
    },
    properties: {
      sideA: round(state.sides.a, 2),
      sideB: round(state.sides.b, 2),
      sideC: round(state.sides.c, 2),
      area: round(state.area, 2),
      showHelpers: state.showHelpers,
    },
    state,
  }
}

export function trianglePropertyRows(state: TriangleState): PropertyRow[] {
  return [
    { label: "边 a (BC)", value: fmt(state.sides.a), unit: "px" },
    { label: "边 b (AC)", value: fmt(state.sides.b), unit: "px" },
    { label: "边 c (AB)", value: fmt(state.sides.c), unit: "px" },
    { label: "∠A", value: deg(state.angles.A) },
    { label: "∠B", value: deg(state.angles.B) },
    { label: "∠C", value: deg(state.angles.C) },
    { label: "面积", value: fmt(state.area), unit: "px²" },
  ]
}

function deriveTriangle(vertices: Record<VertexId, Point2>, showHelpers: boolean): TriangleState {
  const { A, B, C } = vertices
  const a = dist(B, C)
  const b = dist(A, C)
  const c = dist(A, B)
  const area = Math.abs((A.x * (B.y - C.y) + B.x * (C.y - A.y) + C.x * (A.y - B.y)) / 2)

  return {
    vertices: {
      A: { ...A },
      B: { ...B },
      C: { ...C },
    },
    sides: { a, b, c },
    angles: {
      A: interiorAngle(B, A, C),
      B: interiorAngle(A, B, C),
      C: interiorAngle(A, C, B),
    },
    area,
    showHelpers,
  }
}

function interiorAngle(p1: Point2, vertex: Point2, p2: Point2): number | null {
  const v1x = p1.x - vertex.x
  const v1y = p1.y - vertex.y
  const v2x = p2.x - vertex.x
  const v2y = p2.y - vertex.y
  const n1 = Math.hypot(v1x, v1y)
  const n2 = Math.hypot(v2x, v2y)
  if (n1 < 1e-9 || n2 < 1e-9) return null
  const cos = (v1x * v2x + v1y * v2y) / (n1 * n2)
  return Math.acos(Math.min(1, Math.max(-1, cos)))
}

export function sideMidpoint(a: Point2, b: Point2): Point2 {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

export function angleLabelOffset(vertex: Point2, p1: Point2, p2: Point2, distPx = 28): Point2 {
  const a1 = Math.atan2(p1.y - vertex.y, p1.x - vertex.x)
  const a2 = Math.atan2(p2.y - vertex.y, p2.x - vertex.x)
  let mid = (a1 + a2) / 2
  let delta = a2 - a1
  while (delta > Math.PI) delta -= Math.PI * 2
  while (delta < -Math.PI) delta += Math.PI * 2
  mid = a1 + delta / 2
  return {
    x: vertex.x + Math.cos(mid) * distPx,
    y: vertex.y + Math.sin(mid) * distPx,
  }
}

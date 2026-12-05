import type { Expr } from "../types"

export const SVG_ELEMENTS = [
  "svg",
  "g",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "path",
  "text",
  "tspan",
] as const
export type SvgElementType = (typeof SVG_ELEMENTS)[number]

export type SvgAttrValue = string | number | boolean

/**
 * Declarative scene graph node. Pure data: no markup strings, no handlers.
 * `bindings` keys are attribute names, or `style.<prop>` for style properties.
 */
export interface SvgNode {
  type: SvgElementType
  attrs?: Record<string, SvgAttrValue>
  style?: Record<string, string | number>
  bindings?: Record<string, Expr>
  /** Node is rendered only when this evaluates to true. */
  when?: Expr
  /** Click handler: an event id (declared event or system event). */
  on?: { click?: string }
  children?: SvgNode[]
  /** Text content (text / tspan only). */
  text?: Expr | string
}

/** Scene node after bindings are resolved against an environment. Safe to render. */
export interface BoundSvgNode {
  key: string
  type: SvgElementType
  attrs: Record<string, string>
  style: Record<string, string>
  text?: string
  click?: string
  children: BoundSvgNode[]
}

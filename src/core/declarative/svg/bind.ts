import { evalExpr, type Env } from "../expression"
import type { Expr, Value } from "../types"
import { isSafeStringValue } from "./validate"
import type { BoundSvgNode, SvgNode } from "./types"

export interface BindResult {
  tree: BoundSvgNode | null
  /** Non-fatal binding problems (failed expressions, rejected values). */
  errors: string[]
}

function isExpr(value: unknown): value is Expr {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { op?: unknown }).op === "string"
  )
}

function toText(value: Value): string {
  return typeof value === "number" ? String(Math.round(value * 1000) / 1000) : String(value)
}

/**
 * Resolve a validated scene against an environment. Output contains only plain strings and
 * whitelisted structure, and every dynamic value is re-checked for unsafe content.
 * A failing binding keeps the node's static value and is reported in `errors`.
 */
export function bindScene(scene: SvgNode, env: Env): BindResult {
  const errors: string[] = []
  const tree = bindNode(scene, env, "0", errors)
  return { tree, errors }
}

function bindNode(node: SvgNode, env: Env, key: string, errors: string[]): BoundSvgNode | null {
  if (node.when) {
    const gate = evalExpr(node.when, env)
    if (!gate.ok) {
      errors.push(`${key}.when: ${gate.error}`)
      return null
    }
    if (gate.value !== true) return null
  }

  const attrs: Record<string, string> = {}
  const style: Record<string, string> = {}

  for (const [name, value] of Object.entries(node.attrs ?? {})) {
    const text = toText(value)
    if (isSafeStringValue(text)) attrs[name] = text
  }
  for (const [name, value] of Object.entries(node.style ?? {})) {
    const text = toText(value)
    if (isSafeStringValue(text)) style[name] = text
  }

  for (const [name, expr] of Object.entries(node.bindings ?? {})) {
    const result = evalExpr(expr, env)
    if (!result.ok) {
      errors.push(`${key}.bindings.${name}: ${result.error}`)
      continue
    }
    const text = toText(result.value)
    if (!isSafeStringValue(text)) {
      errors.push(`${key}.bindings.${name}: value rejected`)
      continue
    }
    if (name.startsWith("style.")) style[name.slice(6)] = text
    else attrs[name] = text
  }

  let text: string | undefined
  if (node.text !== undefined) {
    if (isExpr(node.text)) {
      const result = evalExpr(node.text, env)
      if (result.ok) text = toText(result.value)
      else errors.push(`${key}.text: ${result.error}`)
    } else {
      text = node.text
    }
    if (text !== undefined && text.length > 200) text = text.slice(0, 200)
  }

  const children: BoundSvgNode[] = []
  ;(node.children ?? []).forEach((child, index) => {
    const bound = bindNode(child, env, `${key}.${index}`, errors)
    if (bound) children.push(bound)
  })

  return {
    key,
    type: node.type,
    attrs,
    style,
    ...(text !== undefined ? { text } : {}),
    ...(node.on?.click ? { click: node.on.click } : {}),
    children,
  }
}

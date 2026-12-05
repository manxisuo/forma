import type { ValidationIssue } from "@/core/object/validate"
import { validateExpr } from "../expression"
import { LIMITS, SYSTEM_EVENTS } from "../limits"
import { SVG_ELEMENTS } from "./types"

/** Presentation attributes a scene may set (statically or via bindings). */
export const SVG_ATTRS = [
  "x",
  "y",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x1",
  "y1",
  "x2",
  "y2",
  "dx",
  "dy",
  "width",
  "height",
  "points",
  "d",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "stroke-dashoffset",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
  "transform",
  "viewBox",
  "preserveAspectRatio",
  "font-size",
  "font-family",
  "font-weight",
  "text-anchor",
  "dominant-baseline",
] as const

/** CSS properties allowed in `style` / `style.<prop>` bindings. */
export const SVG_STYLE_PROPS = [
  "fill",
  "stroke",
  "stroke-width",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
  "font-size",
  "font-weight",
  "font-family",
  "text-anchor",
  "transition",
] as const

const ATTR_SET: ReadonlySet<string> = new Set(SVG_ATTRS)
const STYLE_SET: ReadonlySet<string> = new Set(SVG_STYLE_PROPS)
const ELEMENT_SET: ReadonlySet<string> = new Set(SVG_ELEMENTS)
const CONTAINERS: ReadonlySet<string> = new Set(["svg", "g", "text"])
const TEXT_ELEMENTS: ReadonlySet<string> = new Set(["text", "tspan"])
const NODE_KEYS = new Set(["type", "attrs", "style", "bindings", "when", "on", "children", "text"])

const UNSAFE_VALUE = /javascript:|vbscript:|data:|url\s*\(|expression\s*\(|@import|[<>\\]|\/\*/i

export function isSafeStringValue(value: string): boolean {
  return value.length <= LIMITS.maxStringLength && !UNSAFE_VALUE.test(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export interface SceneScope {
  /** Names usable in expressions. */
  names: ReadonlySet<string>
  /** Event ids a click handler may target (declared + system events). */
  eventIds: ReadonlySet<string>
}

/**
 * Validate an untrusted scene tree: element/attribute whitelist, no script-capable content,
 * every expression valid in scope, click targets resolvable, node/depth limits.
 */
export function validateScene(
  scene: unknown,
  path: string,
  scope: SceneScope,
  issues: ValidationIssue[],
): void {
  const state = { nodes: 0, reportedLimit: false }
  if (!isRecord(scene) || scene.type !== "svg") {
    issues.push({ code: "invalid_type", path, message: 'scene root must be an "svg" node' })
    return
  }
  walk(scene, path, 1, scope, issues, state)
}

function walk(
  node: unknown,
  path: string,
  depth: number,
  scope: SceneScope,
  issues: ValidationIssue[],
  state: { nodes: number; reportedLimit: boolean },
): void {
  if (state.reportedLimit) return
  if (depth > LIMITS.maxSvgDepth) {
    state.reportedLimit = true
    issues.push({
      code: "limit_exceeded",
      path,
      message: `scene deeper than ${LIMITS.maxSvgDepth}`,
    })
    return
  }
  state.nodes += 1
  if (state.nodes > LIMITS.maxSvgNodes) {
    state.reportedLimit = true
    issues.push({
      code: "limit_exceeded",
      path,
      message: `scene has more than ${LIMITS.maxSvgNodes} nodes`,
    })
    return
  }

  if (!isRecord(node)) {
    issues.push({ code: "invalid_type", path, message: "scene node must be an object" })
    return
  }

  for (const key of Object.keys(node)) {
    if (!NODE_KEYS.has(key)) {
      issues.push({
        code: key.toLowerCase().startsWith("on") ? "unsafe_content" : "unknown_field",
        path: `${path}.${key}`,
        message: `unknown scene node field "${key}"`,
        hint: "event handlers are not allowed; use `on.click` with an event id",
      })
    }
  }

  const type = node.type
  if (typeof type !== "string" || !ELEMENT_SET.has(type)) {
    issues.push({
      code: "unsafe_content",
      path: `${path}.type`,
      message: `element ${JSON.stringify(type)} is not allowed`,
      hint: `allowed: ${SVG_ELEMENTS.join(", ")}`,
    })
    return
  }
  if (type === "svg" && depth > 1) {
    issues.push({
      code: "unsafe_content",
      path: `${path}.type`,
      message: "nested svg is not allowed",
    })
  }

  if (node.attrs !== undefined) {
    if (!isRecord(node.attrs)) {
      issues.push({ code: "invalid_type", path: `${path}.attrs`, message: "must be an object" })
    } else {
      const entries = Object.entries(node.attrs)
      if (entries.length > LIMITS.maxSvgAttrsPerNode) {
        issues.push({
          code: "limit_exceeded",
          path: `${path}.attrs`,
          message: `more than ${LIMITS.maxSvgAttrsPerNode} attributes`,
        })
      }
      for (const [name, value] of entries)
        validateAttr(name, value, `${path}.attrs.${name}`, issues)
    }
  }

  if (node.style !== undefined) {
    if (!isRecord(node.style)) {
      issues.push({ code: "invalid_type", path: `${path}.style`, message: "must be an object" })
    } else {
      for (const [name, value] of Object.entries(node.style)) {
        validateStyle(name, value, `${path}.style.${name}`, issues)
      }
    }
  }

  if (node.bindings !== undefined) {
    if (!isRecord(node.bindings)) {
      issues.push({ code: "invalid_type", path: `${path}.bindings`, message: "must be an object" })
    } else {
      for (const [name, expr] of Object.entries(node.bindings)) {
        const bindingPath = `${path}.bindings.${name}`
        if (name.startsWith("style.")) {
          if (!STYLE_SET.has(name.slice(6))) {
            issues.push({
              code: "unknown_field",
              path: bindingPath,
              message: `style property "${name.slice(6)}" is not allowed`,
            })
          }
        } else if (!ATTR_SET.has(name)) {
          issues.push({
            code: isForbiddenAttrName(name) ? "unsafe_content" : "unknown_field",
            path: bindingPath,
            message: `attribute "${name}" is not allowed`,
          })
        }
        validateExpr(expr, bindingPath, scope.names, issues)
      }
    }
  }

  if (node.when !== undefined) validateExpr(node.when, `${path}.when`, scope.names, issues)

  if (node.on !== undefined) {
    if (!isRecord(node.on)) {
      issues.push({ code: "invalid_type", path: `${path}.on`, message: "must be an object" })
    } else {
      for (const key of Object.keys(node.on)) {
        if (key !== "click") {
          issues.push({
            code: "unsafe_content",
            path: `${path}.on.${key}`,
            message: `only "click" handlers are supported`,
          })
        }
      }
      const click = node.on.click
      if (click !== undefined) {
        if (typeof click !== "string" || !scope.eventIds.has(click)) {
          issues.push({
            code: "unknown_reference",
            path: `${path}.on.click`,
            message: `click target ${JSON.stringify(click)} is not a declared event`,
            hint: `declared events or system events (${SYSTEM_EVENTS.join(", ")})`,
          })
        }
      }
    }
  }

  if (node.text !== undefined) {
    if (!TEXT_ELEMENTS.has(type)) {
      issues.push({
        code: "invalid_type",
        path: `${path}.text`,
        message: "text is only allowed on text / tspan",
      })
    } else if (typeof node.text === "string") {
      if (!isSafeStringValue(node.text)) {
        issues.push({
          code: "unsafe_content",
          path: `${path}.text`,
          message: "text is too long or contains unsafe content",
        })
      }
    } else {
      validateExpr(node.text, `${path}.text`, scope.names, issues)
    }
  }

  if (node.children !== undefined) {
    if (!Array.isArray(node.children)) {
      issues.push({ code: "invalid_type", path: `${path}.children`, message: "must be an array" })
    } else if (!CONTAINERS.has(type)) {
      issues.push({
        code: "invalid_type",
        path: `${path}.children`,
        message: `${type} cannot have children`,
      })
    } else {
      node.children.forEach((child, index) => {
        const childPath = `${path}.children[${index}]`
        if (type === "text" && !(isRecord(child) && child.type === "tspan")) {
          issues.push({
            code: "invalid_type",
            path: childPath,
            message: "text may only contain tspan children",
          })
        }
        walk(child, childPath, depth + 1, scope, issues, state)
      })
    }
  }
}

function isForbiddenAttrName(name: string): boolean {
  const lower = name.toLowerCase()
  return lower.startsWith("on") || lower.includes("href") || lower === "style"
}

function validateAttr(name: string, value: unknown, path: string, issues: ValidationIssue[]): void {
  if (!ATTR_SET.has(name)) {
    issues.push({
      code: isForbiddenAttrName(name) ? "unsafe_content" : "unknown_field",
      path,
      message: `attribute "${name}" is not allowed`,
      hint: isForbiddenAttrName(name)
        ? "event handlers, hrefs and raw style strings are not allowed"
        : `allowed: ${SVG_ATTRS.join(", ")}`,
    })
    return
  }
  validateScalar(value, path, issues)
}

function validateStyle(
  name: string,
  value: unknown,
  path: string,
  issues: ValidationIssue[],
): void {
  if (!STYLE_SET.has(name)) {
    issues.push({
      code: "unknown_field",
      path,
      message: `style property "${name}" is not allowed`,
      hint: `allowed: ${SVG_STYLE_PROPS.join(", ")}`,
    })
    return
  }
  if (typeof value === "boolean") {
    issues.push({ code: "invalid_type", path, message: "style values must be string or number" })
    return
  }
  validateScalar(value, path, issues)
}

function validateScalar(value: unknown, path: string, issues: ValidationIssue[]): void {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      issues.push({ code: "non_finite", path, message: "must be finite" })
    }
  } else if (typeof value === "string") {
    if (!isSafeStringValue(value)) {
      issues.push({
        code: "unsafe_content",
        path,
        message: "value is too long or contains forbidden content (urls, scripts, markup)",
      })
    }
  } else if (typeof value !== "boolean") {
    issues.push({ code: "invalid_type", path, message: "must be string, number or boolean" })
  }
}

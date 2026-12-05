import { describe, expect, it } from "vitest"
import { TRAFFIC_LIGHT_DEFINITION } from "@/fixtures/declarative/traffic-light"
import { buildDeclarativeCatalog } from "./catalog"
import { LIMITS } from "./limits"
import { bindScene } from "./svg/bind"
import type { SvgNode } from "./svg/types"
import { c, makeDefinition, v } from "./test-helpers"
import type { DeclarativeObjectDefinition } from "./types"
import { validateDefinition } from "./validate"

function codes(input: unknown): string[] {
  const result = validateDefinition(input)
  return result.ok ? [] : result.issues.map((issue) => issue.code)
}

function paths(input: unknown): string[] {
  const result = validateDefinition(input)
  return result.ok ? [] : result.issues.map((issue) => issue.path)
}

const sceneOf = (children: unknown[]): DeclarativeObjectDefinition =>
  makeDefinition({
    presentation: { scene: { type: "svg", children } as unknown as SvgNode },
  })

describe("definition validation", () => {
  it("accepts the minimal definition and the traffic-light fixture", () => {
    expect(validateDefinition(makeDefinition()).ok).toBe(true)
    expect(validateDefinition(TRAFFIC_LIGHT_DEFINITION).ok).toBe(true)
  })

  it("rejects non-objects, bad schema version and unknown top-level fields", () => {
    expect(codes("nope")).toEqual(["not_object"])
    expect(codes({ ...makeDefinition(), schemaVersion: 2 })).toContain("unsupported_schema")
    expect(codes({ ...makeDefinition(), script: "alert(1)" })).toContain("unknown_field")
  })

  it("flags bad references", () => {
    expect(paths(makeDefinition({ initial: { state: "zzz", variables: { n: 0 } } }))).toContain(
      "initial.state",
    )
    const badTransition = makeDefinition({
      transitions: [{ from: "a", event: "ghost", to: "nowhere" }],
    })
    expect(paths(badTransition)).toEqual(
      expect.arrayContaining(["transitions[0].to", "transitions[0].event"]),
    )
    expect(
      paths(makeDefinition({ behaviors: [{ id: "x", label: "X", event: "ghost" }] })),
    ).toContain("behaviors[0].event")
    expect(paths(makeDefinition({ timers: [{ id: "t", event: "ghost", after: c(1) }] }))).toContain(
      "timers[0].event",
    )
  })

  it("allows system events in behaviors but not in transitions", () => {
    const ok = makeDefinition({ behaviors: [{ id: "p", label: "P", event: "$pause" }] })
    expect(validateDefinition(ok).ok).toBe(true)
    const bad = makeDefinition({ transitions: [{ from: "a", event: "$pause", to: "b" }] })
    expect(codes(bad)).toContain("unknown_reference")
  })

  it("flags unknown variables inside expressions and actions", () => {
    const unknownVar = makeDefinition({
      transitions: [{ from: "a", event: "go", to: "b", when: v("ghost") }],
    })
    expect(codes(unknownVar)).toContain("unknown_reference")
    const actionOnParam = makeDefinition({
      parameters: [{ key: "p", type: "number", default: 1 }],
      transitions: [
        { from: "a", event: "go", to: "b", actions: [{ op: "set", path: "p", value: c(2) }] },
      ],
    })
    expect(paths(actionOnParam)).toContain("transitions[0].actions[0].path")
    const incString = makeDefinition({
      variables: [{ key: "s", type: "string" }],
      initial: { state: "a", variables: { s: "" } },
      transitions: [{ from: "a", event: "go", to: "b", actions: [{ op: "inc", path: "s" }] }],
    })
    expect(codes(incString)).toContain("type_mismatch")
  })

  it("requires every variable to have a correctly typed initial value", () => {
    expect(paths(makeDefinition({ initial: { state: "a", variables: {} } }))).toContain(
      "initial.variables.n",
    )
    expect(codes(makeDefinition({ initial: { state: "a", variables: { n: "x" } } }))).toContain(
      "type_mismatch",
    )
    expect(
      paths(makeDefinition({ initial: { state: "a", variables: { n: 0, extra: 1 } } })),
    ).toContain("initial.variables.extra")
  })

  it("checks parameter defaults, ranges and writability", () => {
    const outOfRange = makeDefinition({
      parameters: [{ key: "p", type: "number", default: 99, min: 0, max: 10 }],
    })
    expect(codes(outOfRange)).toContain("out_of_range")
    const writableNoBounds = makeDefinition({
      parameters: [{ key: "p", type: "number", default: 1, writable: true }],
    })
    expect(codes(writableNoBounds)).toContain("missing_field")
    const initialOverride = makeDefinition({
      parameters: [{ key: "p", type: "number", default: 1, min: 0, max: 10 }],
      initial: { state: "a", variables: { n: 0 }, parameters: { p: 50 } },
    })
    expect(codes(initialOverride)).toContain("out_of_range")
  })

  it("rejects duplicate, reserved and prototype-polluting keys", () => {
    expect(
      codes(makeDefinition({ parameters: [{ key: "n", type: "number", default: 1 }] })),
    ).toContain("duplicate_key")
    expect(
      codes(makeDefinition({ variables: [{ key: "currentState", type: "string" }] })),
    ).toContain("invalid_id")
    expect(codes(makeDefinition({ variables: [{ key: "__proto__", type: "number" }] }))).toContain(
      "invalid_id",
    )
    expect(
      codes(
        makeDefinition({
          states: [
            { id: "a", label: "A" },
            { id: "a", label: "again" },
          ],
        }),
      ),
    ).toContain("duplicate_key")
  })

  it("validates timers", () => {
    expect(
      codes(makeDefinition({ timers: [{ id: "t", event: "go", after: c(1), every: c(1) }] })),
    ).toContain("invalid_type")
    expect(codes(makeDefinition({ timers: [{ id: "t", event: "go" }] }))).toContain("invalid_type")
    expect(
      codes(makeDefinition({ timers: [{ id: "t", event: "go", after: c(1), pauseAware: false }] })),
    ).toContain("invalid_type")
  })
})

describe("scene validation", () => {
  it("accepts whitelisted elements, bindings and click targets", () => {
    const scene = sceneOf([
      {
        type: "g",
        children: [
          {
            type: "circle",
            attrs: { cx: 5, cy: 5, r: 2 },
            bindings: { fill: c("#fff"), "style.opacity": c(0.5) },
            when: c(true),
            on: { click: "go" },
          },
          { type: "text", text: v("n") },
        ],
      },
    ])
    expect(validateDefinition(scene).ok).toBe(true)
  })

  it.each(["script", "foreignObject", "image", "style", "iframe", "use"])(
    "rejects the %s element",
    (type) => {
      expect(codes(sceneOf([{ type }]))).toContain("unsafe_content")
    },
  )

  it("rejects event-handler attributes and hrefs", () => {
    expect(codes(sceneOf([{ type: "rect", attrs: { onclick: "alert(1)" } }]))).toContain(
      "unsafe_content",
    )
    expect(codes(sceneOf([{ type: "rect", attrs: { onload: "x" } }]))).toContain("unsafe_content")
    expect(codes(sceneOf([{ type: "rect", attrs: { href: "https://evil" } }]))).toContain(
      "unsafe_content",
    )
    expect(codes(sceneOf([{ type: "rect", attrs: { "xlink:href": "#x" } }]))).toContain(
      "unsafe_content",
    )
    expect(codes(sceneOf([{ type: "rect", bindings: { onclick: c("x") } }]))).toContain(
      "unsafe_content",
    )
    expect(codes(sceneOf([{ type: "rect", onclick: "x" }]))).toContain("unsafe_content")
    expect(codes(sceneOf([{ type: "rect", on: { hover: "go" } }]))).toContain("unsafe_content")
  })

  it("rejects javascript:, url() and markup in values", () => {
    for (const bad of [
      "javascript:alert(1)",
      "url(https://evil/x.png)",
      "<b>",
      "data:text/html,x",
    ]) {
      expect(codes(sceneOf([{ type: "rect", attrs: { fill: bad } }]))).toContain("unsafe_content")
    }
    expect(codes(sceneOf([{ type: "rect", style: { fill: "url(#grad)" } }]))).toContain(
      "unsafe_content",
    )
    expect(codes(sceneOf([{ type: "text", text: "<script>" }]))).toContain("unsafe_content")
  })

  it("rejects unknown attributes, style properties and raw style strings", () => {
    expect(codes(sceneOf([{ type: "rect", attrs: { filter: "blur" } }]))).toContain("unknown_field")
    expect(codes(sceneOf([{ type: "rect", attrs: { style: "x:y" } }]))).toContain("unsafe_content")
    expect(codes(sceneOf([{ type: "rect", style: { position: "fixed" } }]))).toContain(
      "unknown_field",
    )
  })

  it("requires an svg root, forbids nested svg and bad children", () => {
    expect(codes(makeDefinition({ presentation: { scene: { type: "g" } as SvgNode } }))).toContain(
      "invalid_type",
    )
    expect(codes(sceneOf([{ type: "svg" }]))).toContain("unsafe_content")
    expect(codes(sceneOf([{ type: "rect", children: [{ type: "rect" }] }]))).toContain(
      "invalid_type",
    )
    expect(codes(sceneOf([{ type: "text", children: [{ type: "rect" }] }]))).toContain(
      "invalid_type",
    )
    expect(codes(sceneOf([{ type: "rect", text: "hi" }]))).toContain("invalid_type")
  })

  it("rejects click targets and bindings that do not resolve", () => {
    expect(codes(sceneOf([{ type: "rect", on: { click: "ghost" } }]))).toContain(
      "unknown_reference",
    )
    expect(codes(sceneOf([{ type: "rect", bindings: { fill: v("ghost") } }]))).toContain(
      "unknown_reference",
    )
  })

  it("enforces scene node and depth limits", () => {
    const flat = (count: number) => Array.from({ length: count }, () => ({ type: "rect" }))
    expect(validateDefinition(sceneOf(flat(LIMITS.maxSvgNodes - 1))).ok).toBe(true)
    expect(codes(sceneOf(flat(LIMITS.maxSvgNodes)))).toContain("limit_exceeded")

    const chain = (depth: number): unknown => {
      let node: unknown = { type: "rect" }
      for (let i = 1; i < depth; i += 1) node = { type: "g", children: [node] }
      return node
    }
    // root svg is depth 1, so a chain of (max - 1) below it is allowed.
    expect(validateDefinition(sceneOf([chain(LIMITS.maxSvgDepth - 1)])).ok).toBe(true)
    expect(codes(sceneOf([chain(LIMITS.maxSvgDepth)]))).toContain("limit_exceeded")
  })

  it("binds safely: when, bindings, and rejects unsafe dynamic values", () => {
    const scene: SvgNode = {
      type: "svg",
      children: [
        { type: "rect", bindings: { fill: v("color") }, when: v("show") },
        { type: "rect", attrs: { id: "x" } as never, when: c(false) },
        { type: "text", text: v("label") },
      ],
    }
    const ok = bindScene(scene, { color: "#123456", show: true, label: "hi" })
    expect(ok.errors).toEqual([])
    expect(ok.tree?.children).toHaveLength(2)
    expect(ok.tree?.children[0].attrs.fill).toBe("#123456")
    expect(ok.tree?.children[1].text).toBe("hi")

    const hidden = bindScene(scene, { color: "#123456", show: false, label: "hi" })
    expect(hidden.tree?.children).toHaveLength(1)

    const evil = bindScene(scene, { color: "url(javascript:alert(1))", show: true, label: "x" })
    expect(evil.tree?.children[0].attrs.fill).toBeUndefined()
    expect(evil.errors[0]).toContain("rejected")
  })
})

describe("resource limits", () => {
  const many = (count: number, make: (i: number) => unknown) =>
    Array.from({ length: count }, (_, i) => make(i))

  it("caps states, events, variables, parameters, computed and timers", () => {
    expect(
      codes(
        makeDefinition({
          states: many(LIMITS.maxStates + 1, (i) => ({ id: `s${i}`, label: "s" })) as never,
        }),
      ),
    ).toContain("limit_exceeded")
    expect(
      codes(
        makeDefinition({
          events: many(LIMITS.maxEvents + 1, (i) => ({ id: `e${i}`, label: "e" })) as never,
        }),
      ),
    ).toContain("limit_exceeded")
    expect(
      codes(
        makeDefinition({
          variables: many(LIMITS.maxVariables + 1, (i) => ({
            key: `v${i}`,
            type: "number",
          })) as never,
        }),
      ),
    ).toContain("limit_exceeded")
    expect(
      codes(
        makeDefinition({
          parameters: many(LIMITS.maxParameters + 1, (i) => ({
            key: `p${i}`,
            type: "number",
            default: 0,
          })) as never,
        }),
      ),
    ).toContain("limit_exceeded")
    expect(
      codes(
        makeDefinition({
          computed: many(LIMITS.maxComputed + 1, (i) => ({
            key: `c${i}`,
            type: "number",
            expr: c(1),
          })) as never,
        }),
      ),
    ).toContain("limit_exceeded")
    expect(
      codes(
        makeDefinition({
          timers: many(LIMITS.maxTimers + 1, (i) => ({
            id: `t${i}`,
            event: "go",
            after: c(1),
          })) as never,
        }),
      ),
    ).toContain("limit_exceeded")
  })

  it("caps transitions", () => {
    const transitions = many(LIMITS.maxTransitions + 1, () => ({ from: "a", event: "go", to: "b" }))
    expect(codes(makeDefinition({ transitions: transitions as never }))).toContain("limit_exceeded")
  })

  it("caps string length and total definition size", () => {
    const long = "x".repeat(LIMITS.maxStringLength + 1)
    expect(codes(makeDefinition({ metadata: { name: long, description: "d" } }))).toContain(
      "limit_exceeded",
    )
    const bulky = makeDefinition({
      presentation: {
        scene: {
          type: "svg",
          children: many(60, () => ({
            type: "path",
            attrs: { d: "M0 0 ".repeat(40) },
            style: { fill: "#fff" },
            children: undefined,
          })),
        } as never,
      },
    })
    // 60 paths * ~200 chars stays small; pad via metadata category until it overflows.
    const padded = {
      ...bulky,
      metadata: { ...bulky.metadata, extra: "y".repeat(LIMITS.maxDefinitionBytes) },
    }
    const result = validateDefinition(padded)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.issues[0].message).toContain("bytes")
  })

  it("keeps the generated catalog in sync with the limits", () => {
    const text = buildDeclarativeCatalog()
    expect(text).toContain(`states <= ${LIMITS.maxStates}`)
    expect(text).toContain(`<= ${LIMITS.maxAstNodes} nodes`)
    expect(text).toContain("foreignObject")
    expect(text).toContain("$pause")
  })
})

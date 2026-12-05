import { describe, expect, it } from "vitest"
import { restoreWithAdapter } from "./adapter"
import { BLUEPRINT_SCHEMA_VERSION, type ObjectBlueprint } from "./blueprint"
import { createObjectFromBlueprint } from "./factory"
import { generateObjectId, OBJECT_ID_PATTERN } from "./ids"
import { buildLlmCapabilityCatalog, getObjectType, listObjectTypes } from "./type-registry"
import { applySpringPatch } from "@/experiments/spring/descriptor"
import type { SpringState } from "@/experiments/spring/model"
import { stepSpring } from "@/experiments/spring/model"
import type { TcpRuntimeState } from "@/experiments/tcp/model"
import type { TriangleState } from "@/experiments/triangle/model"

function bp(
  objectType: ObjectBlueprint["objectType"],
  extra: Partial<ObjectBlueprint> = {},
): ObjectBlueprint {
  return {
    schemaVersion: BLUEPRINT_SCHEMA_VERSION,
    objectType,
    name: "Test",
    parameters: {},
    ...extra,
  }
}

function ok<T = unknown>(result: ReturnType<typeof createObjectFromBlueprint>) {
  expect(result.ok, result.ok ? "" : result.message).toBe(true)
  if (!result.ok) throw new Error(result.message)
  return result as typeof result & { state: T }
}

describe("object ids", () => {
  it("generates valid, distinct ids", () => {
    const ids = new Set(Array.from({ length: 50 }, () => generateObjectId()))
    expect(ids.size).toBe(50)
    for (const id of ids) {
      expect(id.startsWith("obj-")).toBe(true)
      expect(OBJECT_ID_PATTERN.test(id)).toBe(true)
    }
  })
})

describe("createObjectFromBlueprint: spring", () => {
  it("maps parameters, aliases and initial conditions; starts paused", () => {
    const result = ok<SpringState>(
      createObjectFromBlueprint(
        bp("spring-oscillator", {
          name: "阻尼弹簧",
          parameters: { mass: 2, stiffness: 15, damping: 0.3 },
          initialConditions: { position: 0.8, velocity: 0.5 },
          capabilities: ["position", "velocity", "mechanical-energy"],
        }),
      ),
    )
    expect(result.state.params).toEqual({ mass: 2, k: 15, damping: 0.3 })
    expect(result.state.x).toBe(0.8)
    expect(result.state.v).toBe(0.5)
    expect(result.state.running).toBe(false)
    expect(result.state.showEnergy).toBe(true)
    expect(result.descriptor.objectType).toBe("spring-oscillator")
    expect(result.descriptor.id).toBe(result.id)
    expect(result.descriptor.name).toBe("阻尼弹簧")
    expect(result.descriptor.properties.mechanicalEnergy).toBeTypeOf("number")

    const aliased = ok<SpringState>(
      createObjectFromBlueprint(bp("spring-oscillator", { parameters: { k: 9 } })),
    )
    expect(aliased.state.params.k).toBe(9)
    expect(aliased.state.showEnergy).toBe(false)
    expect(aliased.descriptor.properties.mechanicalEnergy).toBeUndefined()
  })

  it("rejects out-of-range, unknown and conflicting inputs instead of clamping", () => {
    const run = (extra: Partial<ObjectBlueprint>) =>
      createObjectFromBlueprint(bp("spring-oscillator", extra))
    expect(run({ parameters: { mass: 50 } }).ok).toBe(false)
    expect(run({ parameters: { stiffness: 2, k: 3 } }).ok).toBe(false)
    expect(run({ parameters: { bogus: 1 } }).ok).toBe(false)
    expect(run({ initialConditions: { position: 99 } }).ok).toBe(false)
    expect(run({ capabilities: ["teleport"] }).ok).toBe(false)
    expect(run({ parameters: { mass: "heavy" } }).ok).toBe(false)
  })

  it("auto-adds capability dependencies", () => {
    const result = ok(
      createObjectFromBlueprint(bp("spring-oscillator", { capabilities: ["mechanical-energy"] })),
    )
    expect(result.capabilities).toEqual(
      expect.arrayContaining(["mechanical-energy", "position", "velocity"]),
    )
  })

  it("keeps two instances independent", () => {
    const a = ok<SpringState>(
      createObjectFromBlueprint(bp("spring-oscillator", { parameters: { mass: 1 } })),
    )
    const b = ok<SpringState>(
      createObjectFromBlueprint(bp("spring-oscillator", { parameters: { mass: 4 } })),
    )
    expect(a.id).not.toBe(b.id)

    const beforeB = structuredClone(b.state)
    const mutated = applySpringPatch(stepSpring(a.state, 1 / 60), {
      op: "setProperty",
      key: "damping",
      value: 2,
    }).state
    expect(mutated.params.damping).toBe(2)
    expect(a.state.params.damping).toBe(0.4)
    expect(b.state).toEqual(beforeB)
    expect(b.state.params.mass).toBe(4)
  })

  it("restores through the adapter keeping instance identity", () => {
    const created = ok<SpringState>(
      createObjectFromBlueprint(bp("spring-oscillator", { capabilities: ["mechanical-energy"] }), {
        id: "obj-fixed1",
      }),
    )
    const adapter = getObjectType("spring-oscillator")!.adapter
    const restored = restoreWithAdapter(adapter, created.descriptor)
    expect(restored.ok).toBe(true)
    if (!restored.ok) return
    expect(restored.descriptor.id).toBe("obj-fixed1")
    expect(restored.state.showEnergy).toBe(true)
  })
})

describe("createObjectFromBlueprint: triangle", () => {
  const tri = (parameters: Record<string, unknown>, extra: Partial<ObjectBlueprint> = {}) =>
    createObjectFromBlueprint(bp("triangle", { parameters, ...extra }))

  it("builds equilateral with equal sides, inside the canvas", () => {
    const r = ok<TriangleState>(tri({ shape: "equilateral", side: 200 }))
    const { a, b, c } = r.state.sides
    expect(a).toBeCloseTo(200, 6)
    expect(b).toBeCloseTo(200, 6)
    expect(c).toBeCloseTo(200, 6)
    expect(r.state.angles.A).toBeCloseTo(Math.PI / 3, 6)
    expect(r.assumptions.join(" ")).toMatch(/does not preserve/)
  })

  it("builds right (right angle at A) and isosceles", () => {
    const right = ok<TriangleState>(tri({ shape: "right", a: 120, legB: 90 }))
    expect(right.state.angles.A).toBeCloseTo(Math.PI / 2, 6)
    expect(right.state.sides.c).toBeCloseTo(120, 6)
    expect(right.state.sides.b).toBeCloseTo(90, 6)

    const iso = ok<TriangleState>(tri({ shape: "isosceles", base: 200, height: 150 }))
    expect(iso.state.sides.a).toBeCloseTo(iso.state.sides.b, 6)
    expect(iso.state.sides.c).toBeCloseTo(200, 6)
  })

  it("defaults to the demo triangle and honours showHelpers", () => {
    const r = ok<TriangleState>(tri({}, { presentation: { showHelpers: false } }))
    expect(r.state.vertices.A).toEqual({ x: 160, y: 320 })
    expect(r.state.showHelpers).toBe(false)
  })

  it("accepts valid custom vertices and rejects invalid ones", () => {
    const good = tri({
      shape: "custom",
      vertices: { A: { x: 100, y: 300 }, B: { x: 300, y: 300 }, C: { x: 200, y: 100 } },
    })
    expect(good.ok).toBe(true)
    expect(tri({ shape: "custom" }).ok).toBe(false)
    expect(
      tri({
        shape: "custom",
        vertices: { A: { x: 0, y: 0 }, B: { x: 300, y: 300 }, C: { x: 200, y: 100 } },
      }).ok,
    ).toBe(false)
    expect(
      tri({
        shape: "custom",
        vertices: { A: { x: 100, y: 100 }, B: { x: 100, y: 100 }, C: { x: 200, y: 100 } },
      }).ok,
    ).toBe(false)
  })

  it("rejects oversize shapes and params that do not belong to the shape", () => {
    expect(tri({ shape: "equilateral", side: 5000 }).ok).toBe(false)
    expect(tri({ shape: "equilateral", base: 100 }).ok).toBe(false)
    expect(tri({ shape: "hexagon" }).ok).toBe(false)
  })
})

describe("createObjectFromBlueprint: tcp", () => {
  const tcp = (parameters: Record<string, unknown>) =>
    createObjectFromBlueprint(bp("tcp-state-machine", { parameters }))

  it("blank starts at CLOSED with only the init history entry", () => {
    const r = ok<TcpRuntimeState>(tcp({}))
    expect(r.state.current).toBe("CLOSED")
    expect(r.state.history).toHaveLength(1)
  })

  it("handshake scenarios reach ESTABLISHED using domain transitions", () => {
    for (const scenario of ["client-handshake", "server-handshake"]) {
      const r = ok<TcpRuntimeState>(tcp({ scenario }))
      expect(r.state.current).toBe("ESTABLISHED")
      // init + 2 (client) or 3 (server) real transitions; nothing invented.
      expect(r.state.history.length).toBe(scenario === "client-handshake" ? 3 : 4)
      expect(r.state.history.every((h) => h.tone !== "reject")).toBe(true)
    }
  })

  it("rejects unknown scenarios and params", () => {
    expect(tcp({ scenario: "teardown" }).ok).toBe(false)
    expect(tcp({ foo: 1 }).ok).toBe(false)
  })
})

describe("createObjectFromBlueprint: guards", () => {
  it("rejects structurally invalid blueprints and bad ids", () => {
    expect(createObjectFromBlueprint({ objectType: "spring-oscillator" }).ok).toBe(false)
    expect(createObjectFromBlueprint(bp("triangle"), { id: "bad id!" }).ok).toBe(false)
  })

  it("restore rejects a descriptor given to the wrong adapter", () => {
    const spring = ok(createObjectFromBlueprint(bp("spring-oscillator")))
    const tcpAdapter = getObjectType("tcp-state-machine")!.adapter
    const result = restoreWithAdapter(tcpAdapter, spring.descriptor)
    expect(result.ok).toBe(false)
  })
})

describe("type registry", () => {
  it("lists the three types with adapters matching typeId", () => {
    const types = listObjectTypes()
    expect(types.map((t) => t.typeId)).toEqual([
      "triangle",
      "spring-oscillator",
      "tcp-state-machine",
    ])
    for (const t of types) expect(t.adapter.typeId).toBe(t.typeId)
    expect(getObjectType("nope")).toBeUndefined()
  })

  it("exposes the required capabilities", () => {
    const ids = (typeId: string) => getObjectType(typeId)!.capabilities.map((c) => c.id)
    expect(ids("spring-oscillator")).toEqual(
      expect.arrayContaining([
        "position",
        "velocity",
        "acceleration",
        "mechanical-energy",
        "displacement-chart",
        "pause",
        "resume",
        "reset",
        "step",
      ]),
    )
    expect(ids("triangle")).toEqual(
      expect.arrayContaining(["sides", "angles", "area", "drag-vertices", "helpers"]),
    )
    expect(ids("tcp-state-machine")).toEqual(
      expect.arrayContaining([
        "events",
        "client-handshake",
        "server-handshake",
        "reset",
        "history",
      ]),
    )
  })

  it("generates the LLM catalog from registry data", () => {
    const text = buildLlmCapabilityCatalog()
    for (const t of listObjectTypes()) {
      expect(text).toContain(`"${t.typeId}"`)
      for (const c of t.capabilities) expect(text).toContain(`- ${c.id} [`)
    }
    expect(text).toContain("stiffness")
    expect(text).toContain("scenario")
  })
})

import { describe, expect, it } from "vitest"
import { LIMITS } from "./limits"
import { dispatchTransition, type MachineContext, type MachineStore } from "./machine"
import { createRuntime } from "./runtime"
import { c, makeDefinition, v } from "./test-helpers"
import type { DeclarativeObjectDefinition } from "./types"
import { prepareDefinition } from "./validate"

function context(definition: DeclarativeObjectDefinition): MachineContext {
  const prepared = prepareDefinition(definition)
  if (!prepared.ok) throw new Error(prepared.message)
  return { definition: prepared.definition, computedOrder: prepared.computedOrder }
}

function store(overrides: Partial<MachineStore> = {}): MachineStore {
  return {
    currentState: "a",
    variables: { n: 0 },
    parameters: {},
    running: false,
    time: 0,
    elapsedInState: 3,
    ...overrides,
  }
}

describe("machine dispatch", () => {
  it("takes a matching transition and resets elapsedInState", () => {
    const outcome = dispatchTransition(context(makeDefinition()), store(), "go")
    expect(outcome.status).toBe("transitioned")
    if (outcome.status !== "transitioned") return
    expect(outcome.next.currentState).toBe("b")
    expect(outcome.next.elapsedInState).toBe(0)
    expect(outcome.transitionId).toBe("a-b")
  })

  it("ignores events with no transition from the current state", () => {
    const outcome = dispatchTransition(context(makeDefinition()), store(), "back")
    expect(outcome.status).toBe("ignored")
  })

  it("errors on undeclared events", () => {
    const outcome = dispatchTransition(context(makeDefinition()), store(), "nope")
    expect(outcome.status).toBe("error")
  })

  it("never mutates the input store", () => {
    const input = store()
    const frozen = structuredClone(input)
    dispatchTransition(
      context(
        makeDefinition({
          transitions: [
            { from: "a", event: "go", to: "b", actions: [{ op: "set", path: "n", value: c(9) }] },
          ],
        }),
      ),
      input,
      "go",
    )
    expect(input).toEqual(frozen)
  })

  it("uses the first transition whose guard is true", () => {
    const def = makeDefinition({
      states: [
        { id: "a", label: "A" },
        { id: "low", label: "Low" },
        { id: "high", label: "High" },
      ],
      transitions: [
        {
          id: "to-high",
          from: "a",
          event: "go",
          to: "high",
          when: { op: "gt", left: v("n"), right: c(5) },
        },
        { id: "to-low", from: "a", event: "go", to: "low" },
      ],
    })
    const ctx = context(def)
    const low = dispatchTransition(ctx, store({ variables: { n: 1 } }), "go")
    expect(low.status === "transitioned" && low.next.currentState).toBe("low")
    const high = dispatchTransition(ctx, store({ variables: { n: 9 } }), "go")
    expect(high.status === "transitioned" && high.next.currentState).toBe("high")
  })

  it("errors (not ignores) when a guard fails to evaluate or is not boolean", () => {
    const badGuard = makeDefinition({
      transitions: [{ from: "a", event: "go", to: "b", when: { op: "div", args: [c(1), c(0)] } }],
    })
    // div yields an error during evaluation
    expect(dispatchTransition(context(badGuard), store(), "go").status).toBe("error")
    const nonBoolean = makeDefinition({
      transitions: [{ from: "a", event: "go", to: "b", when: v("n") }],
    })
    expect(dispatchTransition(context(nonBoolean), store(), "go").status).toBe("error")
  })

  it("lets guards read computed values, elapsedInState and currentState", () => {
    const def = makeDefinition({
      computed: [{ key: "twice", type: "number", expr: { op: "mul", args: [v("n"), c(2)] } }],
      transitions: [
        {
          from: "a",
          event: "go",
          to: "b",
          when: {
            op: "and",
            args: [
              { op: "gte", left: v("twice"), right: c(10) },
              { op: "gte", left: v("elapsedInState"), right: c(2) },
              { op: "eq", left: v("currentState"), right: c("a") },
            ],
          },
        },
      ],
    })
    const ctx = context(def)
    expect(dispatchTransition(ctx, store({ variables: { n: 4 } }), "go").status).toBe("ignored")
    expect(dispatchTransition(ctx, store({ variables: { n: 5 } }), "go").status).toBe(
      "transitioned",
    )
    expect(
      dispatchTransition(ctx, store({ variables: { n: 5 }, elapsedInState: 1 }), "go").status,
    ).toBe("ignored")
  })
})

describe("machine actions", () => {
  const withActions = (
    actions: NonNullable<DeclarativeObjectDefinition["transitions"][0]["actions"]>,
  ) => makeDefinition({ transitions: [{ id: "t", from: "a", event: "go", to: "b", actions }] })

  it("runs set / inc / dec in order, seeing earlier results", () => {
    const outcome = dispatchTransition(
      context(
        withActions([
          { op: "set", path: "n", value: c(10) },
          { op: "inc", path: "n", by: c(5) },
          { op: "dec", path: "n" },
          { op: "inc", path: "n", by: v("n") },
        ]),
      ),
      store(),
      "go",
    )
    expect(outcome.status === "transitioned" && outcome.next.variables.n).toBe(28)
  })

  it("reset restores initial variables, later actions apply on top", () => {
    const def = makeDefinition({
      initial: { state: "a", variables: { n: 7 } },
      transitions: [
        {
          from: "a",
          event: "go",
          to: "b",
          actions: [{ op: "reset" }, { op: "inc", path: "n" }],
        },
      ],
    })
    const outcome = dispatchTransition(context(def), store({ variables: { n: 100 } }), "go")
    expect(outcome.status === "transitioned" && outcome.next.variables.n).toBe(8)
  })

  it("queues emit actions without dispatching them", () => {
    const outcome = dispatchTransition(
      context(withActions([{ op: "emit", event: "back" }])),
      store(),
      "go",
    )
    expect(outcome.status === "transitioned" && outcome.emitted).toEqual(["back"])
  })

  it("fails atomically when a later action errors", () => {
    const def = withActions([
      { op: "set", path: "n", value: c(5) },
      { op: "set", path: "n", value: { op: "div", args: [c(1), c(0)] } },
    ])
    const runtime = createRuntime(def)
    const result = runtime.dispatch("go")
    expect(result.ok).toBe(false)
    expect(runtime.currentState).toBe("a")
    expect(runtime.getSnapshot().variables.n).toBe(0)
    expect(runtime.getSnapshot().history).toEqual([])
  })

  it("rejects type mismatches and non-finite results", () => {
    const wrongType = withActions([{ op: "set", path: "n", value: c("text") }])
    expect(dispatchTransition(context(wrongType), store(), "go").status).toBe("error")
    const overflow = withActions([
      { op: "inc", path: "n", by: c(1e308) },
      { op: "inc", path: "n", by: c(1e308) },
    ])
    expect(dispatchTransition(context(overflow), store(), "go").status).toBe("error")
  })

  it("rolls back when the resulting state breaks a computed value", () => {
    const def = makeDefinition({
      computed: [{ key: "inverse", type: "number", expr: { op: "div", args: [c(1), v("n")] } }],
      initial: { state: "a", variables: { n: 1 } },
      transitions: [
        { from: "a", event: "go", to: "b", actions: [{ op: "set", path: "n", value: c(0) }] },
      ],
    })
    const runtime = createRuntime(def)
    const result = runtime.dispatch("go")
    expect(result.ok).toBe(false)
    expect(result.message).toContain("inverse")
    expect(runtime.currentState).toBe("a")
    expect(runtime.getSnapshot().variables.n).toBe(1)
  })
})

describe("emit through the runtime", () => {
  it("dispatches emitted events after commit", () => {
    const def = makeDefinition({
      transitions: [
        { from: "a", event: "go", to: "b", actions: [{ op: "emit", event: "back" }] },
        { from: "b", event: "back", to: "a", actions: [{ op: "inc", path: "n" }] },
      ],
    })
    const runtime = createRuntime(def)
    const result = runtime.dispatch("go")
    expect(result.ok && result.handled).toBe(true)
    expect(runtime.currentState).toBe("a")
    expect(runtime.getSnapshot().variables.n).toBe(1)
    expect(runtime.getSnapshot().history.map((h) => h.to)).toEqual(["b", "a"])
  })

  it("bounds runaway emit chains and keeps committed state consistent", () => {
    const def = makeDefinition({
      transitions: [
        { from: "a", event: "go", to: "b", actions: [{ op: "emit", event: "back" }] },
        { from: "b", event: "back", to: "a", actions: [{ op: "emit", event: "go" }] },
      ],
    })
    const runtime = createRuntime(def)
    const result = runtime.dispatch("go")
    expect(result.ok).toBe(true)
    expect(result.errors.length).toBeGreaterThan(0)
    expect(runtime.getSnapshot().history.length).toBeLessThanOrEqual(LIMITS.maxEmitDepth + 1)
    expect(["a", "b"]).toContain(runtime.currentState)
  })

  it("does not roll back the primary transition when a follow-up event fails", () => {
    const def = makeDefinition({
      transitions: [
        { from: "a", event: "go", to: "b", actions: [{ op: "emit", event: "back" }] },
        {
          from: "b",
          event: "back",
          to: "a",
          actions: [{ op: "set", path: "n", value: { op: "div", args: [c(1), c(0)] } }],
        },
      ],
    })
    const runtime = createRuntime(def)
    const result = runtime.dispatch("go")
    expect(result.ok && result.handled).toBe(true)
    expect(result.errors).toHaveLength(1)
    expect(runtime.currentState).toBe("b")
  })
})

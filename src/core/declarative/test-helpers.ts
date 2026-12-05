import type { DeclarativeObjectDefinition, Expr, Value } from "./types"

/** Small AST builders and a minimal valid definition for declarative tests. */
export const c = (value: Value): Expr => ({ op: "const", value })
export const v = (name: string): Expr => ({ op: "var", name })

export function makeDefinition(
  overrides: Partial<DeclarativeObjectDefinition> = {},
): DeclarativeObjectDefinition {
  return {
    schemaVersion: 1,
    definitionId: "test-def",
    metadata: { name: "Test", description: "A test object" },
    parameters: [],
    variables: [{ key: "n", type: "number" }],
    states: [
      { id: "a", label: "A" },
      { id: "b", label: "B" },
    ],
    initial: { state: "a", variables: { n: 0 } },
    computed: [],
    events: [
      { id: "go", label: "Go" },
      { id: "back", label: "Back" },
    ],
    transitions: [
      { id: "a-b", from: "a", event: "go", to: "b" },
      { id: "b-a", from: "b", event: "back", to: "a" },
    ],
    behaviors: [],
    presentation: { scene: { type: "svg", attrs: { viewBox: "0 0 10 10" } } },
    ...overrides,
  }
}

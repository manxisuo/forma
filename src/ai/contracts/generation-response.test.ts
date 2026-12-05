import { describe, expect, it } from "vitest"
import { parseGenerationResponse, stripMarkdownFences } from "./generation-response"

const blueprint = {
  schemaVersion: 1,
  objectType: "triangle",
  name: "T",
  parameters: {},
}

describe("parseGenerationResponse", () => {
  it("parses success and defaults missing assumptions/warnings", () => {
    const result = parseGenerationResponse(JSON.stringify({ status: "success", blueprint }))
    expect(result).toEqual({
      ok: true,
      value: { status: "success", blueprint, assumptions: [], warnings: [] },
    })
  })

  it("strips markdown fences", () => {
    const raw = "```json\n" + JSON.stringify({ status: "clarification", question: "?" }) + "\n```"
    expect(stripMarkdownFences(raw).startsWith("{")).toBe(true)
    expect(parseGenerationResponse(raw)).toEqual({
      ok: true,
      value: { status: "clarification", question: "?" },
    })
  })

  it("parses unsupported and partial", () => {
    const unsupported = parseGenerationResponse(
      JSON.stringify({ status: "unsupported", reason: "r", suggestions: ["s"] }),
    )
    expect(unsupported.ok && unsupported.value.status).toBe("unsupported")

    const partial = parseGenerationResponse(
      JSON.stringify({ status: "partial", blueprint, unsupported: ["3d"] }),
    )
    expect(partial.ok && partial.value.status).toBe("partial")
  })

  it.each([
    ["empty", ""],
    ["not json", "hello"],
    ["array", "[1]"],
    ["unknown status", JSON.stringify({ status: "maybe" })],
    ["success without blueprint", JSON.stringify({ status: "success" })],
    ["blueprint not an object", JSON.stringify({ status: "success", blueprint: "x" })],
    ["bad assumptions", JSON.stringify({ status: "success", blueprint, assumptions: "a" })],
    ["unsupported without reason", JSON.stringify({ status: "unsupported" })],
    ["clarification without question", JSON.stringify({ status: "clarification", question: " " })],
    ["partial without unsupported", JSON.stringify({ status: "partial", blueprint })],
  ])("rejects %s", (_name, raw) => {
    const result = parseGenerationResponse(raw)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.issues.length).toBeGreaterThan(0)
  })

  it("does not deep-validate the blueprint (left to validateBlueprint/factory)", () => {
    const result = parseGenerationResponse(
      JSON.stringify({ status: "success", blueprint: { objectType: "nope" } }),
    )
    expect(result.ok).toBe(true)
  })
})

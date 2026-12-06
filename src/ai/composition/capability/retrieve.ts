import type { ObjectCapabilityCatalog } from "./catalog"
import type {
  CapabilitySearchQuery,
  CapabilitySearchResult,
  CompatibilityLevel,
  ObjectCapability,
} from "./types"

const DEFAULT_TOP_K = 5

/** Lightweight synonym / concept groups for local semantic scoring (no embeddings). */
const CONCEPT_GROUPS: string[][] = [
  ["temperature", "temp", "thermal", "thermometer", "ambient", "温度", "气温", "环境温度", "测温"],
  ["humidity", "moisture", "humid", "湿度", "湿气"],
  ["thermostat", "hysteresis", "threshold", "温控", "滞回", "阈值"],
  ["fan", "cooler", "ventilator", "风扇", "通风"],
  ["humidifier", "加湿", "加湿器"],
  ["irrigation", "watering", "sprinkler", "灌溉", "浇水", "喷灌"],
  ["sensor", "monitor", "meter", "传感器", "监测", "测量"],
  ["display", "readout", "gauge", "显示", "读数"],
  ["traffic", "vehicle", "signal", "车灯", "交通", "路口"],
  ["pedestrian", "walk", "行人"],
  ["greenhouse", "温室", "大棚"],
  ["controller", "control", "控制", "控制器"],
]

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9\u4e00-\u9fff]+/i)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
}

function expandConcepts(tokens: string[]): Set<string> {
  const expanded = new Set(tokens)
  for (const token of tokens) {
    for (const group of CONCEPT_GROUPS) {
      if (group.some((g) => g === token || token.includes(g) || g.includes(token))) {
        for (const g of group) expanded.add(g)
      }
    }
  }
  return expanded
}

function capabilityText(capability: ObjectCapability): string {
  return [
    capability.name,
    capability.description,
    capability.objectType,
    capability.definitionId,
    ...capability.tags,
    ...capability.capabilities.map((f) => `${f.id} ${f.name} ${f.description}`),
    ...capability.parameters.map((p) => `${p.key} ${p.label ?? ""} ${p.unit ?? ""}`),
    ...capability.ports.map((p) => `${p.id} ${p.name} ${p.kind} ${p.direction}`),
    ...capability.limitations,
  ]
    .join(" ")
    .toLowerCase()
}

function hardPortFilter(
  capability: ObjectCapability,
  required: NonNullable<CapabilitySearchQuery["requiredPorts"]>,
): { ok: boolean; reasons: string[]; warnings: string[] } {
  const reasons: string[] = []
  const warnings: string[] = []
  for (const req of required) {
    const match = capability.ports.find((port) => {
      if (req.direction && port.direction !== req.direction) return false
      if (req.kind && port.kind !== req.kind) return false
      if (req.dataType && port.dataType !== req.dataType) return false
      return true
    })
    if (!match) {
      return {
        ok: false,
        reasons: [],
        warnings: [
          `missing required port ${req.direction ?? "*"}/${req.kind ?? "*"}/${req.dataType ?? "*"}`,
        ],
      }
    }
    reasons.push(`port ${match.id} satisfies ${req.direction ?? "*"}/${req.kind ?? "*"}`)
  }
  return { ok: true, reasons, warnings }
}

function scoreCapability(
  query: CapabilitySearchQuery,
  capability: ObjectCapability,
): CapabilitySearchResult | null {
  const warnings: string[] = []
  const matchReasons: string[] = []

  if (query.objectType) {
    const want = query.objectType.toLowerCase().replace(/_/g, "-")
    const got = capability.objectType.toLowerCase()
    const id = capability.definitionId.toLowerCase()
    if (want !== got && !id.includes(want) && !got.includes(want)) {
      return null
    }
    matchReasons.push(`objectType ~ ${query.objectType}`)
  }

  if (query.requiredPorts?.length) {
    const portCheck = hardPortFilter(capability, query.requiredPorts)
    if (!portCheck.ok) {
      return {
        capability,
        score: 0,
        matchReasons: [],
        warnings: portCheck.warnings,
        compatibility: "incompatible",
      }
    }
    matchReasons.push(...portCheck.reasons)
  }

  if (query.requiredFeatures?.length) {
    const featureIds = new Set(capability.capabilities.map((f) => f.id))
    const featureText = capabilityText(capability)
    let hit = 0
    for (const feature of query.requiredFeatures) {
      const key = feature.toLowerCase()
      if (featureIds.has(feature) || featureText.includes(key)) {
        hit += 1
        matchReasons.push(`feature ${feature}`)
      }
    }
    if (hit === 0) {
      return {
        capability,
        score: 0,
        matchReasons: [],
        warnings: [`missing required features: ${query.requiredFeatures.join(", ")}`],
        compatibility: "incompatible",
      }
    }
    if (hit < query.requiredFeatures.length) {
      warnings.push("only partial feature match")
    }
  }

  const queryTokens = tokenize(query.text)
  const concepts = expandConcepts(queryTokens)
  const haystack = capabilityText(capability)
  const hayTokens = new Set(tokenize(haystack))

  let keywordHits = 0
  for (const token of queryTokens) {
    if (token.length < 2) continue
    if (haystack.includes(token) || hayTokens.has(token)) {
      keywordHits += 1
      matchReasons.push(`keyword:${token}`)
    }
  }

  let conceptHits = 0
  for (const concept of concepts) {
    if (concept.length < 2) continue
    if (haystack.includes(concept)) conceptHits += 1
  }
  if (conceptHits > 0) matchReasons.push(`semantic concepts ×${conceptHits}`)

  // Weights: semantic 35%, ports 30%, role 20%, params 10%, source 5%
  const semanticScore = Math.min(1, keywordHits * 0.25 + conceptHits * 0.08)
  const portScore = query.requiredPorts?.length
    ? 1
    : capability.ports.length > 0
      ? 0.6
      : 0.2
  const roleScore = (() => {
    const roleHints = ["sensor", "controller", "fan", "display", "irrigation", "traffic"]
    let hit = 0
    for (const hint of roleHints) {
      if (concepts.has(hint) && haystack.includes(hint)) hit += 1
    }
    return Math.min(1, hit * 0.35 + (capability.metadata.category ? 0.2 : 0))
  })()
  const paramScore = capability.parameters.length
    ? Math.min(1, capability.parameters.length * 0.15)
    : 0.3
  const sourceScore = capability.source === "builtin" ? 1 : capability.source === "library" ? 0.7 : 0.85

  const score =
    semanticScore * 0.35 +
    portScore * 0.3 +
    roleScore * 0.2 +
    paramScore * 0.1 +
    sourceScore * 0.05

  let compatibility: CompatibilityLevel = "compatible"
  if (score < 0.18 && keywordHits === 0 && conceptHits < 2) {
    return null
  }
  if (warnings.some((w) => w.includes("partial"))) compatibility = "partial"
  if (score < 0.35) compatibility = "partial"

  // Display-only objects should not win "sensor / measure" queries.
  if (
    /measure|sensor|测量|传感|监测/i.test(query.text) &&
    /display|显示/i.test(capability.name) &&
    !capability.capabilities.some((f) => f.id.startsWith("measure-"))
  ) {
    return {
      capability,
      score: Math.min(score, 0.15),
      matchReasons,
      warnings: [...warnings, "name similarity only; no measurement capability"],
      compatibility: "incompatible",
    }
  }

  return {
    capability,
    score: Math.round(score * 1000) / 1000,
    matchReasons: [...new Set(matchReasons)].slice(0, 8),
    warnings,
    compatibility,
  }
}

/**
 * Layered retrieval: structured filters → keyword → light semantic scoring → Top-K.
 * Hard port/feature constraints cannot be overridden by semantic score.
 */
export function retrieveCapabilities(
  catalog: ObjectCapabilityCatalog,
  query: CapabilitySearchQuery,
): CapabilitySearchResult[] {
  const topK = Math.max(1, Math.min(query.topK ?? DEFAULT_TOP_K, 20))
  const text = query.text.trim()
  if (!text && !query.requiredPorts?.length && !query.requiredFeatures?.length && !query.objectType) {
    return []
  }

  const results: CapabilitySearchResult[] = []
  for (const capability of catalog.list()) {
    const scored = scoreCapability({ ...query, text: text || capability.name }, capability)
    if (!scored) continue
    if (scored.compatibility === "incompatible" && scored.score <= 0) continue
    results.push(scored)
  }

  return results
    .filter((r) => r.compatibility !== "incompatible" || r.score > 0.2)
    .sort((a, b) => b.score - a.score || a.capability.definitionId.localeCompare(b.capability.definitionId))
    .slice(0, topK)
}

export function formatRetrievalForPrompt(results: CapabilitySearchResult[]): string {
  if (!results.length) {
    return "Top matches for this request: (none — generate new declarative objects when needed)"
  }
  const lines = ["Top matches for this request (prefer these reuseRef values when suitable):"]
  for (const result of results) {
    const ports = result.capability.ports
      .slice(0, 4)
      .map((p) => `${p.id}:${p.direction}/${p.kind}`)
      .join(", ")
    lines.push(
      `- ${result.capability.definitionId} score=${result.score} [${result.compatibility}] ${result.capability.name} — ${result.matchReasons.slice(0, 3).join("; ") || "match"} | ports: ${ports || "(infer)"}`,
    )
    if (result.warnings.length) {
      lines.push(`  warnings: ${result.warnings.join("; ")}`)
    }
  }
  return lines.join("\n")
}

import type { PlannedObject } from "../types"
import type { ObjectCapabilityCatalog } from "./catalog"
import { retrieveCapabilities } from "./retrieve"
import type { ObjectCapability, ReuseMatchKind, ReuseResolution } from "./types"

export interface ReuseNeed {
  name: string
  description: string
  objectType?: string
  requiredCapabilities?: string[]
  requiredPorts?: PlannedObject["ports"]
}

function portCompatibility(
  capability: ObjectCapability,
  requiredPorts: PlannedObject["ports"] | undefined,
): { matched: number; total: number; missing: string[]; reasons: string[] } {
  if (!requiredPorts?.length) {
    return { matched: 0, total: 0, missing: [], reasons: [] }
  }
  const missing: string[] = []
  const reasons: string[] = []
  let matched = 0
  for (const need of requiredPorts) {
    const hit = capability.ports.find((port) => {
      if (need.kind && port.kind !== need.kind) return false
      if (port.direction !== need.direction) return false
      if (port.dataType !== need.dataType) return false
      if (need.bind?.kind && port.bind.kind !== need.bind.kind) return false
      const needKey = "key" in (need.bind ?? {}) ? (need.bind as { key?: string }).key : undefined
      const portKey = "key" in port.bind ? port.bind.key : undefined
      if (needKey && portKey !== needKey) return false
      return true
    })
    if (hit) {
      matched += 1
      reasons.push(`port ${hit.id} matches ${need.id}`)
    } else {
      missing.push(need.id)
    }
  }
  return { matched, total: requiredPorts.length, missing, reasons }
}

function featureCompatibility(
  capability: ObjectCapability,
  required: string[] | undefined,
): { matched: number; total: number; missing: string[] } {
  if (!required?.length) return { matched: 0, total: 0, missing: [] }
  const text = [
    ...capability.capabilities.map((f) => `${f.id} ${f.name} ${f.description}`),
    ...capability.tags,
    capability.name,
    capability.description,
  ]
    .join(" ")
    .toLowerCase()
  const missing: string[] = []
  let matched = 0
  for (const feature of required) {
    const key = feature.toLowerCase()
    if (
      capability.capabilities.some((f) => f.id === feature || f.id.includes(key)) ||
      text.includes(key)
    ) {
      matched += 1
    } else {
      missing.push(feature)
    }
  }
  return { matched, total: required.length, missing }
}

function classify(
  ports: ReturnType<typeof portCompatibility>,
  features: ReturnType<typeof featureCompatibility>,
  score: number,
): ReuseMatchKind {
  if (ports.total > 0 && ports.matched === 0) return "incompatible"
  if (features.total > 0 && features.matched === 0 && ports.matched === 0) return "incompatible"
  if (ports.total > 0 && ports.matched < ports.total) {
    return ports.matched / ports.total >= 0.5 ? "partial" : "incompatible"
  }
  if (features.total > 0 && features.matched < features.total) return "partial"
  if (score >= 0.7 && (ports.total === 0 || ports.matched === ports.total)) return "exact"
  if (score >= 0.4) return "compatible"
  if (score >= 0.2) return "partial"
  return "incompatible"
}

/**
 * Decide whether an existing catalog Definition should be reused for a planned need.
 * Never mutates the original Definition.
 */
export function resolveReuse(
  catalog: ObjectCapabilityCatalog,
  need: ReuseNeed,
): ReuseResolution {
  const queryText = `${need.name} ${need.description} ${need.objectType ?? ""}`.trim()
  const retrieval = retrieveCapabilities(catalog, {
    text: queryText,
    objectType: need.objectType,
    requiredFeatures: need.requiredCapabilities,
    requiredPorts: need.requiredPorts?.map((port) => ({
      direction: port.direction,
      kind: port.kind,
      dataType: port.dataType,
    })),
    topK: 5,
  })

  const best = retrieval[0]
  if (!best) {
    return {
      kind: "incompatible",
      score: 0,
      reasons: ["no catalog candidate"],
      warnings: [],
      shouldReuse: false,
    }
  }

  const ports = portCompatibility(best.capability, need.requiredPorts)
  const features = featureCompatibility(best.capability, need.requiredCapabilities)
  const kind = classify(ports, features, best.score)
  const warnings = [...best.warnings]
  if (ports.missing.length) warnings.push(`missing ports: ${ports.missing.join(", ")}`)
  if (features.missing.length) warnings.push(`missing features: ${features.missing.join(", ")}`)

  // Display vs sensor guard
  if (
    /sensor|measure|传感|测量/i.test(queryText) &&
    /display|显示/i.test(best.capability.name) &&
    !best.capability.capabilities.some((f) => f.id.startsWith("measure-"))
  ) {
    return {
      kind: "incompatible",
      definitionId: best.capability.definitionId,
      capability: best.capability,
      score: best.score,
      reasons: best.matchReasons,
      warnings: [...warnings, "refusing display object for measurement need"],
      shouldReuse: false,
    }
  }

  return {
    kind,
    definitionId: best.capability.definitionId,
    capability: best.capability,
    score: best.score,
    reasons: [...best.matchReasons, ...ports.reasons],
    warnings,
    shouldReuse: kind === "exact" || kind === "compatible",
  }
}

export function resolveReuseForPlannedObject(
  catalog: ObjectCapabilityCatalog,
  planned: PlannedObject,
): ReuseResolution {
  return resolveReuse(catalog, {
    name: planned.name,
    description: planned.description,
    objectType: planned.objectType,
    requiredCapabilities: planned.requiredCapabilities,
    requiredPorts: planned.ports,
  })
}

export function formatReuseReport(resolution: ReuseResolution): string {
  if (!resolution.definitionId) {
    return "来源：将生成新 Definition（目录中无合适对象）"
  }
  const lines = [
    `来源：${resolution.shouldReuse ? "复用已有 Definition" : "不建议复用"}`,
    `匹配：${resolution.kind}（score=${resolution.score}）`,
    `Definition：${resolution.definitionId}`,
  ]
  if (resolution.reasons.length) {
    lines.push("匹配原因：")
    for (const reason of resolution.reasons.slice(0, 5)) lines.push(`- ${reason}`)
  }
  if (resolution.warnings.length) {
    lines.push("限制 / 警告：")
    for (const warning of resolution.warnings.slice(0, 5)) lines.push(`- ${warning}`)
  }
  lines.push("实例：本次组合创建独立 Instance（不共享 Runtime State）。")
  return lines.join("\n")
}

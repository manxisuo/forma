import { isRecord, type ValidationIssue } from "./validate"

/** Outcome of building domain state from a blueprint (before identity/descriptor are attached). */
export type BuildStateResult<TState> =
  { ok: true; state: TState; assumptions: string[] } | { ok: false; issues: ValidationIssue[] }

export interface NumberFieldSpec {
  key: string
  /** Alternate accepted spellings (e.g. `stiffness` -> `k`). */
  aliases?: string[]
  default: number
  min: number
  max: number
}

type Bag = Record<string, unknown> | undefined

/** Reject keys outside the allowed list so typos / invented fields never pass silently. */
export function rejectUnknownKeys(
  bag: Bag,
  allowed: string[],
  basePath: string,
  issues: ValidationIssue[],
  hintFor?: (key: string) => string | undefined,
): void {
  if (!bag) return
  for (const key of Object.keys(bag)) {
    if (allowed.includes(key)) continue
    issues.push({
      code: "unknown_field",
      path: `${basePath}.${key}`,
      message: `unknown field "${key}"`,
      hint: hintFor?.(key) ?? `allowed: ${allowed.join(", ") || "(none)"}`,
    })
  }
}

/** Read a bounded finite number (canonical key or alias). Missing -> default. Out of range -> issue. */
export function readNumberField(
  bag: Bag,
  spec: NumberFieldSpec,
  basePath: string,
  issues: ValidationIssue[],
): number {
  const names = [spec.key, ...(spec.aliases ?? [])]
  const present = bag ? names.filter((name) => bag[name] !== undefined) : []
  if (present.length === 0) return spec.default

  const path = `${basePath}.${present[0]}`
  const values = present.map((name) => (bag as Record<string, unknown>)[name])
  if (present.length > 1 && values.some((value) => value !== values[0])) {
    issues.push({
      code: "authority_conflict",
      path,
      message: `${present.join(" and ")} are aliases but have different values`,
      hint: `provide only "${spec.key}"`,
    })
    return spec.default
  }

  const value = values[0]
  if (typeof value !== "number") {
    issues.push({
      code: "type_mismatch",
      path,
      message: `expected number, got ${typeof value}`,
    })
    return spec.default
  }
  if (!Number.isFinite(value)) {
    issues.push({ code: "non_finite", path, message: "number must be finite" })
    return spec.default
  }
  if (value < spec.min || value > spec.max) {
    issues.push({
      code: "out_of_range",
      path,
      message: `${present[0]}=${value} outside [${spec.min}, ${spec.max}]`,
      hint: "values are rejected, not clamped",
    })
    return spec.default
  }
  return value
}

export function readBooleanField(
  bag: Bag,
  key: string,
  fallback: boolean,
  basePath: string,
  issues: ValidationIssue[],
): boolean {
  const value = bag?.[key]
  if (value === undefined) return fallback
  if (typeof value !== "boolean") {
    issues.push({
      code: "type_mismatch",
      path: `${basePath}.${key}`,
      message: `expected boolean, got ${typeof value}`,
    })
    return fallback
  }
  return value
}

export function readEnumField<T extends string>(
  bag: Bag,
  key: string,
  options: readonly T[],
  fallback: T,
  basePath: string,
  issues: ValidationIssue[],
): T {
  const value = bag?.[key]
  if (value === undefined) return fallback
  if (typeof value !== "string" || !options.includes(value as T)) {
    issues.push({
      code: "invalid_type",
      path: `${basePath}.${key}`,
      message: `expected one of ${options.join(" | ")}, got ${JSON.stringify(value)}`,
    })
    return fallback
  }
  return value as T
}

export { isRecord }

export function fmt(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return "—"
  return n.toFixed(digits)
}

export function deg(rad: number | null, digits = 1): string {
  if (rad == null || !Number.isFinite(rad)) return "—"
  return `${((rad * 180) / Math.PI).toFixed(digits)}°`
}

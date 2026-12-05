import type { ObjectDescriptor, PropertyDef, PropertyValue } from "./descriptor"
import type { PropertyRow } from "./types"
import { fmt } from "@/shared/lib/format"

/** Build inspector rows from descriptor contract (shared across experiments). */
export function descriptorPropertyRows(descriptor: ObjectDescriptor): PropertyRow[] {
  return descriptor.propertyDefs.map((def) => {
    const raw = descriptor.properties[def.key]
    return {
      label: def.label,
      value: formatPropertyValue(def, raw),
      unit: def.type === "boolean" ? undefined : def.unit,
    }
  })
}

export function formatPropertyValue(def: PropertyDef, value: PropertyValue | undefined): string {
  if (value == null) return "—"
  if (def.type === "boolean") return value ? "是" : "否"
  if (def.type === "number" && typeof value === "number") {
    const digits = def.step != null && def.step < 0.1 ? 3 : 2
    return fmt(value, digits)
  }
  return String(value)
}

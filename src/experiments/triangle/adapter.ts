import type { ObjectAdapter } from "@/core/object/adapter"
import {
  applyTrianglePatch,
  describeTriangle,
  materializeTriangle,
  validateTriangleDomain,
} from "./descriptor"
import type { TriangleState } from "./model"

export const triangleAdapter: ObjectAdapter<TriangleState> = {
  id: "triangle-demo",
  kind: "geometry",
  describe: describeTriangle,
  validateDomain: validateTriangleDomain,
  materialize: materializeTriangle,
  applyPatch: applyTrianglePatch,
}

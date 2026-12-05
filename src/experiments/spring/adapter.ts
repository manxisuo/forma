import type { ObjectAdapter } from "@/core/object/adapter"
import {
  applySpringPatch,
  describeSpring,
  materializeSpring,
  validateSpringDomain,
} from "./descriptor"
import type { SpringState } from "./model"

export const springAdapter: ObjectAdapter<SpringState> = {
  typeId: "spring-oscillator",
  kind: "dynamics",
  describe: describeSpring,
  validateDomain: validateSpringDomain,
  materialize: materializeSpring,
  applyPatch: applySpringPatch,
}

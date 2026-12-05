import type { ObjectAdapter } from "@/core/object/adapter"
import { applyTcpPatch, describeTcp, materializeTcp, validateTcpDomain } from "./descriptor"
import type { TcpRuntimeState } from "./model"

export const tcpAdapter: ObjectAdapter<TcpRuntimeState> = {
  typeId: "tcp-state-machine",
  kind: "state-machine",
  describe: describeTcp,
  validateDomain: validateTcpDomain,
  materialize: materializeTcp,
  applyPatch: applyTcpPatch,
}

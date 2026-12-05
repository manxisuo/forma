import {
  DeclarativeObjectRuntime,
  tryCreateRuntime,
  tryRestoreRuntime,
} from "@/core/declarative/runtime"
import type { DeclarativeState, Value } from "@/core/declarative/types"
import { generateObjectId } from "@/core/object/ids"
import { COMPOSITION_LIMITS } from "./limits"
import {
  type CompositeInstanceState,
  type CompositeObjectDefinition,
  type ObjectConnection,
  type ObjectPort,
  type PropagationEntry,
} from "./types"
import { formatCompositionIssues, validateComposition } from "./validate"

export type CompositeCreation =
  { ok: true; runtime: CompositeRuntime } | { ok: false; message: string }

function readPort(runtime: DeclarativeObjectRuntime, port: ObjectPort): Value | undefined {
  const snap = runtime.getSnapshot()
  const env = runtime.getEnv()
  switch (port.bind.kind) {
    case "currentState":
      return snap.currentState
    case "running":
      return snap.running
    case "parameter":
      return snap.parameters[port.bind.key]
    case "variable":
      return snap.variables[port.bind.key]
    case "computed":
      return env[port.bind.key] as Value | undefined
    case "force-state":
      return undefined
  }
}

/**
 * Minimal composition runtime: independent declarative children + control bindings.
 * Shared host clock calls tick(dt); composition applies control rules after each child tick.
 */
export class CompositeRuntime {
  readonly id: string
  name: string
  readonly definition: CompositeObjectDefinition
  version = 0
  private running: boolean
  private time = 0
  private readonly children = new Map<string, DeclarativeObjectRuntime>()
  private log: PropagationEntry[] = []
  private logSeq = 0
  private disposed = false
  private applyingControl = false

  private constructor(
    definition: CompositeObjectDefinition,
    children: Map<string, DeclarativeObjectRuntime>,
    identity: { id: string; name: string },
    running: boolean,
    time: number,
  ) {
    this.definition = definition
    this.children = children
    this.id = identity.id
    this.name = identity.name
    this.running = running
    this.time = time
  }

  static create(
    input: unknown,
    options: { id?: string; name?: string; startRunning?: boolean } = {},
  ): CompositeCreation {
    const validated = validateComposition(input)
    if (!validated.ok || !validated.definition) {
      return { ok: false, message: formatCompositionIssues(validated.issues) }
    }
    const definition = validated.definition
    const children = new Map<string, DeclarativeObjectRuntime>()
    for (const child of definition.children) {
      const created = tryCreateRuntime(JSON.parse(JSON.stringify(child.definition)), {
        id: `${options.id ?? "comp"}-${child.childId}`,
        name: child.label,
      })
      if (!created.ok) {
        for (const runtime of children.values()) runtime.dispose()
        return { ok: false, message: `${child.childId}: ${created.message}` }
      }
      // Children start paused; composition resume controls them via bindings / pauseAll.
      created.runtime.pause()
      children.set(child.childId, created.runtime)
    }
    const runtime = new CompositeRuntime(
      definition,
      children,
      {
        id: options.id ?? generateObjectId(),
        name: options.name ?? definition.metadata.name,
      },
      options.startRunning ?? false,
      0,
    )
    // Apply control once so initial vehicle state shapes the pedestrian.
    runtime.applyControls()
    return { ok: true, runtime }
  }

  static restore(input: unknown, identity?: { id?: string; name?: string }): CompositeCreation {
    if (typeof input !== "object" || input === null) {
      return { ok: false, message: "composite state must be an object" }
    }
    const raw = input as Partial<CompositeInstanceState>
    const validated = validateComposition(raw.definition)
    if (!validated.ok || !validated.definition) {
      return { ok: false, message: formatCompositionIssues(validated.issues) }
    }
    const definition = validated.definition
    const childStates = raw.childStates ?? {}
    const children = new Map<string, DeclarativeObjectRuntime>()
    for (const child of definition.children) {
      const state = childStates[child.childId]
      if (!state) {
        for (const runtime of children.values()) runtime.dispose()
        return { ok: false, message: `missing child state "${child.childId}"` }
      }
      const restored = tryRestoreRuntime(state, {
        id: `${identity?.id ?? "comp"}-${child.childId}`,
        name: child.label,
      })
      if (!restored.ok) {
        for (const runtime of children.values()) runtime.dispose()
        return { ok: false, message: `${child.childId}: ${restored.message}` }
      }
      children.set(child.childId, restored.runtime)
    }
    return {
      ok: true,
      runtime: new CompositeRuntime(
        definition,
        children,
        {
          id: identity?.id ?? generateObjectId(),
          name: identity?.name ?? definition.metadata.name,
        },
        raw.running === true,
        typeof raw.time === "number" && Number.isFinite(raw.time) ? raw.time : 0,
      ),
    }
  }

  get isRunning(): boolean {
    return this.running
  }

  get isDisposed(): boolean {
    return this.disposed
  }

  childIds(): string[] {
    return this.definition.children.map((c) => c.childId)
  }

  getChild(childId: string): DeclarativeObjectRuntime | undefined {
    return this.children.get(childId)
  }

  getChildSnapshot(childId: string): DeclarativeState | undefined {
    return this.children.get(childId)?.getSnapshot()
  }

  propagationLog(): PropagationEntry[] {
    return this.log.map((entry) => ({ ...entry }))
  }

  getSnapshot(): CompositeInstanceState {
    const childStates: Record<string, DeclarativeState> = {}
    for (const [id, runtime] of this.children) {
      childStates[id] = runtime.getSnapshot()
    }
    return {
      compositionId: this.definition.compositionId,
      definition: this.definition,
      childStates,
      running: this.running,
      time: this.time,
    }
  }

  pauseAll(): void {
    if (this.disposed) return
    this.running = false
    for (const child of this.children.values()) child.pause()
    this.version += 1
  }

  resumeAll(): void {
    if (this.disposed) return
    this.running = true
    // Control bindings decide which children actually run.
    this.applyControls()
    this.version += 1
  }

  resetAll(): void {
    if (this.disposed) return
    this.time = 0
    this.running = false
    this.log = []
    for (const child of this.children.values()) {
      child.reset()
      child.pause()
    }
    this.applyControls()
    this.version += 1
  }

  /**
   * Advance composition time. When composition is running, tick every child then apply controls.
   * When paused, still apply controls so forced holds stay consistent if a child was manually advanced.
   */
  tick(dt: number): void {
    if (this.disposed || dt <= 0) return
    if (this.running) {
      this.time += dt
      for (const child of this.children.values()) {
        child.tick(dt)
      }
    }
    this.applyControls()
    this.version += 1
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.running = false
    for (const child of this.children.values()) child.dispose()
    this.children.clear()
  }

  private findPort(childId: string, portId: string): ObjectPort | undefined {
    return this.definition.children
      .find((c) => c.childId === childId)
      ?.ports.find((p) => p.id === portId)
  }

  private applyControls(depth = 0): void {
    if (this.disposed || this.applyingControl) return
    if (depth > COMPOSITION_LIMITS.maxControlDepth) return
    this.applyingControl = true
    try {
      for (const connection of this.definition.connections) {
        this.applyConnection(connection)
      }
    } finally {
      this.applyingControl = false
    }
  }

  private applyConnection(connection: ObjectConnection): void {
    const source = this.children.get(connection.from.childId)
    const target = this.children.get(connection.to.childId)
    const fromPort = this.findPort(connection.from.childId, connection.from.portId)
    if (!source || !target || !fromPort) return

    const value = readPort(source, fromPort)
    if (value === undefined) return

    for (const rule of connection.rules) {
      if (rule.when.equals !== value) continue
      let ok = true
      let message = ""
      let action = ""
      if (rule.then.kind === "force-state") {
        action = `force-state ${rule.then.state}`
        const result = target.forceState(rule.then.state)
        ok = result.ok
        message = result.message
      } else {
        action = `set-running ${rule.then.running}`
        // Only allow children to run when the composition itself is running.
        const want = this.running && rule.then.running
        const result = want ? target.resume() : target.pause()
        ok = result.ok
        message = result.message
      }
      this.pushLog({
        connectionId: connection.id,
        from: `${connection.from.childId}.${connection.from.portId}`,
        to: `${connection.to.childId}.${connection.to.portId}`,
        sourceValue: value,
        action,
        ok,
        message,
      })
    }
  }

  private pushLog(entry: Omit<PropagationEntry, "id" | "at">): void {
    this.logSeq += 1
    this.log.unshift({
      id: this.logSeq,
      at: this.time,
      ...entry,
    })
    if (this.log.length > COMPOSITION_LIMITS.maxPropagationLog) {
      this.log.length = COMPOSITION_LIMITS.maxPropagationLog
    }
  }
}

export function createCompositeRuntime(
  input: unknown,
  options?: { id?: string; name?: string; startRunning?: boolean },
): CompositeRuntime {
  const result = CompositeRuntime.create(input, options)
  if (!result.ok) throw new Error(result.message)
  return result.runtime
}

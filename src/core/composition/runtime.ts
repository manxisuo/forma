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
  type ConnectionType,
  type ControlMode,
  type ObjectConnection,
  type ObjectPort,
  type PropagationEntry,
  type PropagationStatus,
} from "./types"
import { formatCompositionIssues, validateComposition } from "./validate"

export type CompositeCreation =
  { ok: true; runtime: CompositeRuntime } | { ok: false; message: string }

interface ConnectionTrack {
  lastSourceValue: Value | undefined
  lastActionKey: string | undefined
}

interface ControlOwner {
  connectionId: string
  targetChildId: string
  targetPortId: string
}

interface EventPropagationContext {
  eventId: string
  originChildId: string
  originPortId: string
  depth: number
  visitedConnections: Set<string>
  processedCount: number
}

interface QueuedEvent {
  connection: ObjectConnection
  payload: Value
  depth: number
  context: EventPropagationContext
}

function readPort(runtime: DeclarativeObjectRuntime, port: ObjectPort): Value | undefined {
  const snap = runtime.getSnapshot()
  const env = runtime.getEnv()
  switch (port.bind.kind) {
    case "currentState":
    case "state-changed":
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
    case "accept-event":
      return undefined
  }
}

/**
 * Composition runtime: independent declarative children + data/event/control routers.
 * Host clock calls tick(dt); composition propagates connections after each child tick.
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
  private applying = false
  /** Suppress propagation logs (restore / internal rebuild). */
  private quiet = false
  private readonly tracks = new Map<string, ConnectionTrack>()
  private readonly controlOwners = new Map<string, ControlOwner>()
  private readonly childControlMode = new Map<string, ControlMode>()
  private readonly lastChildState = new Map<string, string>()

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
    for (const conn of definition.connections) {
      this.tracks.set(conn.id, { lastSourceValue: undefined, lastActionKey: undefined })
    }
    for (const child of definition.children) {
      this.childControlMode.set(child.childId, "autonomous")
      const snap = children.get(child.childId)?.getSnapshot()
      this.lastChildState.set(child.childId, snap?.currentState ?? "")
    }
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
    runtime.propagate(true)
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
    // Restore always enters a safe paused composition; child snapshots keep their own flags.
    const runtime = new CompositeRuntime(
      definition,
      children,
      {
        id: identity?.id ?? generateObjectId(),
        name: identity?.name ?? definition.metadata.name,
      },
      false,
      typeof raw.time === "number" && Number.isFinite(raw.time) ? raw.time : 0,
    )
    try {
      runtime.syncAfterRestore()
    } catch (error) {
      runtime.dispose()
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      }
    }
    return { ok: true, runtime }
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

  getControlMode(childId: string): ControlMode {
    return this.childControlMode.get(childId) ?? "autonomous"
  }

  /** Connection id that currently owns a target port, if any. */
  getControlOwner(childId: string, portId: string): string | undefined {
    return this.controlOwners.get(`${childId}::${portId}`)?.connectionId
  }

  propagationLog(): PropagationEntry[] {
    return this.log.map((entry) => ({ ...entry }))
  }

  /**
   * Mark a meaningful external mutation (inspector / scene event) so UI can publish
   * without waiting for a running clock tick.
   */
  notifyExternalChange(): void {
    if (this.disposed) return
    this.propagate(false)
    this.version += 1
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
    // Resume autonomous children; control bindings may pause/force others during propagate.
    for (const [childId, child] of this.children) {
      if (this.childControlMode.get(childId) !== "externally-controlled") {
        child.resume()
      }
    }
    this.propagate(true)
    this.version += 1
  }

  resetAll(): void {
    if (this.disposed) return
    this.time = 0
    this.running = false
    this.log = []
    this.controlOwners.clear()
    for (const id of this.childControlMode.keys()) {
      this.childControlMode.set(id, "autonomous")
    }
    for (const track of this.tracks.values()) {
      track.lastSourceValue = undefined
      track.lastActionKey = undefined
    }
    for (const [childId, child] of this.children) {
      child.reset()
      child.pause()
      this.lastChildState.set(childId, child.getSnapshot().currentState)
    }
    this.propagate(true)
    this.version += 1
  }

  /**
   * Advance composition time while running. Paused ticks are no-ops: no time, no
   * propagate, no version bump (external edits use notifyExternalChange instead).
   */
  tick(dt: number): void {
    if (this.disposed || dt <= 0 || !this.running) return
    this.time += dt
    for (const [childId, child] of this.children) {
      try {
        child.tick(dt)
      } catch (error) {
        this.pushLog({
          connectionId: "*",
          type: "control",
          from: childId,
          to: childId,
          action: "child-tick",
          status: "failed",
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }
    this.propagate(false)
    this.version += 1
  }

  /** Rebuild derived connection state after restore (quiet, no event edges). */
  private syncAfterRestore(): void {
    this.quiet = true
    try {
      this.controlOwners.clear()
      for (const id of this.childControlMode.keys()) {
        this.childControlMode.set(id, "autonomous")
      }
      for (const track of this.tracks.values()) {
        track.lastSourceValue = undefined
        track.lastActionKey = undefined
      }
      this.log = []
      this.logSeq = 0
      this.propagate(true)
    } finally {
      this.quiet = false
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.running = false
    for (const child of this.children.values()) child.dispose()
    this.children.clear()
    this.controlOwners.clear()
    this.tracks.clear()
  }

  private findPort(childId: string, portId: string): ObjectPort | undefined {
    return this.definition.children
      .find((c) => c.childId === childId)
      ?.ports.find((p) => p.id === portId)
  }

  private propagate(force: boolean): void {
    if (this.disposed || this.applying) return
    this.applying = true
    try {
      const prevStates = new Map(this.lastChildState)
      for (const [childId, child] of this.children) {
        this.lastChildState.set(childId, child.getSnapshot().currentState)
      }

      for (const connection of this.definition.connections) {
        if (connection.enabled === false) continue
        try {
          if (connection.type === "control") this.applyControl(connection, force)
          else if (connection.type === "data") this.applyData(connection, force)
        } catch (error) {
          this.record(
            connection,
            undefined,
            "propagate",
            "failed",
            error instanceof Error ? error.message : String(error),
            true,
          )
        }
      }

      // Edge-triggered events use a shared budgeted queue (cascades share one context tree).
      if (!force) this.drainEventQueue(prevStates)
      else {
        // After force sync, align edge baselines without firing.
        for (const [childId, child] of this.children) {
          this.lastChildState.set(childId, child.getSnapshot().currentState)
        }
      }
    } finally {
      this.applying = false
    }
  }

  private drainEventQueue(initialPrev: Map<string, string>): void {
    const queue: QueuedEvent[] = []
    for (const connection of this.definition.connections) {
      if (connection.enabled === false || connection.type !== "event") continue
      const prev = initialPrev.get(connection.from.childId)
      const current = this.children.get(connection.from.childId)?.getSnapshot().currentState
      if (prev === undefined || prev === "" || current === undefined || prev === current) continue
      const context: EventPropagationContext = {
        eventId: `${connection.id}:${prev}->${current}`,
        originChildId: connection.from.childId,
        originPortId: connection.from.portId,
        depth: 0,
        visitedConnections: new Set(),
        processedCount: 0,
      }
      queue.push({ connection, payload: current, depth: 0, context })
    }

    while (queue.length > 0) {
      const item = queue.shift()!
      const { connection, payload, context } = item

      if (item.depth > COMPOSITION_LIMITS.maxEventDepth) {
        this.recordEventGuard(connection, payload, context, "max event depth exceeded")
        continue
      }
      if (context.processedCount >= COMPOSITION_LIMITS.maxEventProcessed) {
        this.recordEventGuard(connection, payload, context, "max event processed exceeded")
        continue
      }
      if (context.visitedConnections.size >= COMPOSITION_LIMITS.maxEventConnectionVisits) {
        this.recordEventGuard(connection, payload, context, "max event connection visits exceeded")
        continue
      }
      if (context.visitedConnections.has(connection.id)) {
        this.recordEventGuard(connection, payload, context, "event cycle detected")
        continue
      }

      context.visitedConnections.add(connection.id)
      context.depth = item.depth
      const beforeStates = new Map<string, string>()
      for (const [id, child] of this.children) {
        beforeStates.set(id, child.getSnapshot().currentState)
      }

      const fired = this.dispatchEventConnection(connection, payload)
      context.processedCount += 1
      if (!fired) continue

      // Enqueue cascading edges from children whose state changed due to this dispatch.
      for (const [childId, child] of this.children) {
        const after = child.getSnapshot().currentState
        const before = beforeStates.get(childId)
        if (before === undefined || before === after) continue
        this.lastChildState.set(childId, after)
        for (const next of this.definition.connections) {
          if (next.enabled === false || next.type !== "event") continue
          if (next.from.childId !== childId) continue
          // Share the same context so depth/visit/processed budgets apply to the whole cascade.
          queue.push({
            connection: next,
            payload: after,
            depth: item.depth + 1,
            context,
          })
        }
      }
    }
  }

  private recordEventGuard(
    connection: ObjectConnection,
    payload: Value,
    context: EventPropagationContext,
    reason: string,
  ): void {
    this.record(
      connection,
      payload,
      "event-guard",
      "failed",
      `${reason} (eventId=${context.eventId}, depth=${context.depth}, processed=${context.processedCount}, visits=${context.visitedConnections.size}, origin=${context.originChildId}.${context.originPortId})`,
      true,
    )
  }

  /** @returns true when a target dispatch was attempted */
  private dispatchEventConnection(connection: ObjectConnection, payload: Value): boolean {
    const target = this.children.get(connection.to.childId)
    const toPort = this.findPort(connection.to.childId, connection.to.portId)
    if (!target || !toPort) {
      this.record(connection, payload, "dispatch", "failed", "missing target", true)
      return false
    }
    if (toPort.bind.kind !== "accept-event") {
      this.record(
        connection,
        payload,
        "dispatch",
        "failed",
        `unsupported event target ${toPort.bind.kind}`,
        true,
      )
      return false
    }

    let eventName = toPort.bind.event
    if (connection.eventMap && connection.eventMap.length > 0) {
      const mapped = connection.eventMap.find((rule) => rule.when.equals === payload)
      if (!mapped) {
        this.record(connection, payload, "dispatch", "ignored", "no eventMap match", false)
        return false
      }
      eventName = mapped.dispatch
    }

    const track = this.tracks.get(connection.id)
    if (track) {
      track.lastActionKey = `dispatch:${eventName}:${payload}`
      track.lastSourceValue = payload
    }
    const result = target.dispatch(eventName)
    const status: PropagationStatus = !result.ok
      ? "failed"
      : result.handled
        ? "applied"
        : "unchanged"
    this.record(connection, payload, `dispatch ${eventName}`, status, result.message, true)
    return result.ok
  }

  // ---------------------------------------------------------------------------
  // Control
  // ---------------------------------------------------------------------------

  private applyControl(connection: ObjectConnection, force: boolean): void {
    const source = this.children.get(connection.from.childId)
    const target = this.children.get(connection.to.childId)
    const fromPort = this.findPort(connection.from.childId, connection.from.portId)
    const toPort = this.findPort(connection.to.childId, connection.to.portId)
    if (!source || !target || !fromPort || !toPort) return

    const value = readPort(source, fromPort)
    if (value === undefined) return

    const track = this.tracks.get(connection.id)!
    const valueChanged = track.lastSourceValue !== value
    track.lastSourceValue = value

    const rules = connection.rules ?? []
    const matched = rules.find((rule) => rule.when.equals === value)
    if (!matched) {
      if (valueChanged || force) {
        this.maybeReleaseOwnership(connection, "no-matching-rule")
      }
      return
    }

    if (matched.then.kind === "release") {
      const actionKey = "release"
      if (!force && !valueChanged && track.lastActionKey === actionKey) return
      this.releaseOwnership(connection.id, "rule-release")
      track.lastActionKey = actionKey
      this.record(connection, value, actionKey, "applied", "control released", true)
      return
    }

    const actionKey =
      matched.then.kind === "force-state"
        ? `force-state:${matched.then.state}`
        : `set-running:${matched.then.running}`

    if (!force && !valueChanged && track.lastActionKey === actionKey) return

    const ownerKey = `${connection.to.childId}::${connection.to.portId}`
    const existing = this.controlOwners.get(ownerKey)
    if (existing && existing.connectionId !== connection.id) {
      this.record(
        connection,
        value,
        actionKey,
        "ignored",
        `owned by ${existing.connectionId}`,
        true,
      )
      return
    }

    let status: PropagationStatus = "unchanged"
    let message = ""
    let action = actionKey

    if (matched.then.kind === "force-state") {
      if (toPort.bind.kind !== "force-state") {
        this.record(connection, value, actionKey, "failed", "target is not force-state", true)
        return
      }
      action = `force-state ${matched.then.state}`
      const result = target.forceState(matched.then.state)
      if (!result.ok) {
        this.record(connection, value, action, "failed", result.message, true)
        return
      }
      status = result.handled ? "applied" : "unchanged"
      message = result.message
    } else {
      const want = this.running && matched.then.running
      action = `set-running ${want}`
      const result = want ? target.resume() : target.pause()
      if (!result.ok) {
        this.record(connection, value, action, "failed", result.message, true)
        return
      }
      status = result.handled ? "applied" : "unchanged"
      message = result.message
      // Allowing the child to run is a soft release of the running gate.
      if (matched.then.running) {
        this.controlOwners.delete(ownerKey)
        const stillOwned = [...this.controlOwners.values()].some(
          (o) => o.targetChildId === connection.to.childId,
        )
        if (!stillOwned) this.childControlMode.set(connection.to.childId, "autonomous")
        track.lastActionKey = actionKey
        this.record(connection, value, action, status, message, status === "applied" || force)
        return
      }
    }

    this.controlOwners.set(ownerKey, {
      connectionId: connection.id,
      targetChildId: connection.to.childId,
      targetPortId: connection.to.portId,
    })
    this.childControlMode.set(connection.to.childId, "externally-controlled")
    track.lastActionKey = actionKey
    this.record(connection, value, action, status, message, status === "applied" || force)
  }

  private maybeReleaseOwnership(connection: ObjectConnection, reason: string): void {
    const ownerKey = `${connection.to.childId}::${connection.to.portId}`
    const existing = this.controlOwners.get(ownerKey)
    if (existing?.connectionId === connection.id) {
      this.releaseOwnership(connection.id, reason)
    }
  }

  private releaseOwnership(connectionId: string, reason: string): void {
    for (const [key, owner] of [...this.controlOwners.entries()]) {
      if (owner.connectionId !== connectionId) continue
      this.controlOwners.delete(key)
      const stillOwned = [...this.controlOwners.values()].some(
        (o) => o.targetChildId === owner.targetChildId,
      )
      if (!stillOwned) {
        this.childControlMode.set(owner.targetChildId, "autonomous")
      }
      this.pushLog({
        connectionId,
        type: "control",
        from: connectionId,
        to: `${owner.targetChildId}.${owner.targetPortId}`,
        action: "release",
        status: "applied",
        ok: true,
        message: reason,
      })
    }
  }

  // ---------------------------------------------------------------------------
  // Data
  // ---------------------------------------------------------------------------

  private applyData(connection: ObjectConnection, force: boolean): void {
    const source = this.children.get(connection.from.childId)
    const target = this.children.get(connection.to.childId)
    const fromPort = this.findPort(connection.from.childId, connection.from.portId)
    const toPort = this.findPort(connection.to.childId, connection.to.portId)
    if (!source || !target || !fromPort || !toPort) return

    const value = readPort(source, fromPort)
    if (value === undefined) return

    const track = this.tracks.get(connection.id)!
    if (
      !force &&
      track.lastSourceValue === value &&
      track.lastActionKey === `write:${String(value)}`
    ) {
      return
    }
    track.lastSourceValue = value

    let result: { ok: boolean; handled: boolean; message: string }
    if (toPort.bind.kind === "variable") {
      result = target.setVariable(toPort.bind.key, value)
    } else if (toPort.bind.kind === "parameter") {
      result = target.setParameter(toPort.bind.key, value)
    } else {
      this.record(
        connection,
        value,
        "write",
        "failed",
        `unsupported data target ${toPort.bind.kind}`,
        true,
      )
      return
    }

    if (!result.ok) {
      this.record(connection, value, "write", "failed", result.message, true)
      return
    }

    const status: PropagationStatus = result.handled ? "applied" : "unchanged"
    track.lastActionKey = `write:${String(value)}`
    // Continuous numeric streams would flood the log; only surface first sync.
    this.record(connection, value, "write", status, result.message, force && status === "applied")
  }

  // ---------------------------------------------------------------------------
  // Logging
  // ---------------------------------------------------------------------------

  private record(
    connection: ObjectConnection,
    sourceValue: Value | undefined,
    action: string,
    status: PropagationStatus,
    message: string,
    shouldLog: boolean,
  ): void {
    if (this.quiet || !shouldLog) return
    // Surface applied + failed only — unchanged/ignored stay silent to avoid tick spam.
    if (status !== "applied" && status !== "failed" && status !== "ignored") return
    // ignored ownership conflicts are worth logging once; no-match is silent.
    if (status === "ignored" && message.startsWith("no-matching")) return
    this.pushLog({
      connectionId: connection.id,
      type: connection.type,
      from: `${connection.from.childId}.${connection.from.portId}`,
      to: `${connection.to.childId}.${connection.to.portId}`,
      sourceValue,
      action,
      status,
      ok: status === "applied",
      message,
    })
  }

  private pushLog(entry: Omit<PropagationEntry, "id" | "at"> & { type: ConnectionType }): void {
    if (this.quiet) return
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

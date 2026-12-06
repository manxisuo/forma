import { CompositeRuntime } from "@/core/composition/runtime"
import type { CompositeInstanceState } from "@/core/composition/types"
import { generateObjectId } from "@/core/object/ids"
import { SimulationClock } from "@/core/simulation/clock"

export type CandidateSessionStatus = "ready" | "running" | "paused" | "disposed"

export type CandidateSessionCreateResult =
  | { ok: true; session: CandidateRuntimeSession }
  | { ok: false; message: string }

export interface CandidateSessionIdentity {
  id?: string
  name?: string
}

function cloneState(state: CompositeInstanceState): CompositeInstanceState {
  return JSON.parse(JSON.stringify(state)) as CompositeInstanceState
}

/**
 * Owns one interactive candidate composition preview: CompositeRuntime + SimulationClock.
 * UI must not create/dispose the runtime directly — use this session.
 */
export class CandidateRuntimeSession {
  readonly id: string
  readonly createdAt: number
  private runtime: CompositeRuntime
  private readonly clock: SimulationClock
  private statusInternal: CandidateSessionStatus = "ready"
  private revision = 0
  private readonly onRevision: ((revision: number) => void) | undefined

  private constructor(
    runtime: CompositeRuntime,
    id: string,
    onRevision?: (revision: number) => void,
  ) {
    this.runtime = runtime
    this.id = id
    this.createdAt = Date.now()
    this.onRevision = onRevision
    this.clock = new SimulationClock(
      (dt) => {
        if (this.statusInternal === "disposed") return
        this.runtime.tick(dt)
      },
      () => this.bump(),
      { dt: 1 / 30 },
    )
  }

  /**
   * Restore a candidate runtime from a generation (or live) snapshot.
   * Starts paused; call startClock() when the preview host mounts.
   */
  static create(
    previewState: CompositeInstanceState,
    identity: CandidateSessionIdentity = {},
    options: { onRevision?: (revision: number) => void } = {},
  ): CandidateSessionCreateResult {
    const id = identity.id?.trim() || `candidate-${generateObjectId().slice(-8)}`
    const name = identity.name?.trim() || previewState.definition.metadata.name || "候选组合"
    let restored: ReturnType<typeof CompositeRuntime.restore>
    try {
      restored = CompositeRuntime.restore(cloneState(previewState), { id, name })
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      }
    }
    if (!restored.ok) return { ok: false, message: restored.message }
    return {
      ok: true,
      session: new CandidateRuntimeSession(restored.runtime, id, options.onRevision),
    }
  }

  get status(): CandidateSessionStatus {
    return this.statusInternal
  }

  get isDisposed(): boolean {
    return this.statusInternal === "disposed"
  }

  getRevision(): number {
    return this.revision
  }

  /** Underlying runtime; throws if disposed. */
  getRuntime(): CompositeRuntime {
    this.assertActive()
    return this.runtime
  }

  /** Start the isolated RAF clock (safe to call more than once). */
  startClock(): void {
    if (this.statusInternal === "disposed") return
    this.clock.start()
  }

  stopClock(): void {
    this.clock.stop()
  }

  resume(): void {
    this.assertActive()
    this.runtime.resumeAll()
    this.statusInternal = "running"
    this.bump()
  }

  pause(): void {
    this.assertActive()
    this.runtime.pauseAll()
    this.statusInternal = "paused"
    this.bump()
  }

  reset(): void {
    this.assertActive()
    this.runtime.resetAll()
    this.statusInternal = "ready"
    this.bump()
  }

  /** Deterministic step for tests (does not require RAF). */
  stepOnce(): void {
    this.assertActive()
    this.clock.stepOnce()
  }

  /** Advance N fixed ticks while composition is running (tests). */
  tickSteps(count: number, dt = 0.25): void {
    this.assertActive()
    for (let i = 0; i < count; i += 1) {
      this.runtime.tick(dt)
    }
    this.bump()
  }

  notifyExternalChange(): void {
    this.assertActive()
    this.runtime.notifyExternalChange()
    this.bump()
  }

  getSnapshot(): CompositeInstanceState {
    this.assertActive()
    return this.runtime.getSnapshot()
  }

  /** Idempotent: stops clock, disposes runtime, blocks further ops. */
  dispose(): void {
    if (this.statusInternal === "disposed") return
    this.clock.stop()
    this.runtime.dispose()
    this.statusInternal = "disposed"
    this.bump()
  }

  private assertActive(): void {
    if (this.statusInternal === "disposed") {
      throw new Error("CandidateRuntimeSession is disposed")
    }
  }

  private bump(): void {
    this.revision += 1
    this.onRevision?.(this.revision)
  }
}

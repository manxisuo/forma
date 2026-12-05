export interface SimulationClockOptions {
  /** Fixed physics step in seconds. */
  dt?: number
  /** Max catch-up steps per animation frame. */
  maxSubSteps?: number
  /** Wall-clock scale; 1 = realtime. */
  timeScale?: number
}

/**
 * Fixed-timestep simulation driver driven by requestAnimationFrame.
 * Domain models only see `step(dt)` — no DOM coupling.
 */
export class SimulationClock {
  readonly dt: number
  readonly maxSubSteps: number
  timeScale: number

  private running = false
  private rafId = 0
  private lastMs = 0
  private accumulator = 0
  private readonly onStep: (dt: number) => void
  private readonly onFrame: (() => void) | null

  constructor(
    onStep: (dt: number) => void,
    onFrame: (() => void) | null = null,
    options: SimulationClockOptions = {},
  ) {
    this.onStep = onStep
    this.onFrame = onFrame
    this.dt = options.dt ?? 1 / 120
    this.maxSubSteps = options.maxSubSteps ?? 8
    this.timeScale = options.timeScale ?? 1
  }

  get isRunning(): boolean {
    return this.running
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.lastMs = performance.now()
    this.accumulator = 0
    this.rafId = requestAnimationFrame(this.tick)
  }

  stop(): void {
    this.running = false
    if (this.rafId) {
      cancelAnimationFrame(this.rafId)
      this.rafId = 0
    }
  }

  /** Advance one fixed step without wall-clock time. */
  stepOnce(): void {
    this.onStep(this.dt)
    this.onFrame?.()
  }

  private tick = (now: number): void => {
    if (!this.running) return

    let frame = (now - this.lastMs) / 1000
    this.lastMs = now
    if (frame > 0.1) frame = 0.1

    this.accumulator += frame * this.timeScale
    let steps = 0
    while (this.accumulator >= this.dt && steps < this.maxSubSteps) {
      this.onStep(this.dt)
      this.accumulator -= this.dt
      steps += 1
    }
    if (steps === this.maxSubSteps) {
      this.accumulator = 0
    }

    this.onFrame?.()
    this.rafId = requestAnimationFrame(this.tick)
  }
}

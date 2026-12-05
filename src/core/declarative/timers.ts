import { evalExpr, type Env } from "./expression"
import type { TimerDef, TimerState } from "./types"

/** Tolerance when comparing accumulated simulated seconds against a deadline. */
export const TIMER_EPSILON = 1e-9

export function emptyTimerState(): TimerState {
  return { fired: {}, accum: {} }
}

export function cloneTimerState(state: TimerState): TimerState {
  return { fired: { ...state.fired }, accum: { ...state.accum } }
}

export interface TimerView {
  timer: TimerDef
  kind: "after" | "every"
  /** Absolute deadline in seconds (after: since state entry; every: interval). */
  duration: number
  /** Seconds until due, never negative. */
  remaining: number
}

export type TimerEvalResult = { ok: true; active: TimerView[] } | { ok: false; error: string }

function evalNumber(expr: Parameters<typeof evalExpr>[0], env: Env, what: string) {
  const result = evalExpr(expr, env)
  if (!result.ok) return { ok: false, error: `${what}: ${result.error}` } as const
  if (typeof result.value !== "number" || !Number.isFinite(result.value) || result.value < 0) {
    return { ok: false, error: `${what} must be a finite number >= 0` } as const
  }
  return { ok: true, value: result.value } as const
}

/**
 * Timers that can currently advance, with seconds until each is due.
 * Gating: `while` must be true; paused runtimes only advance `pauseAware: false` timers.
 * Timers are pure data driven by the runtime's tick(dt), never by setInterval, so they
 * follow the SimulationClock (and pause/resume) exactly.
 */
export function activeTimers(
  timers: readonly TimerDef[],
  state: TimerState,
  env: Env,
  elapsedInState: number,
  running: boolean,
): TimerEvalResult {
  const active: TimerView[] = []
  for (const timer of timers) {
    if (!running && timer.pauseAware !== false) continue
    if (timer.while) {
      const gate = evalExpr(timer.while, env)
      if (!gate.ok) return { ok: false, error: `timer "${timer.id}" while: ${gate.error}` }
      if (gate.value !== true) continue
    }
    if (timer.after) {
      if (state.fired[timer.id]) continue
      const result = evalNumber(timer.after, env, `timer "${timer.id}" after`)
      if (!result.ok) return result
      active.push({
        timer,
        kind: "after",
        duration: result.value,
        remaining: Math.max(0, result.value - elapsedInState),
      })
    } else if (timer.every) {
      const result = evalNumber(timer.every, env, `timer "${timer.id}" every`)
      if (!result.ok) return result
      if (result.value <= 0) return { ok: false, error: `timer "${timer.id}" every must be > 0` }
      active.push({
        timer,
        kind: "every",
        duration: result.value,
        remaining: Math.max(0, result.value - (state.accum[timer.id] ?? 0)),
      })
    }
  }
  return { ok: true, active }
}

export function isDue(view: TimerView): boolean {
  return view.remaining <= TIMER_EPSILON
}

export type RuntimeHandler<T = unknown> = (payload: T) => void

/** Tiny typed pub/sub for experiment ↔ UI signaling. */
export class EventBus {
  private listeners = new Map<string, Set<RuntimeHandler>>()

  on<T = unknown>(type: string, handler: RuntimeHandler<T>): () => void {
    const set = this.listeners.get(type) ?? new Set()
    set.add(handler as RuntimeHandler)
    this.listeners.set(type, set)
    return () => this.off(type, handler as RuntimeHandler)
  }

  off(type: string, handler: RuntimeHandler): void {
    this.listeners.get(type)?.delete(handler)
  }

  emit<T = unknown>(type: string, payload: T): void {
    const set = this.listeners.get(type)
    if (!set) return
    for (const handler of [...set]) {
      handler(payload)
    }
  }

  clear(): void {
    this.listeners.clear()
  }
}

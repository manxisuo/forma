import type { InteractiveObject, LogEntry, PropertyRow } from "@/core/object/types"

export type TcpStateName =
  | "CLOSED"
  | "LISTEN"
  | "SYN_SENT"
  | "SYN_RCVD"
  | "ESTABLISHED"
  | "FIN_WAIT_1"
  | "FIN_WAIT_2"
  | "CLOSE_WAIT"
  | "CLOSING"
  | "LAST_ACK"
  | "TIME_WAIT"

export type TcpEvent =
  | "passive_open"
  | "active_open"
  | "send_syn"
  | "recv_syn"
  | "recv_syn_ack"
  | "recv_ack"
  | "close"
  | "recv_fin"
  | "timeout"
  | "reset"

export interface TcpTransition {
  from: TcpStateName
  event: TcpEvent
  to: TcpStateName
  note: string
}

export interface TcpStructure {
  role: "client" | "server" | "peer"
  transitions: TcpTransition[]
}

export interface TcpRuntimeState {
  current: TcpStateName
  history: LogEntry[]
  seq: number
}

export type TcpSnapshot = InteractiveObject<TcpStructure, TcpRuntimeState>

export const TCP_TRANSITIONS: TcpTransition[] = [
  { from: "CLOSED", event: "passive_open", to: "LISTEN", note: "被动打开，等待连接" },
  { from: "CLOSED", event: "active_open", to: "SYN_SENT", note: "主动打开，发出 SYN" },
  { from: "LISTEN", event: "recv_syn", to: "SYN_RCVD", note: "收到 SYN，回复 SYN+ACK" },
  { from: "LISTEN", event: "close", to: "CLOSED", note: "放弃监听" },
  { from: "SYN_SENT", event: "recv_syn_ack", to: "ESTABLISHED", note: "三次握手完成" },
  { from: "SYN_SENT", event: "recv_syn", to: "SYN_RCVD", note: "同时打开" },
  { from: "SYN_SENT", event: "timeout", to: "CLOSED", note: "握手超时" },
  { from: "SYN_RCVD", event: "recv_ack", to: "ESTABLISHED", note: "收到最终 ACK" },
  { from: "SYN_RCVD", event: "close", to: "FIN_WAIT_1", note: "本地主动关闭" },
  { from: "ESTABLISHED", event: "close", to: "FIN_WAIT_1", note: "本地发起 FIN" },
  { from: "ESTABLISHED", event: "recv_fin", to: "CLOSE_WAIT", note: "对端发起关闭" },
  { from: "FIN_WAIT_1", event: "recv_ack", to: "FIN_WAIT_2", note: "FIN 被确认" },
  { from: "FIN_WAIT_1", event: "recv_fin", to: "CLOSING", note: "同时关闭" },
  { from: "FIN_WAIT_2", event: "recv_fin", to: "TIME_WAIT", note: "收到对端 FIN" },
  { from: "CLOSING", event: "recv_ack", to: "TIME_WAIT", note: "双方 FIN 均确认" },
  { from: "CLOSE_WAIT", event: "close", to: "LAST_ACK", note: "应用关闭，发送 FIN" },
  { from: "LAST_ACK", event: "recv_ack", to: "CLOSED", note: "最终 ACK，连接结束" },
  { from: "TIME_WAIT", event: "timeout", to: "CLOSED", note: "2MSL 超时后释放" },
  { from: "LISTEN", event: "reset", to: "CLOSED", note: "强制复位" },
  { from: "SYN_SENT", event: "reset", to: "CLOSED", note: "强制复位" },
  { from: "SYN_RCVD", event: "reset", to: "CLOSED", note: "强制复位" },
  { from: "ESTABLISHED", event: "reset", to: "CLOSED", note: "强制复位" },
  { from: "FIN_WAIT_1", event: "reset", to: "CLOSED", note: "强制复位" },
  { from: "FIN_WAIT_2", event: "reset", to: "CLOSED", note: "强制复位" },
  { from: "CLOSE_WAIT", event: "reset", to: "CLOSED", note: "强制复位" },
  { from: "CLOSING", event: "reset", to: "CLOSED", note: "强制复位" },
  { from: "LAST_ACK", event: "reset", to: "CLOSED", note: "强制复位" },
  { from: "TIME_WAIT", event: "reset", to: "CLOSED", note: "强制复位" },
]

export const TCP_EVENT_LABELS: Record<TcpEvent, string> = {
  passive_open: "被动打开",
  active_open: "主动打开",
  send_syn: "发送 SYN",
  recv_syn: "收到 SYN",
  recv_syn_ack: "收到 SYN+ACK",
  recv_ack: "收到 ACK",
  close: "关闭 / 发送 FIN",
  recv_fin: "收到 FIN",
  timeout: "超时",
  reset: "复位 RST",
}

export const TCP_NODES: Array<{ id: TcpStateName; x: number; y: number }> = [
  { id: "CLOSED", x: 300, y: 40 },
  { id: "LISTEN", x: 120, y: 120 },
  { id: "SYN_SENT", x: 480, y: 120 },
  { id: "SYN_RCVD", x: 200, y: 210 },
  { id: "ESTABLISHED", x: 300, y: 300 },
  { id: "FIN_WAIT_1", x: 120, y: 390 },
  { id: "CLOSE_WAIT", x: 480, y: 390 },
  { id: "FIN_WAIT_2", x: 80, y: 480 },
  { id: "CLOSING", x: 220, y: 480 },
  { id: "LAST_ACK", x: 480, y: 480 },
  { id: "TIME_WAIT", x: 300, y: 560 },
]

export function createTcpState(): TcpRuntimeState {
  return {
    current: "CLOSED",
    history: [
      {
        id: 1,
        title: "初始化",
        detail: "对象进入 CLOSED",
        tone: "info",
      },
    ],
    seq: 1,
  }
}

export function resetTcp(): TcpRuntimeState {
  return createTcpState()
}

export function availableEvents(state: TcpRuntimeState): TcpEvent[] {
  const events = new Set<TcpEvent>()
  for (const t of TCP_TRANSITIONS) {
    if (t.from === state.current) events.add(t.event)
  }
  return [...events]
}

export function applyTcpEvent(
  state: TcpRuntimeState,
  event: TcpEvent,
): { state: TcpRuntimeState; ok: boolean; message: string } {
  const transition = TCP_TRANSITIONS.find((t) => t.from === state.current && t.event === event)
  const seq = state.seq + 1

  if (!transition) {
    const entry: LogEntry = {
      id: seq,
      title: `拒绝 ${TCP_EVENT_LABELS[event]}`,
      detail: `当前状态 ${state.current} 不允许该事件`,
      tone: "reject",
    }
    return {
      ok: false,
      message: entry.detail,
      state: {
        ...state,
        seq,
        history: [entry, ...state.history].slice(0, 40),
      },
    }
  }

  const entry: LogEntry = {
    id: seq,
    title: `${state.current} → ${transition.to}`,
    detail: `${TCP_EVENT_LABELS[event]} · ${transition.note}`,
    tone: "ok",
  }

  return {
    ok: true,
    message: entry.detail,
    state: {
      current: transition.to,
      seq,
      history: [entry, ...state.history].slice(0, 40),
    },
  }
}

export function toTcpObject(state: TcpRuntimeState): TcpSnapshot {
  return {
    id: "tcp-demo",
    name: "TCP 状态机",
    kind: "state-machine",
    summary: "精简版 TCP 连接状态机，事件驱动状态转换并记录历史。",
    structure: {
      role: "peer",
      transitions: TCP_TRANSITIONS,
    },
    properties: {
      current: state.current,
      historyLength: state.history.length,
      availableEvents: availableEvents(state).length,
    },
    state,
  }
}

export function tcpPropertyRows(state: TcpRuntimeState): PropertyRow[] {
  return [
    { label: "当前状态", value: state.current },
    { label: "可用事件", value: String(availableEvents(state).length) },
    { label: "历史条数", value: String(state.history.length) },
  ]
}

export function uniqueEdges(): Array<{
  from: TcpStateName
  to: TcpStateName
  label: string
}> {
  const map = new Map<string, { from: TcpStateName; to: TcpStateName; label: string }>()
  for (const t of TCP_TRANSITIONS) {
    if (t.event === "reset") continue
    const key = `${t.from}->${t.to}`
    const existing = map.get(key)
    const label = TCP_EVENT_LABELS[t.event]
    if (existing) {
      if (!existing.label.includes(label)) existing.label = `${existing.label} / ${label}`
    } else {
      map.set(key, { from: t.from, to: t.to, label })
    }
  }
  return [...map.values()]
}

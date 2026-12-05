import type { ExperimentMeta } from "./types"

export const EXPERIMENTS: ExperimentMeta[] = [
  {
    id: "triangle",
    title: "交互式三角形",
    kind: "geometry",
    blurb: "几何约束对象：拖动顶点，边长、内角与面积实时联动。",
  },
  {
    id: "spring",
    title: "弹簧振子",
    kind: "dynamics",
    blurb: "连续动态对象：固定步长积分，参数改变会立刻改写运动。",
  },
  {
    id: "tcp",
    title: "TCP 状态机",
    kind: "state-machine",
    blurb: "离散事件对象：按转换规则触发连接、关闭与超时。",
  },
]

export function getExperiment(id: string): ExperimentMeta | undefined {
  return EXPERIMENTS.find((item) => item.id === id)
}

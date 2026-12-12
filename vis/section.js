export const planeAt = (percent) => 5 * (Math.min(100, Math.max(0, percent)) / 100 - 0.5)
export function componentAt(percent) {
  const z = planeAt(percent)
  if (z <= -2.46) return '完整车身'
  if (z < -1.05) return '前桥与转向机构'
  if (z < 1.05) return '乘员舱与动力电池'
  if (z < 2.39) return '后桥与悬架'
  return '双电机底盘'
}

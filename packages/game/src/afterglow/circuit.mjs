import { CatmullRomCurve3, Vector3 } from 'three'

export const laps = 2
export const step = 1 / 120
// The same arc-length samples drive the physics, road meshes and course map.
const line = new CatmullRomCurve3(
  [
    [0, 18, 0],
    [0, 18, -140],
    [0, 18, -280],
    [8, 19, -385],
    [56, 23, -457],
    [171, 29, -501],
    [274, 38, -556],
    [353, 44, -554],
    [419, 45, -495],
    [467, 40, -370],
    [551, 34, -314],
    [628, 30, -299],
    [685, 27, -236],
    [669, 24, -145],
    [593, 21, -75],
    [565, 21, -3],
    [598, 25, 119],
    [559, 30, 217],
    [447, 34, 279],
    [346, 29, 261],
    [234, 22, 188],
    [145, 18, 195],
    [66, 17, 209],
    [11, 17, 164],
    [0, 18, 88],
  ].map((v) => new Vector3(...v)),
  true,
)
line.arcLengthDivisions = 8000
export const length = line.getLength()
export const wrap = (s) => ((s % length) + length) % length
const count = Math.ceil(length)
const points = Array.from({ length: count }, (_, i) => line.getPointAt(i / count))
const at = (i) => points[(i + count) % count]
const samples = points.map((p, i) => {
  const d = at(i + 1)
    .clone()
    .sub(at(i - 1))
    .normalize()
  const a = p
      .clone()
      .sub(at(i - 4))
      .normalize(),
    b = at(i + 4)
      .clone()
      .sub(p)
      .normalize()
  const k = ((a.x * b.z - a.z * b.x) * count) / (4 * length)
  return { p, d, k, grade: d.y, bank: Math.max(-0.095, Math.min(0.095, k * 6)) }
})
export function sample(s) {
  return samples[Math.floor((wrap(s) * count) / length) % count]
}
export function road(s) {
  const n = (wrap(s) * count) / length
  const i = Math.floor(n),
    f = n - i
  const a = samples[i % count],
    b = samples[(i + 1) % count]
  const p = a.p.clone().lerp(b.p, f)
  const forward = a.d.clone().lerp(b.d, f).normalize()
  const right = new Vector3(-forward.z, 0, forward.x)
    .normalize()
    .applyAxisAngle(forward, a.bank + (b.bank - a.bank) * f)
  const up = right.clone().cross(forward)
  return {
    p,
    forward,
    right,
    up,
    point(x, y = 0) {
      return p.clone().addScaledVector(right, x).addScaledVector(up, y)
    },
  }
}
// Propagate each bend's grip-limited velocity backwards with braking room.
for (const p of samples) p.limit = Math.min(64, Math.sqrt(8.8 / (Math.abs(p.k) + 0.00005)))
for (let i = 2 * count - 1; i >= 0; i--) {
  const p = samples[i % count],
    next = samples[(i + 1) % count]
  p.limit = Math.min(p.limit, Math.sqrt(next.limit ** 2 + (14 * length) / count))
}

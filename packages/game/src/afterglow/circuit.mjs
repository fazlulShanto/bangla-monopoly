import { CatmullRomCurve3, Vector3 } from 'three'

export const laps = 2
export const step = 1 / 120

export const courses = {
  coast: 'Cape Sol Circuit',
  summit: 'Summit Pass',
  harbor: 'Neon Harbor',
  jungle: 'Jungle Falls',
}
// The deck and wheel path use the same quadratic rise, measured from the ramp foot.
export const rampRun = 20
export const rampRise = 2.4
export const deckHeight = (t) => rampRise * t * t
export const vehicles = { gt: 'GT coupe', bike: 'Superbike' }
const routes = {
  jungle: [
    [0, 18, 0],
    [0, 18, -140],
    [0, 18, -315],
    [0, 18, -415],
    [30, 22, -500],
    [130, 32, -550],
    [242, 45, -516],
    [345, 52, -437],
    [450, 52, -437],
    [620, 52, -437],
    [800, 52, -437],
    [893, 51, -410],
    [963, 42, -295],
    [946, 33, -168],
    [834, 30, -92],
    [777, 26, 20],
    [811, 22, 139],
    [763, 20, 250],
    [645, 20, 295],
    [522, 20, 295],
    [355, 20, 295],
    [202, 20, 295],
    [65, 18, 253],
    [0, 18, 158],
    [0, 18, 80],
  ],
  coast: [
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
  ],
  summit: [
    [0, 18, 0],
    [0, 18, -140],
    [0, 22, -264],
    [38, 34, -380],
    [143, 50, -447],
    [244, 58, -423],
    [316, 64, -315],
    [424, 72, -269],
    [541, 77, -296],
    [623, 84, -402],
    [730, 93, -436],
    [838, 98, -361],
    [827, 91, -238],
    [721, 81, -158],
    [624, 70, -96],
    [598, 63, 5],
    [642, 55, 135],
    [600, 42, 258],
    [498, 35, 320],
    [384, 29, 293],
    [303, 28, 200],
    [211, 26, 160],
    [93, 23, 194],
    [15, 19, 144],
    [0, 18, 71],
  ],
  harbor: [
    [0, 18, 0],
    [0, 18, -140],
    [0, 18, -310],
    [14, 18, -464],
    [93, 19, -549],
    [275, 20, -559],
    [420, 22, -546],
    [502, 25, -456],
    [516, 25, -326],
    [570, 24, -228],
    [708, 22, -200],
    [829, 20, -159],
    [868, 18, -35],
    [827, 18, 96],
    [711, 18, 160],
    [514, 18, 160],
    [399, 19, 205],
    [316, 21, 328],
    [198, 22, 356],
    [67, 20, 312],
    [4, 18, 191],
    [0, 18, 89],
  ],
}
// Per-course samplers let one server simulate simultaneous races on different maps.
function buildCircuit(id) {
  const line = new CatmullRomCurve3(
    routes[id].map((v) => new Vector3(...v)),
    true,
  )
  line.arcLengthDivisions = 8000
  const length = line.getLength()
  const wrap = (s) => ((s % length) + length) % length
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
  function sample(s) {
    return samples[Math.floor((wrap(s) * count) / length) % count]
  }
  function road(s) {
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
  for (const p of samples) p.approach = Math.sqrt(8.8 / (Math.abs(p.k) + 0.00005))
  for (let i = 2 * count - 1; i >= 0; i--) {
    const p = samples[i % count],
      next = samples[(i + 1) % count]
    p.approach = Math.min(p.approach, Math.sqrt(next.approach ** 2 + (14 * length) / count))
  }
  // Keep the uncapped speed for nitro so assist can brake before a fast entry.
  for (const p of samples) p.limit = Math.min(p.approach, 64)

  const ramps = id === 'jungle' ? [158, 1030, 2498] : []
  return { length, wrap, sample, road, ramps }
}
const cache = new Map()
export function circuit(id = 'coast') {
  if (!Object.hasOwn(courses, id)) throw Error('Unknown circuit')
  if (!cache.has(id)) cache.set(id, buildCircuit(id))
  return cache.get(id)
}
// The renderer has one active course per tab. Simulations always use their own sampler.
export let { length, wrap, sample, road, ramps } = circuit()
export function showCircuit(id) {
  ;({ length, wrap, sample, road, ramps } = circuit(id))
}

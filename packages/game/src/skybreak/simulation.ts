export const courses = ['Prism Bay', 'Solar Rift', 'Polar Arc']
export const models = ['Kestrel', 'Comet', 'Manta']
export const colors = ['#d1ff38', '#ff4479', '#22deff', '#ff862c', '#bb87ff', '#f4f8ff']
export const laps = 3
export const hz = 60
export const AI = 256
export const items = ['Empty', 'Pulse', 'Barrier', 'Overdrive']
export const pilots = ['Flint', 'Astra', 'Pico', 'Jett', 'Orla', 'Nova']
export const keys = {
  thrust: 1,
  brake: 2,
  left: 4,
  right: 8,
  port: 16,
  starboard: 32,
  boost: 64,
  use: 128,
}
const clamp = (v: number) => Math.min(1, Math.max(-1, v))

// Resample each closed curve by distance so a metre in the simulation is a
// metre on the mesh, even on the steepest section of a climb.
function circuit(index: number) {
  const path = Array.from({ length: 4097 }, (_, i) => {
    const t = (i * Math.PI) / 2048
    const r = [
      383 + 55 * Math.cos(3 * t) - 26 * Math.sin(4 * t),
      412 + 81 * Math.cos(2 * t) + 41 * Math.sin(5 * t),
      445 + 69 * Math.cos(4 * t) - 29 * Math.sin(6 * t),
    ][index]
    return {
      x: r * Math.sin(t),
      y: 27 * Math.sin(3 * t + index) + 13 * Math.cos((5 + index) * t),
      z: r * Math.cos(t),
      d: 0,
    }
  })
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i]
    b.d = a.d + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
  }
  const length = path.at(-1)!.d
  const count = 1024,
    step = length / count
  const wrap = (d: number) => ((d % length) + length) % length
  let cursor = 1
  const points = Array.from({ length: count }, (_, i) => {
    const d = i * step
    while (path[cursor].d < d) cursor++
    const a = path[cursor - 1],
      b = path[cursor],
      f = (d - a.d) / (b.d - a.d)
    return { x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y), z: a.z + f * (b.z - a.z), bend: 0 }
  })
  for (let i = 0; i < count; i++) {
    const a = points[(i + count - 3) % count],
      b = points[i],
      c = points[(i + 3) % count]
    const dx = b.x - a.x,
      dz = b.z - a.z,
      ex = c.x - b.x,
      ez = c.z - b.z
    b.bend = (dx * ez - dz * ex) / (3 * step) ** 3
  }
  const gates = Array.from({ length: 16 }, (_, i) => ({
    d: ((i + 0.63) * length) / 16,
    lane: [-6.8, 0, 6.8][(i * 5 + Math.floor(i / 3) + index) % 3],
    kind: i % 2 ? [1, 2, 1, 3][(i >> 1) % 4] : 0,
  }))
  return { length, points, step, gates, wrap }
}
export const tracks = courses.map((_, i) => circuit(i))

type Engine = {
  memory: WebAssembly.Memory
  __wasm_call_ctors?: () => void
  blood_alloc(bytes: number, align: number): number
  fly(
    ptr: number,
    len: number,
    input: number,
    steer: number,
    bend: number,
    draft: number,
    model: number,
    pace: number,
  ): void
  fire(ptr: number, len: number, locked: number): number
  strike(ptr: number, len: number): void
  pickup(ptr: number, len: number, kind: number): void
  bump(a: number, n: number, b: number, m: number, gap: number): void
}

export type Snapshot = { tick: number; ships: number[][]; finish: number[]; controls: number[] }
export function createRace(module: WebAssembly.Module, course: number, fleet: number[]) {
  const api = new WebAssembly.Instance(module).exports as unknown as Engine
  api.__wasm_call_ctors?.()
  const track = tracks[course],
    { length, gates, wrap } = track
  const ptrs = fleet.map(() => api.blood_alloc(96, 16))
  const ships = ptrs.map((ptr, i) => {
    const s = new Float64Array(api.memory.buffer, ptr, 12)
    s[0] = -6 - 10 * Math.floor((fleet.length - 1 - i) / 2)
    s[1] = (i % 2 ? -1 : 1) * 4
    s[4] = 70
    return s
  })
  const finish = ships.map(() => 0)
  let tick = 0
  const gap = (i: number, j: number) => wrap(ships[j][0] - ships[i][0] + length / 2) - length / 2
  function target(i: number) {
    let nearest = -1,
      range = 145
    for (let j = 0; j < ships.length; j++) {
      if (j === i || finish[j] || ships[j][6] > 0) continue
      const d = gap(i, j)
      if (d > 0 && d < range) {
        nearest = j
        range = d
      }
    }
    return nearest
  }
  function drafting(i: number) {
    return ships.some(
      (s, j) =>
        i !== j && !finish[j] && gap(i, j) > 6 && gap(i, j) < 54 && Math.abs(s[1] - ships[i][1]) < 3.8,
    )
  }
  function order() {
    return ships
      .map((_, i) => i)
      .sort(
        (a, b) =>
          (finish[a] || Infinity) - (finish[b] || Infinity) || ships[b][0] - ships[a][0] || a - b,
      )
  }
  function step(inputs: number[]) {
    tick++
    for (let i = 0; i < ships.length; i++) {
      if (!finish[i] && (inputs[i] & keys.use || (inputs[i] === AI && tick % 37 === i))) {
        const j = target(i)
        if (api.fire(ptrs[i], 12, Number(j >= 0))) api.strike(ptrs[j], 12)
      }
    }
    for (let i = 0; i < ships.length; i++) {
      if (finish[i]) continue
      const s = ships[i],
        at = wrap(s[0]),
        bend = track.points[Math.floor(at / track.step) % track.points.length].bend
      const gate = gates.find((g) => g.d > at) || gates[0]
      const until = wrap(gate.d - at)
      let input = inputs[i],
        steer = Number(!!(input & keys.right)) - Number(!!(input & keys.left)),
        pace = 1
      if (input === AI) {
        const aim = until < 98 && (Math.floor(gate.d) + i) % 4 !== 0 ? gate.lane : ((i % 3) - 1) * 4
        steer = clamp((aim - s[1] - s[3] * 0.13) * 0.29 + bend * s[2] * s[2] * 0.0025)
        input = keys.thrust | (s[4] > 20 && (tick + i * 97) % 590 < 61 ? keys.boost : 0)
        pace = 0.775 + ((i * 7) % 5) * 0.014
      }
      const before = s[0]
      api.fly(ptrs[i], 12, input, steer, bend, Number(drafting(i)), fleet[i], pace)
      if (s[0] - before >= until && Math.abs(s[1] - gate.lane) < 3.25) api.pickup(ptrs[i], 12, gate.kind)
      if (s[0] >= length * laps) finish[i] = tick
    }
    for (let i = 0; i < ships.length; i++)
      for (let j = 0; j < i; j++) {
        if (!finish[i] && !finish[j]) api.bump(ptrs[i], 12, ptrs[j], 12, gap(i, j))
      }
  }
  function snapshot(controls: number[]): Snapshot {
    return {
      tick,
      ships: ships.map((s) => Array.from(s, (v) => Math.round(v * 10000) / 10000)),
      finish: [...finish],
      controls: [...controls],
    }
  }
  function restore(state: Snapshot) {
    tick = state.tick
    ships.forEach((s, i) => {
      s.set(state.ships[i])
      finish[i] = state.finish[i]
    })
  }
  return {
    ships,
    track,
    finish,
    step,
    order,
    target,
    drafting,
    snapshot,
    restore,
    get tick() {
      return tick
    },
  }
}

import { circuit, step, laps } from './circuit.mjs'
import { AI, colors, recover } from './constants.mjs'

import { NITRO, DISABLED, newPower, powerStep, collect } from './powers.mjs'

const clamp = (n, a = -1, b = 1) => Math.min(b, Math.max(a, n))
const names = ['You', 'Vega', 'Nico', 'Jules', 'Kai', 'Lena']

export function createRace(bytes, solo = false) {
  const api = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports
  api.__wasm_call_ctors?.()
  const pool = colors.map((color, i) => {
    const ptr = api.blood_alloc(128, 16)
    const state = new Float64Array(api.memory.buffer, ptr, 16)
    return { color, name: names[i], ptr, state, pace: [0.92, 0.91, 0.875, 0.895, 0.86, 0.88][i] }
  })
  const cars = []
  const commands = []
  let course = 'coast',
    vehicle = 'gt'
  let { length, wrap, sample } = circuit(course)
  const gap = (a, b) => wrap(b[0] - a[0] + length / 2) - length / 2
  let ticks, standing
  function reset(count = solo ? 1 : 6, map = course, model = vehicle) {
    course = map
    vehicle = model
    ;({ length, wrap, sample } = circuit(course))
    ticks = 0
    cars.splice(0, cars.length, ...pool.slice(0, count))
    for (const [i, c] of cars.entries()) {
      c.state.fill(0)
      c.state[0] = -4 - (count - 1 - i) * 7.8
      c.state[1] = count === 1 ? 0 : i % 2 ? -2.7 : 2.7
      c.state[10] = 1
      c.state[11] = 980
      c.bike = vehicle === 'bike'
      c.power = newPower()
      c.lap = 1
      c.lapTimes = []
      c.lapStart = 0
      c.finish = 0
      c.lane = Math.sign(c.state[1])
      c.target = c.state[1]
      c.pass = null
      c.passSide = 0
    }
    standing = cars.slice().reverse()
  }
  reset()

  function autopilot(car) {
    const s = car.state,
      v = s[3],
      here = sample(s[0])
    const bend = sample(s[0] + v * 0.32 + 2)
    // Commit to a passing side until the rear bumper has cleared the other car.
    let limit = sample(s[0] + v * 0.21).limit * car.pace
    let target = s[0] < 100 ? car.lane * 2.65 : clamp(bend.k * 90 + car.lane * 1.46, -2.6, 2.6)
    if (car.pass) {
      const d = gap(s, car.pass.state)
      if (car.pass.power.stun || d < -8 || d > 33) car.pass = null
    }
    let nearest = 24
    for (const other of cars) {
      if (car === other || other.power.stun) continue
      const d = gap(s, other.state)
      if (d <= 0 || Math.abs(other.state[1] - s[1]) > 2.4) continue
      const closing = v - other.state[3]
      if (d < nearest && (closing > 1.1 || d < 9) && !car.pass && v > 12) {
        nearest = d
        car.pass = other
        car.passSide = other.state[1] > 0 ? -1 : 1
      }
      if (d < 8 + Math.max(0, closing) * 0.77)
        limit = Math.min(limit, Math.max(4, other.state[3] + (d - 7) * 0.62))
    }
    if (car.pass) target = car.passSide * 3.1
    car.target += clamp(target - car.target, -2.65 * step, 2.65 * step)
    const k = 0.65 * here.k + 0.35 * bend.k
    const yaw = k * v
    const error = car.target - s[1]
    const aim = clamp(error / (6 + v * 0.45), -0.24, 0.24)
    const rack = 0.53 / (1 + 0.0075 * v * v)
    const turn =
      (k * (2.7 + v * v * 0.0028) + (aim - s[2]) * 0.65 - (s[5] - yaw) * 0.085 - s[4] * 0.006) / rack
    return {
      steer: clamp(turn),
      gas: clamp((limit - v) * 0.65 + 0.24, 0, car.pace),
      brake: clamp((v - limit) * 0.4, 0, 1),
      hand: 0,
    }
  }

  function tick(input) {
    ticks++
    const clock = ticks * step
    for (let i = 0; i < cars.length; i++)
      commands[i] = Array.isArray(input) ? input[i] : i === 0 ? input : null
    powerStep(cars, commands)
    for (const [i, car] of cars.entries()) {
      const s = car.state
      const keys = commands[i]
      if (car.power.stun) {
        api.driver(car.ptr, 16, DISABLED, 0, 0, 0, 0, 0)
        continue
      }
      if (typeof keys === 'number' && keys !== AI && !car.finish) {
        if (keys & recover) {
          s.fill(0, 1)
          s[10] = 1
          s[11] = 980
        }
        const track = sample(s[0])
        const ahead = sample(s[0] + s[3] * 0.25)
        api.driver(
          car.ptr,
          16,
          (keys & 63) | (car.power.burn ? NITRO : 0) | (car.bike ? 2048 : 0),
          track.k,
          track.grade,
          track.bank,
          ahead.k,
          ahead.limit,
        )
        continue
      }
      const { k, grade, bank } = sample(s[0])
      const control = keys && typeof keys === 'object' && !car.finish ? keys : autopilot(car)
      const drive = car.bike ? api.bike_drive : api.drive
      drive(car.ptr, 16, control.gas, control.brake, control.steer, control.hand, k, grade, bank)
    }
    for (let i = 0; i < cars.length; i++)
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i],
          b = cars[j],
          d = gap(a.state, b.state)
        if (a.power.stun || b.power.stun || a.power.shield || b.power.shield) continue
        if (a.bike) {
          if (Math.abs(d) < 2.28) api.bike_contact(a.ptr, 16, b.ptr, 16, d)
        } else if (Math.abs(d) < 4.45) api.contact(a.ptr, 16, b.ptr, 16, d)
      }
    for (const car of cars) {
      collect(car, length)
      if (!car.finish && car.state[0] >= car.lap * length) {
        car.lapTimes.push(clock - car.lapStart)
        car.lapStart = clock
        if (car.lap === laps) car.finish = clock
        else car.lap++
      }
    }
    standing.sort((a, b) =>
      a.finish || b.finish ? (a.finish || Infinity) - (b.finish || Infinity) : b.state[0] - a.state[0],
    )
  }
  return {
    cars,
    reset,
    tick,
    // Late inputs must replay AI decisions, contact impulses and lap timing as well as poses.
    snapshot() {
      return {
        ticks,
        order: standing.slice(),
        cars: cars.map((c) => ({
          state: c.state.slice(),
          power: { ...c.power },
          lap: c.lap,
          lapStart: c.lapStart,
          lapTimes: c.lapTimes.slice(),
          finish: c.finish,
          pass: c.pass,
          passSide: c.passSide,
          target: c.target,
        })),
      }
    },
    restore(snapshot) {
      ticks = snapshot.ticks
      standing = snapshot.order.slice()
      snapshot.cars.forEach(({ state, power, lapTimes, ...fields }, i) => {
        cars[i].state.set(state)
        Object.assign(cars[i], fields, { power: { ...power }, lapTimes: lapTimes.slice() })
      })
    },
    get ticks() {
      return ticks
    },
    get clock() {
      return ticks * step
    },
    get standing() {
      return standing
    },
    get lapTimes() {
      return cars[0].lapTimes
    },
  }
}

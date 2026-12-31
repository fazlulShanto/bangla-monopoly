import { circuit, step, laps, deckHeight, rampRun, rampRise } from './circuit.mjs'
import { AI, colors, recover, sensitivityMask, tickRate } from './constants.mjs'

import {
  NITRO,
  PULSE,
  DISABLED,
  CAPACITY,
  gates,
  gateLocation,
  newPower,
  powerStep,
  collect,
  targetAhead,
} from './powers.mjs'

const clamp = (n, a = -1, b = 1) => Math.min(b, Math.max(a, n))
const names = ['You', 'Vega', 'Nico', 'Jules', 'Kai', 'Lena']

export function createRace(bytes, solo = false) {
  const api = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports
  api.__wasm_call_ctors?.()
  const pool = colors.map((color, i) => {
    const ptr = api.blood_alloc(192, 16)
    const state = new Float64Array(api.memory.buffer, ptr, 16)
    const air = new Float64Array(api.memory.buffer, ptr + state.byteLength, 8)
    return {
      color,
      name: names[i],
      ptr,
      state,
      air,
      pace: [0.92, 0.91, 0.875, 0.895, 0.86, 0.88][i],
    }
  })
  const cars = []
  const commands = []
  let course = 'coast',
    vehicle = 'gt'
  let { length, wrap, sample, ramps } = circuit(course)
  const gap = (a, b) => wrap(b[0] - a[0] + length / 2) - length / 2
  let ticks,
    standing,
    humans = 0
  function reset(count = solo ? 1 : 6, map = course, model = vehicle, humanSeats = humans) {
    humans = humanSeats
    course = map
    vehicle = model
    ;({ length, wrap, sample, ramps } = circuit(course))
    ticks = 0
    cars.splice(0, cars.length, ...pool.slice(0, count))
    for (const [i, c] of cars.entries()) {
      c.state.fill(0)
      c.air.fill(0)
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

  // Base every decision on simulation time and the pre-move grid. Delayed
  // multiplayer inputs can then replay the same moves from a checkpoint.
  function botAction(car, seat) {
    const { state: s, power: p } = car
    if (car.finish || p.stun) return 0
    // Stagger attack opportunities so the whole pack never fires at once.
    const shot = ticks % (24 * tickRate) === ((6 + seat * 4) % 24) * tickRate
    if (shot && p.pulse && targetAhead(cars, car)) return PULSE
    if (!p.nitro || p.burn || ticks % 30 !== seat * 5 || s[3] < 15 || s[3] > 45) return 0
    // Save the bottle when braking for a bend or boxed in behind a rival.
    const ahead = s[0] + s[3] * 1.4 + 18
    if (s[13] > 0.05 || sample(s[0]).limit < 52 || sample(ahead).limit < Math.max(48, s[3] + 7)) return 0
    for (const other of cars) {
      if (other === car || other.power.stun || Math.abs(other.state[1] - s[1]) > 2.3) continue
      const d = gap(s, other.state)
      if (d > 0 && d < 16 + Math.max(0, s[3] - other.state[3])) return 0
    }
    return NITRO
  }

  function pickupLine(car, target) {
    const { state: s, power: p } = car
    const distance = gateLocation(p.next, length) - s[0]
    if (distance > Math.max(24, s[3] * 1.6) || Math.abs(s[2]) > 0.18) return target
    // Only divert to a reachable slot. Passing and braking take priority.
    let best = Infinity
    for (const slot of gates[p.next % gates.length].slots) {
      const stock = slot.kind === NITRO ? p.nitro : p.pulse
      const side = Math.abs(s[1] - slot.x)
      if (stock >= CAPACITY || side > 1.78 + (2.65 * distance) / Math.max(10, s[3])) continue
      const cost = side + stock * 1.7
      if (cost < best) {
        best = cost
        target = slot.x
      }
    }
    return target
  }

  function autopilot(car, bot) {
    const s = car.state,
      v = s[3],
      here = sample(s[0])
    const bend = sample(s[0] + v * 0.32 + 2)
    // Commit to a passing side until the rear bumper has cleared the other car.
    const safe = sample(s[0] + v * 0.29).limit
    let limit = safe * car.pace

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
    else if (bot && !car.finish && Math.abs(bend.k) < 0.006) target = pickupLine(car, target)
    const rate = v > 38 ? 1.55 : 2.65
    car.target += clamp(target - car.target, -rate * step, rate * step)
    const k = 0.65 * here.k + 0.35 * bend.k
    const yaw = k * v
    const error = car.target - s[1]
    const aim = clamp(error / (6 + v * 0.45), -0.24, 0.24)
    const rack = 0.53 / (1 + 0.0075 * v * v)
    // Damp yaw under braking so a lane change after a boost cannot start a spin.
    const turn =
      (k * (2.7 + v * v * 0.0028) + (aim - s[2]) * 0.65 - (s[5] - yaw) * 0.18 + s[4] * 0.004) / rack
    return {
      steer: clamp(turn),
      gas: clamp((limit - v) * 0.65 + 0.24, 0, car.pace),
      brake: clamp((v - limit) * 0.4, 0, 0.59),
      hand: 0,
    }
  }

  // Check the swept distance after contacts, so a push across the lip also launches.
  function rampStep(car) {
    const { state: s, air } = car
    if (air[3]) return
    air[6] = Math.max(0, air[6] - step)
    const d = wrap(s[0])
    for (const lip of ramps) {
      if (d < lip - rampRun) break
      if (d < lip) {
        const t = 1 + (d - lip) / rampRun
        air[0] = deckHeight(t)
        air[1] = Math.atan((2 * rampRise * t) / rampRun)
        return
      }
      if (car.previous < s[0] - (d - lip)) {
        api.launch(car.ptr, 16, air.byteOffset, 8, rampRise, (2 * rampRise) / rampRun)
        return
      }
    }
    air[0] = air[1] = 0
  }

  function tick(input) {
    ticks++
    const clock = ticks * step
    for (let i = 0; i < cars.length; i++) {
      const inputKeys = Array.isArray(input) ? input[i] : i === 0 ? input : null
      // A temporary autopilot must not spend a paused human driver's stock.
      commands[i] =
        inputKeys == null || inputKeys === AI
          ? AI | (i >= humans ? botAction(cars[i], i) : 0)
          : inputKeys
    }
    powerStep(cars, commands)
    for (const [i, car] of cars.entries()) {
      const s = car.state
      const keys = commands[i]
      if (ramps.length) car.previous = s[0]
      const air = car.air
      if (air[3]) {
        const steer =
          keys & AI
            ? 0
            : typeof keys === 'object'
              ? keys.steer
              : Number(!!(keys & 8)) - Number(!!(keys & 4))
        api.fly(car.ptr, 16, air.byteOffset, 8, steer, car.power.burn > 0)
        if (!air[3] && air[4] && car.power.nitro < CAPACITY) {
          air[7] = 1
          car.power.nitro++
        }
        continue
      }
      if (car.power.stun) {
        api.driver(car.ptr, 16, DISABLED, 0, 0, 0, 0, 0)
        continue
      }
      if (typeof keys === 'number' && !(keys & AI) && !car.finish) {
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
          (keys & (63 | sensitivityMask)) | (car.power.burn ? NITRO : 0) | (car.bike ? 2048 : 0),
          track.k,
          track.grade,
          track.bank,
          ahead.k,
          ahead.approach,
        )
        continue
      }
      const { k, grade, bank } = sample(s[0])
      const control =
        keys && typeof keys === 'object' && !car.finish ? keys : autopilot(car, i >= humans)
      const drive = car.bike ? api.bike_drive : api.drive
      drive(car.ptr, 16, control.gas, control.brake, control.steer, control.hand, k, grade, bank)
      if (car.power.burn && !control.brake && !control.hand) api.boost(car.ptr, 16)
    }
    for (let i = 0; i < cars.length; i++)
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i],
          b = cars[j],
          d = gap(a.state, b.state)
        if (a.power.stun || b.power.stun || a.power.shield || b.power.shield) continue
        if (a.air[3] || b.air[3]) continue
        if (a.bike) {
          if (Math.abs(d) < 2.63) api.bike_contact(a.ptr, 16, b.ptr, 16, d)
        } else if (Math.abs(d) < 4.45) api.contact(a.ptr, 16, b.ptr, 16, d)
      }
    for (const car of cars) {
      if (ramps.length) rampStep(car)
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
          air: c.air.slice(),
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
      snapshot.cars.forEach(({ state, air, power, lapTimes, ...fields }, i) => {
        cars[i].state.set(state)
        cars[i].air.set(air)
        Object.assign(cars[i], fields, {
          power: { ...power },
          lapTimes: lapTimes.slice(),
        })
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

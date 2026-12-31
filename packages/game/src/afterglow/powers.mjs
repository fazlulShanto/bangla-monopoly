// Only the simulation can set DISABLED. The two action bits are single presses.
export const NITRO = 256
export const PULSE = 512
export const DISABLED = 1024
export const CAPACITY = 2
export const RANGE = 55
export const STUN = 192
export const BURN = 288
export const PROTECTION = 288
export const FLASH = 60

// Each driver sees the same gates once per lap. The opening straight teaches
// both pickups on either grid lane. Later gates offer a choice of racing line.
const pair = (at, left, right = left) => ({
  at,
  slots: [
    { x: -2.7, kind: left },
    { x: 2.7, kind: right },
  ],
})
export const gates = [
  pair(20, NITRO),
  pair(63, PULSE),
  pair(121, NITRO),
  pair(196, PULSE),
  ...[
    304, 445, 567, 684, 794, 912, 1038, 1170, 1298, 1420, 1552, 1680, 1804, 1920, 2054, 2172, 2290, 2410,
    2516,
  ].map((at, i) => (i % 2 ? pair(at, PULSE, NITRO) : pair(at, NITRO, PULSE))),
]

export function newPower() {
  return {
    nitro: 0,
    pulse: 0,
    next: 0,
    burn: 0,
    stun: 0,
    shield: 0,
    flash: 0,
    victim: -1,
    message: '',
    notice: 0,
  }
}
function notify(p, message) {
  p.message = message
  p.notice = 110
}

export function gateLocation(index, length) {
  const at = gates[index % gates.length].at
  return (
    Math.floor(index / gates.length) * length +
    (at <= 196 ? at : 196 + ((at - 196) * (length - 196)) / (2580 - 196))
  )
}
export function collect(car, length) {
  const p = car.power
  const gate = gates[p.next % gates.length]
  const at = gateLocation(p.next, length)
  if (car.finish || car.state[0] + (car.bike ? 1.315 : 2.2) < at) return
  p.next++
  if (p.stun || car.air[3]) return
  for (const slot of gate.slots) {
    if (Math.abs(car.state[1] - slot.x) > 1.78) continue
    const key = slot.kind === NITRO ? 'nitro' : 'pulse'
    const label = key === 'nitro' ? 'Nitro' : 'Knockout'
    if (p[key] === CAPACITY) notify(p, label + ' full')
    else {
      p[key]++
      notify(p, '+1 ' + label)
    }
    break
  }
}

export function targetAhead(cars, source) {
  if (source.finish || source.air[3] || source.power.stun || source.power.flash) return null
  let target = null,
    nearest = Infinity
  for (const car of cars) {
    if (car === source || car.air[3] || car.finish || car.power.stun || car.power.shield) continue
    const distance = car.state[0] - source.state[0]
    if (distance > 0 && distance <= RANGE && distance < nearest) {
      nearest = distance
      target = car
    }
  }
  return target
}

export function powerStep(cars, commands) {
  for (const car of cars) {
    const p = car.power
    if (p.stun) p.stun--
    else if (p.shield) p.shield--
    if (p.flash) p.flash--
    if (p.notice) p.notice--
    if (p.burn) p.burn--
  }
  // Resolve shots before moving any car so aim and hit tests see the same grid.
  for (const [i, car] of cars.entries()) {
    const p = car.power
    if (!(commands[i] & PULSE) || car.finish || p.flash || p.stun) continue
    if (!p.pulse) {
      notify(p, 'Collect a knockout charge')
      continue
    }
    const target = targetAhead(cars, car)
    if (!target) {
      notify(p, 'No target within ' + RANGE + ' m')
      continue
    }
    p.pulse--
    p.flash = FLASH
    p.victim = cars.indexOf(target)
    notify(p, 'Knockout')
    target.power.stun = STUN
    target.power.burn = 0
    target.power.shield = PROTECTION
    target.power.notice = 0
    target.pass = null
  }
  for (const [i, car] of cars.entries()) {
    const p = car.power
    if (!(commands[i] & NITRO) || p.stun || car.finish || p.burn) continue
    if (!p.nitro) {
      notify(p, 'Collect a nitro bottle')
      continue
    }
    p.nitro--
    p.burn = BURN
    notify(p, 'Nitro')
  }
}

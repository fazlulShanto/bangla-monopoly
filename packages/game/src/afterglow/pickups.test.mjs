import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AI } from './constants.mjs'
import { createRace } from './simulation.mjs'
import {
  NITRO,
  PULSE,
  FLASH,
  BURN,
  STUN,
  PROTECTION,
  RANGE,
  collect,
  gateLocation,
  gates,
} from './powers.mjs'
import { circuit, courses, vehicles } from './circuit.mjs'

const bytes = readFileSync(new URL('./afterglow.wasm', import.meta.url))
test('pickups require a hit, work independently per lane and driver, and cap both stocks at two', () => {
  const race = createRace(bytes)
  const [a, b, c] = race.cars
  const length = circuit().length
  assert.equal(a.power.nitro + a.power.pulse, 0)
  c.state[1] = 0
  for (let i = 0; i < 6; i++) {
    for (const driver of [a, b, c]) {
      driver.state[0] = gateLocation(i, length)
      collect(driver, length)
      collect(driver, length)
      assert.equal(driver.power.next, i + 1)
    }
  }
  for (const driver of [a, b]) assert.deepEqual([driver.power.nitro, driver.power.pulse], [2, 2])
  assert.equal(c.power.pulse + c.power.nitro, 0)
  assert.equal(gateLocation(gates.length, length), length + 20)
  race.reset()
  assert.deepEqual([a.power.nitro, a.power.pulse, a.power.next], [0, 0, 0])
})
test('nitro uses one bottle and replay restores the same boost, speed and inventory', () => {
  const race = createRace(bytes)
  race.reset(2, 'harbor', 'bike')
  const [a, b] = race.cars
  for (let i = 0; i < 820; i++) race.tick([33, 33])
  assert.equal(a.power.nitro, 2)
  assert.equal(a.power.pulse, 2)
  const saved = race.snapshot()
  const boost = () => {
    race.tick([33 | NITRO, 33])
    assert.equal(a.power.burn, BURN)
    for (let i = 0; i < 80; i++) race.tick([33 | NITRO, 33])
    assert.ok(a.state[3] > b.state[3] + 3)
    assert.equal(a.power.nitro, 1)
    return [...a.state]
  }
  const result = boost()
  race.restore(saved)
  assert.deepEqual(boost(), result)
  race.reset(2)
  assert.ok(a.bike)
  race.tick([NITRO, 0])
  assert.equal(a.power.burn, 0)
})
test('a knockout hits the nearest eligible driver, then control and contact return automatically', () => {
  const race = createRace(bytes)
  race.reset(3)
  const [a, b, c] = race.cars
  a.power.pulse = 2
  b.state[0] = a.state[0] - 5
  c.state[0] = a.state[0] + RANGE + 1
  race.tick([PULSE, 0, 0])
  assert.equal(a.power.pulse, 2)
  b.state[0] = a.state[0] + 8
  c.state[0] = a.state[0] + 16
  b.power.nitro = 1
  race.tick([PULSE, 1 | NITRO, 0])
  assert.equal(a.power.pulse, 1)
  assert.equal(b.power.stun, STUN)
  assert.equal(b.power.nitro, 1)
  assert.equal(c.power.stun, 0)
  for (let i = 1; i < STUN; i++) race.tick([0, 1, 0])
  assert.equal(b.state[3], 0)
  race.tick([PULSE, 1, 0])
  assert.equal(b.power.stun, 0)
  assert.equal(b.power.shield, PROTECTION)
  assert.equal(c.power.stun, STUN)
  for (let i = 0; i < PROTECTION; i++) race.tick([0, 1, 0])
  assert.equal(b.power.shield, 0)
  assert.ok(b.state[3] > 10)
})
// Create all races before ticking any of them to catch shared map state.
const combinations = []
for (const id of Object.keys(courses)) {
  for (const vehicle of Object.keys(vehicles)) {
    const race = createRace(bytes)
    race.reset(6, id, vehicle)
    combinations.push({ race, vehicle, id })
  }
}
test('each circuit has its own route and a continuous join at the finish line', () => {
  const tracks = Object.keys(courses).map(circuit)
  assert.equal(new Set(tracks.map((t) => t.length)).size, Object.keys(courses).length)
  for (const { road } of tracks) assert.ok(road(0.001).p.distanceTo(road(-0.001).p) < 0.004)
})
for (const { race, vehicle, id } of combinations) {
  test('six ' + vehicle + ' drivers complete two laps on ' + id, () => {
    const boosted = new Set(),
      attacked = new Set()
    for (let i = 0; i < 120 * 225 && !race.cars.every((c) => c.finish); i++) {
      race.tick()
      for (const car of race.cars) {
        const p = car.power
        if (p.burn === BURN) {
          assert.ok(p.next >= 1 && p.nitro < 2)
          boosted.add(car)
        }
        if (p.flash === FLASH) {
          assert.ok(p.next >= 2 && p.pulse < 2)
          assert.equal(race.cars[p.victim].power.stun, STUN)
          attacked.add(car)
        }
      }
    }
    assert.equal(boosted.size, 6)
    assert.ok(attacked.size >= 2)
    for (const car of race.cars) {
      assert.equal(car.bike, vehicle === 'bike')
      assert.ok(car.finish > 0 && car.state[0] >= circuit(id).length * 2)
      assert.equal(car.lapTimes.length, 2)
    }
  })
}

test('AI spends its own stock, while a human temporarily on autopilot keeps theirs', () => {
  const race = createRace(bytes)
  race.reset(6, 'coast', 'gt', 1)
  const commands = Array(6).fill(AI)
  let usedNitro = false,
    usedPulse = false
  for (let tick = 0; tick < 1800; tick++) {
    race.tick(commands)
    const [human, ...bots] = race.cars
    assert.equal(human.power.flash + human.power.burn, 0)
    usedNitro ||= bots.some((c) => c.power.burn > 0)
    usedPulse ||= bots.some((c) => c.power.flash > 0)
  }
  assert.ok(usedNitro && usedPulse)
  assert.equal(race.cars[0].power.nitro, 2)
  assert.ok(race.cars[0].power.pulse > 0)
})
test('a bot can knock out a human, but never fires into a shield or at an empty track', () => {
  const race = createRace(bytes)
  race.reset(2, 'harbor', 'gt', 1)
  const [human, bot] = race.cars
  for (let i = 0; i < 1199; i++) race.tick([0, AI])
  bot.power.pulse = 1
  bot.state[0] = human.state[0] - 12
  const before = race.snapshot()
  race.tick([0, AI])
  assert.equal(human.power.stun, STUN)
  assert.equal(bot.power.pulse, 0)
  const after = race.snapshot()
  race.restore(before)
  race.tick([0, AI])
  assert.deepEqual(race.snapshot(), after)
  race.restore(before)
  human.power.shield = 30
  race.tick([0, AI])
  assert.equal(human.power.stun, 0)
  assert.equal(bot.power.pulse, 1)
  race.restore(before)
  human.state[0] = bot.state[0] - 12
  race.tick([0, AI])
  assert.equal(bot.power.pulse, 1)
})

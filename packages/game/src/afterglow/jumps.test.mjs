import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { circuit, deckHeight, rampRun } from './circuit.mjs'
import { createRace } from './simulation.mjs'
import { CAPACITY, NITRO, PULSE, gateLocation, targetAhead } from './powers.mjs'

const bytes = readFileSync(new URL('./afterglow.wasm', import.meta.url))
const { ramps, length } = circuit('jungle')
const gas = 33
function approach(speed, lane, vehicle = 'gt', lip = ramps[0]) {
  const race = createRace(bytes, true)
  race.reset(1, 'jungle', vehicle, 1)
  const car = race.cars[0]
  car.state[0] = lip - 0.01
  car.state[1] = lane
  car.state[3] = speed
  car.state[10] = 4
  while (gateLocation(car.power.next, length) < lip) car.power.next++
  return race
}

test('wheel height matches the rendered deck and old courses have no ramps', () => {
  const race = approach(0, 0)
  const car = race.cars[0]
  car.state[0] = ramps[0] - rampRun / 2
  race.tick(0)
  assert.equal(car.air[0], deckHeight(0.5))
  assert.equal(car.air[3], 0)
  for (const course of ['coast', 'summit', 'harbor']) {
    race.reset(1, course)
    assert.deepEqual(circuit(course).ramps, [])
    assert.ok(car.air.every((value) => value === 0))
  }
})

for (const vehicle of ['gt', 'bike']) {
  test(vehicle + ' launches from all six ramps and earns nitro once per roll', () => {
    assert.equal(ramps.length, 3)
    for (const lap of [0, 1])
      for (const lip of ramps) {
        const race = approach(47, 2.7, vehicle, lip + lap * length)
        const car = race.cars[0]
        race.tick(gas)
        assert.ok(car.air[3] > 1.8)
        assert.equal(car.air[4], 1)
        for (let i = 0; i < 275; i++) race.tick(gas)
        assert.equal(car.air[0], 0)
        assert.equal(car.air[3], 0)
        assert.ok(car.air[5] > 85)
        assert.equal(car.power.nitro, 1)
        assert.equal(car.air[7], 1)
      }
  })
}

test('slow takeoffs and left lane jumps stay upright, and the bottle limit applies', () => {
  for (const [speed, lane, full] of [
    [4, 2.7, false],
    [52, -2.7, false],
    [52, 2.7, true],
  ]) {
    const race = approach(speed, lane)
    const car = race.cars[0]
    car.power.nitro = full ? CAPACITY : 0
    race.tick(gas)
    assert.ok(car.air[3] > 0)
    assert.equal(car.air[4], Number(full))
    for (let i = 0; i < 270; i++) race.tick(gas)
    assert.equal(car.air[7], 0)
    assert.equal(car.power.nitro, full ? CAPACITY : 0)
  }
})

test('a jump clears pickups, opponents and knockout range, including during replay', () => {
  const race = createRace(bytes)
  race.reset(2, 'jungle', 'gt', 2)
  const [pilot, other] = race.cars
  pilot.state[0] = ramps[0] - 0.1
  pilot.state[3] = 50
  pilot.power.next = 3
  pilot.power.nitro = 1
  other.state[0] = 196
  other.state[1] = pilot.state[1]
  other.power.next = 4
  other.power.pulse = 1
  for (let i = 0; i < 60; i++) race.tick([gas, 0])
  assert.equal(targetAhead(race.cars, pilot), null)
  const airborne = race.snapshot()
  const finishJump = () => {
    race.tick([gas | NITRO, 0])
    for (let i = 0; i < 55; i++) race.tick([gas, 0])
    assert.ok(pilot.state[0] > other.state[0])
    assert.equal(other.state[3], 0)
    assert.equal(pilot.power.pulse, 0)
    assert.equal(pilot.power.next, 4)
    race.tick([gas, PULSE])
    assert.equal(other.power.pulse, 1)
    for (let i = 0; i < 153; i++) race.tick([gas | 4, 0])
    assert.equal(pilot.air[3], 0)
    assert.ok(pilot.state[1] < 1)
    assert.equal(pilot.power.nitro, 1)
    return race.snapshot()
  }
  const expected = finishJump()
  race.restore(airborne)
  assert.deepEqual(finishJump(), expected)
})

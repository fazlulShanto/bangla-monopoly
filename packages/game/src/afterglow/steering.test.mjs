import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { courses, vehicles } from './circuit.mjs'
import { NITRO } from './powers.mjs'
import { AI, sensitivityBits, validControls } from './constants.mjs'
import { createRace } from './simulation.mjs'

const bytes = readFileSync(new URL('./afterglow.wasm', import.meta.url))
const gas = 1,
  left = 4,
  right = 8,
  assist = 32

test('the sensitivity field cannot set AI, knockouts or vehicle flags', () => {
  assert.equal(sensitivityBits(1), 0)
  for (const value of [NaN, 0, 0.4, 2.25, Infinity]) assert.equal(sensitivityBits(value), 0)
  for (const gain of [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]) {
    const mask = sensitivityBits(gain) | gas | assist | right | NITRO
    assert.ok(validControls(mask))
    for (const forbidden of [AI, 1024, 2048]) assert.ok(!validControls(mask | forbidden))
  }
  for (const mask of [4096, 9 << 12, 65536, 2 ** 32 + gas]) assert.ok(!validControls(mask))
})

test('each driver can choose a response speed without changing the pickup lane', () => {
  for (const vehicle of Object.keys(vehicles)) {
    const race = createRace(bytes)
    race.reset(2, 'harbor', vehicle, 2)
    const [slow, fast] = race.cars.map((car) => car.state)
    for (const state of [slow, fast]) {
      state[1] = 2.7
      state[3] = 45
      state[10] = 4
    }
    const drive = [0.5, 2].map((gain) => gas | assist | left | sensitivityBits(gain))
    for (let i = 0; i < 96; i++) race.tick(drive)
    assert.ok(slow[1] > 0 && fast[1] < -1, 'only the quicker driver has crossed the center')
    const checkpoint = race.snapshot()
    for (let i = 0; i < 280; i++) race.tick(drive)
    for (const state of [slow, fast]) assert.ok(Math.abs(state[1] + 2.7) < 0.4)
    const final = [slow.slice(), fast.slice()]
    race.restore(checkpoint)
    for (let i = 0; i < 280; i++) race.tick(drive)
    assert.deepEqual([slow, fast], final)
  }
})

test('manual steering responds to the multiplier without enabling assist', () => {
  const race = createRace(bytes, true)
  const rack = (gain) => {
    race.reset()
    const s = race.cars[0].state
    s[3] = 35
    for (let i = 0; i < 10; i++) race.tick(right | sensitivityBits(gain))
    return s[6]
  }
  assert.ok(rack(0.5) < rack(1) && rack(1) < rack(2))
})

for (const course of Object.keys(courses)) {
  for (const vehicle of Object.keys(vehicles)) {
    test(`assisted ${vehicle} stays on the road through two laps of ${course}`, () => {
      const race = createRace(bytes, true)
      // Drive without steering, then alternate lanes at several sensitivity
      // settings while using every bottle, even when approaching a turn.
      for (const gain of [null, 0.5, 1, 2]) {
        race.reset(1, course, vehicle, 1)
        const { state, power } = race.cars[0]
        let boosts = 0,
          widest = 0,
          impact = 0
        while (!race.cars[0].finish && race.clock < 240) {
          let input = gas | assist
          if (gain) {
            input |= sensitivityBits(gain)
            input |= race.ticks % 480 < 240 ? right : left
            if (power.nitro && !power.burn) {
              input |= NITRO
              boosts++
            }
          }
          race.tick(input)
          widest = Math.max(widest, Math.abs(state[1]))
          impact = Math.max(impact, state[14])
        }
        assert.equal(race.lapTimes.length, 2)
        assert.equal(impact, 0)
        assert.ok(widest < 6.25, 'stay off the gravel')
        if (gain) assert.ok(boosts > 1, 'steer through pickup lanes')
      }
    })
  }
}

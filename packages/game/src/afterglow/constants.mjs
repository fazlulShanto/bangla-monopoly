import { NITRO, PULSE } from './powers.mjs'
// A race is an ordered history of input changes, timed against one shared clock.
// The same protocol is used by the Redis service and the offline tab test mode.
export const AI = 128
export const recover = 64
// Keep all replay inputs in one word. Bits 10 and 11 belong to the simulation.
export const sensitivityMask = 0xf000
export function sensitivityBits(value) {
  const quarters = value * 4
  return Number.isInteger(quarters) && quarters >= 2 && quarters <= 8 && quarters !== 4
    ? quarters << 12
    : 0
}
export function validControls(keys) {
  if (keys === AI) return true
  if (!Number.isSafeInteger(keys) || keys < 0 || keys > 0xffff) return false
  const quarters = keys >>> 12
  return (
    (keys & ~(127 | NITRO | PULSE | sensitivityMask)) === 0 &&
    (quarters === 0 || (quarters >= 2 && quarters <= 8))
  )
}
export const tickRate = 120
export const settleTicks = 90
export const tickAt = (ms) => Math.max(0, Math.floor((ms * tickRate) / 1000))
export const colors = [0xff4b0c, 0x35baff, 0xf5e6c8, 0xffbd14, 0xce2446, 0x63dab6]

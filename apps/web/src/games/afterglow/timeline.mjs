import { AI, recover, settleTicks, tickAt } from '@deshi/game/afterglow/constants.mjs'

import { PULSE, NITRO } from '@deshi/game/afterglow/powers.mjs'

const oneShot = recover | PULSE | NITRO
// Each client runs the same six cars. Apply local keys immediately, and replay
// from the last checkpoint before a delayed remote change. Only changes go on the wire.
export function timeline(race, grid, wake) {
  const size = grid.players.length
  const seat = grid.seat
  const player = race.cars[seat]
  const initial = Array.from({ length: size }, (_, i) => (i < grid.humans ? 0 : AI))
  let keys = initial.slice(),
    last = -1,
    next = grid.ack,
    cursor = 0,
    confirmed = -1
  const changes = new Map()
  const pending = []
  let checkpoints = []
  function add(entry) {
    const tick = entry[0]
    if (!changes.has(tick)) changes.set(tick, [])
    changes.get(tick).push(entry)
  }
  function replayFrom(tick) {
    const cp = checkpoints.findLast((c) => c.state.ticks <= tick)
    if (cp) {
      race.restore(cp.state)
      keys = cp.keys.slice()
    } else {
      race.reset(size)
      keys = initial.slice()
    }
    checkpoints = checkpoints.filter((c) => c.state.ticks < race.ticks)
  }
  function receive(room) {
    if (room.round !== grid.round || room.cursor < cursor) return
    let dirty = Infinity
    for (const event of room.events.slice(Math.max(0, cursor - room.cursor + room.events.length))) {
      const [at, i, mask, seq] = event
      if (i === seat && seq && pending[0]?.[3] === seq) {
        const local = pending.shift()
        const bucket = changes.get(local[0])
        bucket.splice(bucket.indexOf(local), 1)
        // Reinsert even unchanged inputs in server order. Several changes may
        // have collapsed onto the same tick while a connection was stalled.
        if (local[0] === at && local[2] === mask) {
          add(event)
          continue
        }
        dirty = Math.min(dirty, local[0])
      }
      add(event)
      dirty = Math.min(dirty, at)
    }
    cursor = room.cursor
    if (dirty < race.ticks) replayFrom(dirty)
    if (room.players[seat].done) confirmed = tickAt(room.now - grid.start) - settleTicks
  }
  function advance(target, mask) {
    if (mask !== last && !player.finish) {
      const at = Math.max(target - 1, race.ticks)
      const event = [at, seat, mask, ++next]
      add(event)
      pending.push(event)
      wake()
      last = mask & ~oneShot
    }
    const before = race.ticks
    // Bound the work when returning after a long background suspension.
    const until = Math.min(target, before + 1200)
    while (race.ticks < until && !player.finish) {
      if (race.ticks % 30 === 0) {
        checkpoints.push({ state: race.snapshot(), keys: keys.slice() })
        if (checkpoints.length > 12) checkpoints.shift()
      }
      const entries = changes.get(race.ticks)
      if (entries) for (const [, i, value] of entries) keys[i] = value | (keys[i] & oneShot)
      race.tick(keys)
      if (entries) for (const [, i] of entries) keys[i] &= ~oneShot
    }
    return race.ticks - before
  }
  function packet() {
    return {
      round: grid.round,
      cursor,
      inputs: pending.slice(0, 24).map(([at, , key, seq]) => [seq, at, key]),
    }
  }
  function finished() {
    return !!player.finish && race.ticks <= confirmed && !pending.length
  }
  receive(grid)
  return { advance, receive, packet, finished }
}

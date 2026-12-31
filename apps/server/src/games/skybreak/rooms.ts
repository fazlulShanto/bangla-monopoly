import { randomBytes, createHash } from 'node:crypto'
import { AI, createRace, hz, keys, pilots } from '@deshi/game/skybreak/simulation.ts'
import type { SkyCommand, SkyRoom } from '@deshi/game/skybreak/protocol.ts'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const invite = () => Array.from(randomBytes(6), (b) => alphabet[b % 32]).join('')
const identity = (token: string) => createHash('sha256').update(token).digest('hex')
const channel = (code: string) => 'private-skybreak-' + code
const lifetime = 30 * 60_000
const pilot = (name: string, model: number, id: string, seen: number) => ({
  name,
  model,
  id,
  bot: !id,
  seen,
  input: 0,
  seq: 0,
})
type Room = {
  code: string
  start: number
  round: number
  course: number
  fill: boolean
  revision: number
  expires: number
  players: ReturnType<typeof pilot>[]
  race?: ReturnType<typeof createRace>
  end: boolean
}
const host = (r: Room) => r.players.findIndex((p) => p.id)
export class SkyError extends Error {}

function release(room: Room, seat: number) {
  if (!room.start) room.players.splice(seat, 1)
  else if (room.end || room.race?.finish[seat]) room.players[seat].id = ''
  else room.players[seat] = pilot(pilots[seat], room.players[seat].model, '', 0)
  room.revision++
}

function controls(room: Room, at: number) {
  return room.players.map((p) => (!p.id || at - p.seen > 2500 ? AI : p.input))
}

// Inputs apply only after the server has simulated all elapsed ticks. The
// browser sends buttons, never a position, item, target or finish time.
function advance(room: Room, now: number) {
  const race = room.race
  if (!race || room.end) return
  const until = Math.min(Math.floor(((now - room.start) * hz) / 1000), race.tick + 600)
  while (race.tick < until) {
    race.step(controls(room, room.start + (race.tick * 1000) / hz))
    for (const p of room.players) p.input &= ~keys.use
    const first = Math.min(...race.finish.filter(Boolean))
    if (race.finish.every(Boolean) || race.tick >= first + 25 * hz || race.tick >= 180 * hz) {
      room.end = true
      room.revision++
      break
    }
  }
}

type Notify = (channel: string, revision: number) => void
export class SkyRooms {
  private rooms = new Map<string, Room>()
  private module: WebAssembly.Module
  private notify: Notify
  private clock: () => number
  private sweep = setInterval(() => {
    for (const [code, r] of this.rooms) if (r.expires <= this.clock()) this.rooms.delete(code)
  }, 60000).unref()
  constructor(module: WebAssembly.Module, notify: Notify = () => {}, clock = Date.now) {
    this.module = module
    this.notify = notify
    this.clock = clock
  }
  close() {
    clearInterval(this.sweep)
    this.rooms.clear()
  }
  authorize(token: string, requested: string) {
    const room = this.rooms.get(requested.slice(-6))
    return (
      !!room &&
      requested === channel(room.code) &&
      room.expires > this.clock() &&
      room.players.some((p) => p.id === identity(token))
    )
  }
  handle(token: string, cmd: SkyCommand): SkyRoom | null {
    if (!/^[a-f0-9]{32}$/.test(token)) throw new SkyError('Invalid pilot session.')
    const id = identity(token),
      now = this.clock()
    let r: Room
    if (cmd.op === 'create') {
      let code = invite()
      while (this.rooms.has(code)) code = invite()
      r = {
        code,
        course: cmd.course,
        fill: cmd.fill,
        round: 0,
        start: 0,
        end: false,
        revision: 1,
        players: [pilot(cmd.name, cmd.model, id, now)],
        expires: now + lifetime,
      }
      this.rooms.set(code, r)
    } else {
      const found = this.rooms.get(cmd.code)
      if (!found || found.expires <= now) throw new SkyError('Room expired. Create a new race.')
      r = found
    }
    const before = r.revision
    if (cmd.op !== 'join' && !r.players.some((p) => p.id === id))
      throw new SkyError('Your seat is no longer available.')
    advance(r, now)
    for (let i = r.players.length - 1; i >= 0; i--) {
      const p = r.players[i]
      if (p.id && p.id !== id && now - p.seen > 30000) release(r, i)
    }
    let seat = r.players.findIndex((p) => p.id === id)
    if (seat < 0 && cmd.op === 'join') {
      if (r.start) throw new SkyError('This race has started.')
      if (r.players.length >= 6) throw new SkyError('All six seats are taken.')
      seat = r.players.push(pilot(cmd.name, cmd.model, id, now)) - 1
      r.revision++
    }
    const me = r.players[seat]
    if (now - me.seen > 2500) me.input = 0
    me.seen = now
    r.expires = now + lifetime
    if (cmd.op === 'leave') {
      release(r, seat)
      if (host(r) < 0) this.rooms.delete(r.code)
    } else if ('round' in cmd && cmd.round === r.round) {
      if (cmd.op === 'fly') {
        if (r.start && !r.end && me.seq < cmd.seq) {
          me.input = cmd.keys === AI ? AI : cmd.keys | (me.input & keys.use)
          me.seq = cmd.seq
        }
      } else if (cmd.op === 'ship') {
        if (r.start) throw new SkyError('This race has started.')
        me.model = cmd.model
        r.revision++
      } else {
        if (host(r) !== seat) throw new SkyError('Only the host can do that.')
        if (cmd.op === 'again') {
          if (!r.end) throw new SkyError('The race is still running.')
          r.players = r.players.filter((p) => p.id)
          r.race = undefined
          r.start = 0
          r.end = false
        } else {
          if (r.start) throw new SkyError('This race has started.')
          if (cmd.op === 'setup') {
            r.course = cmd.course
            r.fill = cmd.fill
          } else {
            if (!r.fill && r.players.length < 2) throw new SkyError('Invite another pilot or enable AI.')
            if (r.fill)
              while (r.players.length < 6) {
                const i = r.players.length
                r.players.push(pilot(pilots[i], i % 3, '', 0))
              }
            r.round++
            r.start = now + 3500
            r.players.forEach((p) => {
              p.input = 0
              p.seq = 0
            })
            r.race = createRace(
              this.module,
              r.course,
              r.players.map((p) => p.model),
            )
          }
        }
        r.revision++
      }
    }
    if (r.revision !== before && host(r) >= 0) this.notify(channel(r.code), r.revision)
    if (cmd.op === 'leave') return null
    return {
      code: r.code,
      now,
      start: r.start,
      course: r.course,
      round: r.round,
      fill: r.fill,
      revision: r.revision,
      seat,
      host: host(r),
      ack: me.seq,
      end: r.end,
      players: r.players.map((p) => ({ name: p.name, model: p.model, bot: p.bot })),
      state: r.race?.snapshot(controls(r, now)) ?? null,
    }
  }
}

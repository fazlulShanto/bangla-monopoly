import { z } from 'zod'

const name = z.string().trim().min(1, 'Enter a pilot name.').max(20)
const code = z.string().regex(/^[A-HJ-NP-Z2-9]{6}$/, 'Enter a six-character invite code.')
const model = z.int().min(0).max(2)
const setup = { course: z.int().min(0).max(2), fill: z.boolean() }
const round = z.int().nonnegative()
export const skyCommand = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('create'), name, model, ...setup }),
  z.strictObject({ op: z.literal('join'), code, name, model }),
  z.strictObject({ op: z.literal('sync'), code }),
  z.strictObject({ op: z.literal('setup'), code, round, ...setup }),
  z.strictObject({ op: z.literal('ship'), code, round, model }),
  z.strictObject({ op: z.literal('start'), code, round }),
  z.strictObject({
    op: z.literal('fly'),
    code,
    round,
    seq: z.int().positive(),
    keys: z.int().min(0).max(256),
  }),
  z.strictObject({ op: z.literal('again'), code, round }),
  z.strictObject({ op: z.literal('leave'), code }),
])
export type SkyCommand = z.infer<typeof skyCommand>
export type SkyRoom = {
  code: string
  now: number
  start: number
  round: number
  course: number
  fill: boolean
  host: number
  seat: number
  revision: number
  ack: number
  end: boolean
  players: { name: string; model: number; bot: boolean }[]
  state: import('./simulation.ts').Snapshot | null
}

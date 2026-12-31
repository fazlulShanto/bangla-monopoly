import { z } from 'zod';
import { AI } from './constants.mjs';
import { NITRO, PULSE } from './powers.mjs';

const name = z.string().trim().min(1, 'Enter a driver name.').max(20);
const code = z.string().regex(/^[A-HJ-NP-Z2-9]{6}$/, 'Enter the six-character invite code.');
const count = z.number().int().nonnegative();
const course = z.enum(['coast', 'summit', 'harbor']);
const vehicle = z.enum(['gt', 'bike']);
const controls = count.max(127 | NITRO | PULSE).refine(keys => keys === AI || !(keys & AI));
const update = { code, round: count, cursor: count };
export const raceCommandSchema = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('create'), name, course: course.optional(), vehicle: vehicle.optional() }),
  z.strictObject({ op: z.literal('setup'), ...update, course, vehicle }),
  z.strictObject({ op: z.literal('join'), code, name, rejoin: z.boolean() }),
  z.strictObject({ op: z.literal('leave'), code }),
  z.strictObject({ op: z.literal('sync'), ...update }),
  z.strictObject({ op: z.literal('fill'), ...update, fill: z.boolean() }),
  z.strictObject({ op: z.literal('start'), ...update }),
  z.strictObject({ op: z.literal('again'), ...update }),
  z.strictObject({
    op: z.literal('drive'), ...update,
    inputs: z.array(z.tuple([count.positive(), count, controls])).max(24),
  }),
]);

export type RaceCommand = z.infer<typeof raceCommandSchema>;
export type RaceEvent = [tick: number, seat: number, keys: number, sequence?: number];
export type RaceView = {
  code: string;
  course: z.infer<typeof course>;
  vehicle: z.infer<typeof vehicle>;
  round: number;
  start: number;
  now: number;
  host: number;
  seat: number;
  fill: boolean;
  humans: number;
  players: { name: string; bot: boolean; done: boolean }[];
  revision: number;
  cursor: number;
  ack: number;
  events: RaceEvent[];
};

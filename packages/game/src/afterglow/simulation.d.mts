import type { RaceView } from './protocol.ts';
import type { Power } from './powers.mjs';
export function createRace(bytes: BufferSource, solo?: boolean): {
  reset(count?: number, course?: RaceView['course'], vehicle?: RaceView['vehicle'], humanSeats?: number): void;
  readonly ticks: number;
  readonly cars: Array<{ finish: number; state: Float64Array; air: Float64Array; bike: boolean; power: Power; lapTimes: number[] }>;
  tick(keys?: number[] | number): void;
};

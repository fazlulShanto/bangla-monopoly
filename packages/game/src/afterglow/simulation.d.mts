export function createRace(bytes: BufferSource, solo?: boolean): {
  reset(count?: number): void;
  readonly ticks: number;
  readonly cars: Array<{ finish: number; state: Float64Array; lapTimes: number[] }>;
  tick(keys?: number[] | number): void;
};

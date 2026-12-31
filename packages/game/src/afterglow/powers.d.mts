export const NITRO: 256;
export const PULSE: 512;
export const FLASH: number;
export const STUN: number;
export const BURN: number;
export const PROTECTION: number;
export const RANGE: number;
export const CAPACITY: number;
export type Power = {
  nitro: number; pulse: number; next: number; burn: number; stun: number; shield: number;
  flash: number; victim: number; message: string; notice: number;
};

export const AI = 128
export const recover = 64
export const tickRate = 120
export const settleTicks = 90
export const tickAt = (ms) => Math.max(0, Math.floor((ms * tickRate) / 1000))
export const colors = [0xff4b0c, 0x35baff, 0xf5e6c8, 0xffbd14, 0xce2446, 0x63dab6]

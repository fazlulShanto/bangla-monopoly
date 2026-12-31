// Engine whine and short effects synthesized on the first user gesture.
export function audio() {
  let ctx, engine, gain, previous
  let enabled = localStorage.getItem('skybreak.sound') !== 'off'
  function unlock() {
    if (!enabled || !window.AudioContext) return
    if (!ctx) {
      ctx = new AudioContext()
      gain = ctx.createGain()
      gain.gain.value = 0
      engine = ctx.createOscillator()
      engine.type = 'triangle'
      engine.connect(gain).connect(ctx.destination)
      engine.start()
    }
    if (ctx.state === 'suspended') void ctx.resume()
  }
  function chirp(from, to, seconds) {
    if (!ctx || !enabled) return
    const tone = ctx.createOscillator(),
      g = ctx.createGain(),
      t = ctx.currentTime
    tone.frequency.setValueAtTime(from, t)
    tone.frequency.exponentialRampToValueAtTime(to, t + seconds)
    g.gain.setValueAtTime(0.084, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds)
    tone.connect(g).connect(ctx.destination)
    tone.start()
    tone.stop(t + seconds)
  }
  return {
    unlock,
    get enabled() {
      return enabled
    },
    toggle() {
      enabled = !enabled
      localStorage.setItem('skybreak.sound', enabled ? 'on' : 'off')
      unlock()
    },
    update(s, count) {
      if (!ctx) return
      const t = ctx.currentTime
      gain.gain.setTargetAtTime(s && enabled ? 0.022 + s[2] * 0.00021 : 0, t, 0.06)
      if (!s) {
        previous = null
        return
      }
      engine.frequency.setTargetAtTime(47 + s[2] * 0.74 + s[11] * 49, t, 0.055)
      if (previous) {
        if (previous.count !== count && count >= 0) chirp(count ? 480 : 960, count ? 480 : 1180, 0.3)
        if (previous.cargo !== s[8]) chirp(s[8] ? 540 : 740, s[8] ? 1420 : 116, 0.28)
        if (previous.hit < s[10]) chirp(157, 34, 0.26)
        if (previous.boost < s[5]) chirp(105, 740, 0.48)
      }
      previous = { count, cargo: s[8], hit: s[10], boost: s[5] }
    },
  }
}

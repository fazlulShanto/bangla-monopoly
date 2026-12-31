// Engine firing pulses, tire scrub and wind follow the vehicle telemetry.
export function motor() {
  const audio = new AudioContext()
  const output = audio.createGain()
  output.gain.value = 0
  output.connect(audio.destination)
  const filter = audio.createBiquadFilter()
  filter.type = 'lowpass'
  filter.connect(output)
  const tones = [0.5, 1, 2, 3.01].map((ratio, i) => {
    const wave = audio.createOscillator(),
      volume = audio.createGain()
    wave.type = i === 2 ? 'sawtooth' : 'triangle'
    volume.gain.value = [0.12, 0.14, 0.06, 0.045][i]
    wave.connect(volume).connect(filter)
    wave.start()
    return { wave, ratio }
  })
  const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  function noise(freq, q) {
    const source = audio.createBufferSource(),
      band = audio.createBiquadFilter(),
      vol = audio.createGain()
    source.buffer = buffer
    source.loop = true
    band.type = 'bandpass'
    band.frequency.value = freq
    band.Q.value = q
    vol.gain.value = 0
    source.connect(band).connect(vol).connect(output)
    source.start()
    return vol.gain
  }
  const wind = noise(390, 0.52),
    scrub = noise(1380, 6),
    thud = noise(104, 0.68)
  const adjust = (param, value) => param.setTargetAtTime(value, audio.currentTime, 0.032)
  const jet = noise(1680, 0.63)
  let wasHit = false,
    wasFired = false
  function discharge(hit) {
    const tone = audio.createOscillator(),
      gain = audio.createGain(),
      start = audio.currentTime
    tone.type = hit ? 'sawtooth' : 'triangle'
    tone.frequency.setValueAtTime(hit ? 164 : 860, start)
    tone.frequency.exponentialRampToValueAtTime(42, start + 0.29)
    gain.gain.setValueAtTime(0.29, start)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.4)
    tone.connect(gain).connect(output)
    tone.start()
    tone.stop(start + 0.42)
  }
  return {
    sound(on) {
      if (on) audio.resume()
      adjust(output.gain, on ? 0.45 : 0)
    },
    update(s, gas, power, bike) {
      if (power.stun && !wasHit) discharge(true)
      if (power.flash && !wasFired) discharge(false)
      wasHit = !!power.stun
      wasFired = !!power.flash
      adjust(jet, power.burn ? 0.27 : 0)
      const hz = Math.max(s[11], 950) / (bike ? 19 : 30)
      for (const { wave, ratio } of tones) adjust(wave.frequency, hz * ratio)
      adjust(filter.frequency, 190 + hz * (1.55 + gas * 2.9))
      adjust(wind, 0.24 * (s[3] / 62) ** 1.7)
      adjust(scrub, Math.min(0.52, Math.max(0, s[9] - 0.087) * 2.1))
      adjust(thud, Math.min(1.65, s[14] * 0.19))
    },
    close() {
      audio.close()
    },
  }
}

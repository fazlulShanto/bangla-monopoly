import { wrap, ramps } from '@deshi/game/afterglow/circuit.mjs'
import { hills } from './jungle.mjs'
import cruise from './sound/cruise.wav'
import pull from './sound/pull.wav'
import rev from './sound/rev.wav'
import canopy from './sound/canopy.mp3'
import coast from './sound/coast.mp3'
import score from './sound/slipstream.mp3'

// The standalone build embeds bytes. Game Night serves the same clips by URL.
async function decode(audio, clip) {
  if (typeof clip !== 'string') return audio.decodeAudioData(clip.slice().buffer)
  const response = await fetch(clip)
  if (!response.ok) throw Error('Audio asset unavailable')
  return audio.decodeAudioData(await response.arrayBuffer())
}

export function motor() {
  const audio = new AudioContext({ latencyHint: 'interactive' })
  const gain = (destination) => {
    const node = audio.createGain()
    node.gain.value = 0
    node.connect(destination)
    return node
  }
  const master = gain(audio.destination)
  const set = (param, value, fade = 0.04) => param.setTargetAtTime(value, audio.currentTime, fade)
  const loops = new Map()
  function loop(clip) {
    if (loops.has(clip)) return loops.get(clip)
    const source = audio.createBufferSource()
    const level = gain(master)
    source.loop = true
    source.connect(level)
    const voice = { volume: level.gain, rate: source.playbackRate }
    loops.set(clip, voice)
    decode(audio, clip)
      .then((buffer) => {
        if (audio.state === 'closed') return
        source.buffer = buffer
        source.start()
        // Avoid a hard edge if a network request finishes during a race.
        level.gain.cancelScheduledValues(audio.currentTime)
        level.gain.setValueAtTime(0, audio.currentTime)
        if (clip === score) set(level.gain, music ? 0.055 : 0, 0.35)
      })
      .catch(() => console.warn('Afterglow could not load an audio layer.'))
    return voice
  }

  const idle = loop(cruise)
  const drive = loop(pull)
  const top = loop(rev)
  const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  function noise(freq, q, destination = master) {
    const source = audio.createBufferSource()
    const band = audio.createBiquadFilter()
    const level = gain(destination)
    source.buffer = buffer
    source.loop = true
    band.type = 'bandpass'
    band.frequency.value = freq
    band.Q.value = q
    source.connect(band).connect(level)
    source.start(0, Math.random())
    return level.gain
  }
  const wind = noise(510, 0.61)
  const tread = noise(3100, 0.88)
  const skid = noise(1640, 5.5)
  const jets = noise(2300, 0.66)
  const pan = audio.createStereoPanner()
  pan.connect(master)
  const wash = noise(880, 0.64, pan)
  const rumble = noise(155, 0.49, pan)

  // Short impact transients use a filtered noise attack and a damped low end.
  function hit(level, hz, duration, grit) {
    const now = audio.currentTime
    const body = audio.createOscillator()
    const snap = audio.createBufferSource()
    const low = gain(master)
    const high = gain(master)
    snap.buffer = buffer
    body.frequency.setValueAtTime(hz, now)
    body.frequency.exponentialRampToValueAtTime(42, now + duration)
    body.connect(low)
    snap.connect(high)
    low.gain.linearRampToValueAtTime(level, now + 0.005)
    low.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    high.gain.linearRampToValueAtTime(grit, now + 0.003)
    high.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.46)
    body.start(now)
    snap.start(now, Math.random())
    body.stop(now + duration)
    snap.stop(now + duration)
  }

  let active = false,
    music = true,
    course,
    birds,
    surf
  let gear = 1,
    airborne = false,
    stunned = false,
    fired = false,
    burning = false,
    impact = 0
  function environment(speed, distance) {
    const t = audio.currentTime
    const breeze = 0.68 + Math.sin(t * 0.52) * 0.18 + Math.sin(t * 1.12) * 0.1
    let water = 0,
      side = 0
    if (course === 'jungle') {
      // The same landmarks drive the picture and the stereo position of the falls.
      for (const hill of hills) {
        const near = Math.max(0, 1 - Math.abs(distance - hill.d) / 72)
        if (near > water) {
          water = near
          side = hill.side * near
        }
      }
      for (const lip of ramps) {
        if (lip === ramps[1]) continue
        const near = Math.max(0, 1 - Math.abs(distance - lip - 72) / 108)
        if (near > water) {
          water = near
          side = near * Math.sin((distance - lip - 72) / 34)
        }
      }
    }
    const mountain = course === 'summit'
    set(pan.pan, side * 0.8, 0.13)
    set(wash, water * 0.14 + (mountain ? breeze * 0.056 : 0), 0.16)
    set(rumble, water * 0.13 + (mountain ? 0.13 : 0.035) * breeze, 0.2)
    if (birds)
      set(birds.volume, course === 'jungle' ? 0.48 - water * 0.11 : mountain ? 0.14 : 0, 0.2)
    if (surf) set(surf.volume, course === 'coast' ? 0.32 : course === 'harbor' ? 0.17 : 0, 0.2)
    set(wind, speed * speed * 0.16 + (airborne ? 0.12 : 0), 0.09)
  }

  return {
    sound(on, playMusic, map) {
      active = on
      music = playMusic
      course = map
      if (active) {
        audio.resume()
        if (course === 'jungle' || course === 'summit') birds = loop(canopy)
        else surf = loop(coast)
        if (music) loop(score)
      }
      if (loops.has(score)) set(loops.get(score).volume, music ? 0.055 : 0, 0.11)
      set(master.gain, on ? 0.86 : 0, 0.035)
    },
    update(s, gas, power, bike, air) {
      if (!active) return
      if (power.stun && !stunned) hit(0.39, 191, 0.4, 0.24)
      if (power.flash && !fired) hit(0.19, 940, 0.3, 0.1)
      if (power.burn && !burning) hit(0.14, 128, 0.19, 0.075)
      if (airborne && air[6] > 1) hit(0.33, 102, 0.36, 0.19)
      if (s[14] > impact + 1.2) hit(0.24, 137, 0.28, 0.21)
      if (s[10] !== gear && s[3] > 12) hit(0.08, 152, 0.12, 0.055)
      impact = s[14]
      gear = s[10]
      stunned = !!power.stun
      fired = !!power.flash
      burning = !!power.burn
      airborne = !!air[3]

      // Blend steady exhaust recordings across the rev range. Throttle affects
      // load independently of pitch, so a lift or a gear change is audible.
      const rpm = Math.max(980, Math.min(8200, s[11]))
      const speed = Math.min(1, s[3] / 72)
      const low = Math.max(0, Math.min(1, (3400 - rpm) / 2100))
      const high = Math.max(0, Math.min(1, (rpm - 3900) / 3600))
      const load = (s[12] > 0.04 ? 0.35 : airborne ? 0.49 : 1) * (0.28 + 0.25 * gas)
      const pitch = (bike ? 1.44 : 1) * (airborne ? 1.085 : 1)
      set(idle.rate, pitch * (0.49 + rpm / 3400))
      set(drive.rate, pitch * (0.33 + rpm / 4300))
      set(top.rate, pitch * (0.22 + rpm / 7000))
      set(idle.volume, low * load)
      set(drive.volume, (1 - low) * (1 - 0.47 * high) * load)
      set(top.volume, high * load * 0.69)
      set(tread, airborne ? 0 : speed * (Math.abs(s[1]) > 6.25 ? 0.092 : 0.032))
      set(skid, Math.min(0.37, Math.max(0, s[9] - 0.084) * 1.7))
      set(jets, burning ? 0.096 : 0, 0.073)
      environment(speed, wrap(s[0]))
    },
    close() {
      audio.close()
    },
  }
}

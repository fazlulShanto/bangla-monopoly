import { createRace } from '@deshi/game/afterglow/simulation.mjs'
import { NITRO, PULSE } from '@deshi/game/afterglow/powers.mjs'
import { choices, inventory, powerHud } from './options.mjs'
import { sample, length, step, ramps, courses, vehicles, showCircuit } from '@deshi/game/afterglow/circuit.mjs'
import { renderRace } from './render.mjs'
import { motor } from './audio.mjs'
import { timeline } from './timeline.mjs'
import { AI, recover, sensitivityBits, tickAt } from '@deshi/game/afterglow/constants.mjs'
import { lobby, multiplayerMenu, ranking } from './lobby.mjs'
import { icon } from './icons.mjs'
import wasmUrl from '@deshi/game/afterglow/afterglow.wasm?url'
import './style.css'

const stopwatch = (seconds) => {
  const ms = Math.floor(seconds * 1000)
  return (
    Math.floor(ms / 60000) +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
    '.' +
    String(ms % 1000).padStart(3, '0')
  )
}
const symbols = {
  music:
    '<path d="M9 17V6l11-3v12M9 10l11-3"/><ellipse cx="6" cy="17" rx="3" ry="2.5"/><ellipse cx="17" cy="15" rx="3" ry="2.5"/>',
  quiet:
    '<path d="M9 17v-5m0-6 11-3v10M13 9l7-2M3 3l18 18"/><ellipse cx="6" cy="17" rx="3" ry="2.5"/><path d="M17 17a3 2.5 0 0 1-3-2"/>',
  camera: '<path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/>',
  pause: '<path stroke-width="4" d="M8 5v14M16 5v14"/>',
  flag: '<path d="M5 21V4c6-5 9 5 15 0v11c-6 5-9-5-15 0"/>',
  gauge: '<path d="M3 18v-4m6 4V8m6 10V4m6 14V9"/>',
}
function symbol(name) {
  return symbols[name]
    ? '<svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">' +
        symbols[name] +
        '</svg>'
    : icon(name)
}
const button = (act, label, cls = '', title = '') =>
  '<button type="button" data-race="' +
  act +
  '" class="' +
  cls +
  '" ' +
  (title ? 'title="' + title + '" aria-label="' + title + '"' : '') +
  '>' +
  label +
  '</button>'
const keys =
  '<div class="drive-keys"><span><kbd>W</kbd><kbd>S</kbd> Gas / brake</span><span><kbd>A</kbd><kbd>D</kbd> Steer</span><span><kbd>E</kbd> Nitro</span><span><kbd>F</kbd> Knockout</span><span><kbd>Space</kbd> Handbrake</span><span><kbd>C</kbd> Camera</span><span><kbd>R</kbd> Recover</span><span><kbd>Esc</kbd> Pause</span></div>'
const libraryBtn = button('exit', icon('back', 18) + ' All games', 'race-back')
const cameras = ['chase', 'far', 'hood']

function mapMarkup(cars, seat) {
  const points = [],
    xs = [],
    zs = []
  for (let i = 0; i < length; i += 6) {
    const p = sample(i).p
    xs.push(p.x)
    zs.push(p.z)
    points.push(p.x.toFixed(0) + ',' + p.z.toFixed(0))
  }
  const d = 'M' + points.join(' ') + 'Z'
  const x = Math.min(...xs) - 56,
    z = Math.min(...zs) - 56
  const bounds = [x, z, Math.max(...xs) - x + 56, Math.max(...zs) - z + 56].join(' ')
  return (
    '<svg class="race-map" viewBox="' +
    bounds +
    '"><path d="' +
    d +
    '" stroke="#060b15aa" stroke-width="46" fill="none"/><path d="' +
    d +
    '" stroke="#fff" stroke-width="19" fill="none"/><path d="M-42 0h84" stroke="#ffbb45" stroke-width="15"/>' +
    ramps
      .map((d) => {
        const { x, z } = sample(d).p
        return (
          '<path transform="translate(' +
          x +
          ' ' +
          z +
          ')" d="M0 -38L38 0 0 38 -38 0Z" stroke="#092528" stroke-width="8" fill="#41ffd9"/>'
        )
      })
      .join('') +
    cars
      .map(
        (car, i) =>
          '<circle id="dot' +
          i +
          '" fill="' +
          (i !== seat ? '#fff' : '#ff7337') +
          '" stroke="#101520" stroke-width="8" r="' +
          (i !== seat ? 23 : 36) +
          '"/>',
      )
      .reverse()
      .join('') +
    '</svg>'
  )
}
const pad = (key, content) => '<button type="button" data-pad="' + key + '">' + content + '</button>'
export async function launchRace(app, exit, sound) {
  const response = await fetch(wasmUrl)
  if (!response.ok) throw Error('Failed to load the driving engine.')
  const race = createRace(await response.arrayBuffer())
  let seat = 0,
    player = race.cars[0],
    s = player.state
  let recovering = false,
    lastRanking = ''
  const abort = new AbortController()
  const listen = (el, event, fn) => el.addEventListener(event, fn, { signal: abort.signal })
  const $ = (sel) => app.querySelector(sel)
  const held = new Set(),
    touches = new Map()
  const pressed = (key, alt) => held.has(key) || held.has(alt) || [...touches.values()].includes(key)
  let course = 'coast',
    vehicle = 'gt',
    queued = 0
  const scoreKey = () => 'afterglow.best.v2.' + course + '.' + vehicle
  const best = () =>
    Number(
      localStorage.getItem(scoreKey()) ||
        (course === 'coast' && vehicle === 'gt' ? localStorage.getItem('afterglow.best.v1') : 0) ||
        0,
    )
  let phase = 'loading',
    previous,
    frame,
    view,
    engine,
    automatic = false,
    now = 0,
    last = 0,
    acc = 0,
    count = 0,
    cam = 0
  let music = localStorage.getItem('afterglow.music') !== 'off'
  let timing = false,
    frames = 0,
    span = 0,
    simTime = 0,
    steps = 0,
    assist = localStorage.getItem('afterglow.assist') !== 'off'
  const savedGain = Number(localStorage.getItem('afterglow.sensitivity'))
  let sensitivity = sensitivityBits(savedGain) ? savedGain : 1
  let lane = 0
  let throttle = 0,
    messageUntil = 0,
    displayAt = 0
  const gearKeys = [
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'KeyW',
    'KeyS',
    'KeyA',
    'KeyD',
    'KeyE',
    'KeyF',
    'Space',
  ]
  app.innerHTML =
    '<main class="race" data-mode="loading"><canvas aria-label="Afterglow circuit"></canvas><div class="race-overlay"></div><div class="race-timing" hidden></div><div class="race-screen"><h1>Afterglow</h1><p>Preparing the circuit…</p></div></main>'
  const root = $('.race'),
    overlay = $('.race-overlay'),
    screen = $('.race-screen'),
    stats = $('.race-timing')
  function setPhase(next) {
    phase = next
    root.dataset.mode = phase
    syncAudio()
  }
  function syncAudio() {
    const racing = phase === 'running' || phase === 'count'
    engine?.sound(sound && racing && !document.hidden, music, course)
  }
  function musicButton() {
    return button(
      'music',
      symbol(music ? 'music' : 'quiet'),
      'race-tool',
      music ? 'Turn music off (N)' : 'Turn music on (N)',
    )
  }
  function audioButton() {
    return button(
      'audio',
      symbol(sound ? 'volume' : 'mute'),
      'race-tool',
      sound ? 'Mute all sound (M)' : 'Enable sound (M)',
    )
  }
  const tools = () =>
    '<div class="race-tools">' +
    button('stats', symbol('gauge'), 'race-tool', 'Performance (T)') +
    musicButton() +
    audioButton() +
    '</div>'
  function assistButton() {
    return button(
      'assist',
      'Driving assist <b>' + (assist ? 'On' : 'Off') + '</b>',
      'race-assist',
      'Driving assist ' + (assist ? 'on' : 'off') + ' · Steer and brake through bends automatically',
    )
  }
  function steeringSetting() {
    return (
      '<div class="race-sensitivity"><label for="steering-gain">Steering sensitivity</label>' +
      '<input type="range" id="steering-gain" min="0.5" max="2" step="0.25" value="' +
      sensitivity +
      '" aria-valuetext="' +
      sensitivity +
      '×">' +
      '<output for="steering-gain">' +
      sensitivity +
      '×</output></div>'
    )
  }
  function intro() {
    setPhase('intro')
    overlay.innerHTML = libraryBtn + tools()
    const record = best()
    screen.innerHTML =
      '<h1>Afterglow</h1>' +
      choices(course, vehicle) +
      '<div class="race-info">2 laps &nbsp; / &nbsp; ' +
      ((length * 2) / 1000).toFixed(2) +
      ' km &nbsp; / &nbsp; 6 drivers</div>' +
      (record ? '<div class="record">Best race &nbsp; ' + stopwatch(record) + '</div>' : '') +
      steeringSetting() +
      '<div class="race-options">' +
      button('start', 'Start race' + icon('arrow'), 'ignite') +
      button('multi', icon('users') + 'Multiplayer', 'neutral') +
      '</div><div class="race-secondary">' +
      assistButton() +
      button('watch', icon('play', 15) + 'Watch AI', 'race-exit') +
      '</div>' +
      keys
  }
  const online = lobby({
    root,
    button,
    settings: () => ({ course, vehicle }),
    reset() {
      selectGrid()
      intro()
    },
    update(room, markup, wake) {
      if (!room.start) {
        selectGrid(room)
        setPhase('lobby')
        overlay.innerHTML = button('leave', icon('back') + ' Leave lobby', 'race-back') + tools()
        screen.innerHTML = markup
        return
      }
      start(false, room)
      return timeline(race, room, wake)
    },
  })
  function selectGrid(room) {
    clearKeys()
    course = room?.course ?? course
    vehicle = room?.vehicle ?? vehicle
    showCircuit(course)
    seat = room?.start ? room.seat : 0
    view.configure(course, vehicle, seat)
    race.reset(room?.start ? room.players.length : 6, course, vehicle, room?.humans ?? 0)
    player = race.cars[seat]
    s = player.state
    lastRanking = ''
  }
  function headsUp() {
    overlay.innerHTML =
      '<div class="race-pos"><b id="place"></b><span> / ' +
      race.cars.length +
      '</span><em>Position</em></div>' +
      '<div class="lap">Lap <strong id="lap"></strong> / 2<div id="clock"></div></div>' +
      '<div class="race-tools">' +
      button('stats', symbol('gauge'), 'race-tool', 'Performance (T)') +
      musicButton() +
      audioButton() +
      button('cam', symbol('camera'), 'race-tool', 'Camera (C)') +
      button('pause', symbol('pause'), 'race-tool', online.room ? 'Race menu (Esc)' : 'Pause (Esc)') +
      '</div>' +
      mapMarkup(race.cars, seat) +
      (online.room
        ? '<ol class="online-standing"></ol><div role="status" class="net-warning"></div>'
        : '') +
      '<div class="dash"><div><strong id="kmh">0</strong><span>KM/H</span><b id="gear">1</b></div><div class="tach"><div></div></div></div>' +
      '<div class="race-count"></div><div class="race-note" role="status"></div>' +
      (ramps.length ? '<div class="race-air" hidden><b></b><span></span></div>' : '') +
      inventory +
      (automatic
        ? '<div class="watching">AI driver</div>'
        : '<div class="pedals"><div>' +
          pad('ArrowLeft', icon('back', 28)) +
          pad('ArrowRight', icon('arrow', 28)) +
          '</div><div>' +
          pad('ArrowDown', 'Brake') +
          pad('ArrowUp', 'Gas') +
          '</div></div>')
    if (automatic) {
      $('.inventory').inert = true
      for (const key of root.querySelectorAll('.inventory kbd')) key.remove()
    }
    screen.innerHTML = ''
    hud()
  }
  function hud() {
    $('#place').textContent = race.standing.indexOf(player) + 1
    $('#lap').textContent = player.lap
    $('#clock').textContent = stopwatch(race.clock)
    $('#kmh').textContent = Math.round(s[3] * 3.6)
    $('#gear').textContent = s[10]
    $('.tach div').style.transform = 'scaleX(' + Math.min(1, s[11] / 7900) + ')'
    race.cars.forEach((car, i) => {
      const p = sample(car.state[0]).p
      $('#dot' + i).setAttribute('transform', 'translate(' + p.x + ' ' + p.z + ')')
    })
    if (online.room) {
      const names = ranking(online.room, race.standing, race.cars)
      if (names !== lastRanking) $('.online-standing').innerHTML = lastRanking = names
    }
    powerHud($, player, race.cars)
    if (ramps.length) {
      const air = player.air
      const display = $('.race-air')
      const approach = ramps.some((lip) => {
        const gap = lip - (s[0] % length)
        return gap > 0 && gap < Math.max(46, s[3] * 2.2)
      })
      display.hidden = !air[3] && !air[6] && !approach
      if (!display.hidden) {
        const jumping = air[3] || air[6]
        display.classList.toggle('roll', jumping ? !!air[4] : s[1] > 0)
        display.firstChild.textContent = jumping
          ? air[4]
            ? 'Barrel roll'
            : 'Air time'
          : 'Jump  /  Roll →'
        display.lastChild.textContent = jumping
          ? air[2].toFixed(2) + ' s  ·  ' + Math.round(air[5]) + ' m' + (air[7] ? '  +1 Nitro' : '')
          : 'Right lane · 87+ km/h'
      }
    }
    const note = $('.race-note')
    if (phase === 'count' && assist && !automatic) {
      note.textContent = matchMedia('(pointer: coarse)').matches
        ? 'Hold Gas · Tap ← / → to switch lanes'
        : 'Hold W · Tap A / D to switch lanes'
    } else if (now >= messageUntil) {
      let hint = ''
      if (!automatic && !player.power.notice && !player.power.shield && !player.power.stun) {
        if (assist) {
          if (s[13] > 0.2 && !pressed('ArrowDown', 'KeyS')) hint = 'Brake assist'
        } else if (s[3] > sample(s[0] + s[3] * 0.28).limit + 2) hint = 'Brake'
      }
      note.textContent = hint
    }
  }
  function start(auto, room) {
    automatic = auto
    if (window.AudioContext && !engine && sound) engine = motor()
    selectGrid(room)
    setPhase('count')
    count = 3
    acc = 0
    throttle = 0
    last = 0
    messageUntil = 0
    headsUp()
  }
  function pause() {
    if (phase !== 'running' && phase !== 'count') return
    previous = phase
    setPhase('pause')
    clearKeys()
    screen.innerHTML =
      (online.link
        ? '<h1>Race menu</h1><p class="race-course">The race continues with AI driving your car.</p>'
        : '<h1>Paused</h1>') +
      (automatic ? '' : steeringSetting()) +
      '<div class="race-options">' +
      button('resume', 'Resume' + icon('play'), 'ignite') +
      (online.link
        ? button('leave', 'Leave race', 'neutral')
        : button('restart', 'Restart', 'neutral')) +
      '</div>' +
      (!automatic ? assistButton() : '') +
      (online.link ? '' : button('exit', 'All games', 'race-exit')) +
      keys
  }
  function resume() {
    if (phase !== 'pause') return
    setPhase(online.link ? (online.elapsed() < 0 ? 'count' : 'running') : previous)
    screen.innerHTML = ''
    last = 0
  }
  function finish() {
    setPhase('finish')
    clearKeys()
    const record = !online.link && !automatic && (!best() || player.finish < best())
    if (record) localStorage.setItem(scoreKey(), String(player.finish))
    overlay.innerHTML = (online.link ? '' : libraryBtn) + tools()
    screen.innerHTML =
      '<h1>' +
      (automatic ? 'AI finish' : player === race.standing[0] ? 'Victory' : 'Race finish') +
      '</h1><div class="race-course">P' +
      (race.standing.indexOf(player) + 1) +
      ' / ' +
      race.cars.length +
      ' &nbsp; ' +
      stopwatch(player.finish) +
      '</div>' +
      player.lapTimes
        .map((t, i) => '<div class="race-info">Lap ' + (i + 1) + ' &nbsp; ' + stopwatch(t) + '</div>')
        .join('') +
      (record ? '<div class="record">New personal best</div>' : '') +
      '<div class="race-options">' +
      (online.link
        ? button('again', 'Back to lobby', 'ignite') + button('leave', 'Leave race', 'neutral')
        : button('start', 'Race again', 'ignite') + button('menu', 'Race menu', 'neutral')) +
      '</div>' +
      (online.link ? '<p class="grid-hint"></p><div class="race-error" role="alert"></div>' : '')
    if (online.link) online.rematch()
  }
  function leave() {
    cancelAnimationFrame(frame)
    abort.abort()
    engine?.close()
    view?.dispose()
    exit()
  }
  function clearKeys() {
    lane = 0
    queued = 0
    recovering = false
    held.clear()
    touches.clear()
    for (const b of app.querySelectorAll('.pressed')) b.classList.remove('pressed')
  }
  function action(key) {
    if (phase === 'loading') return
    if (key === 'exit') return leave()
    if (key === 'multi') {
      setPhase('multiplayer')
      overlay.innerHTML = button('back', icon('back') + ' Back', 'race-back') + tools()
      screen.innerHTML = multiplayerMenu(button)
      return
    }
    if (key === 'back') {
      if (!online.busy) intro()
      return
    }
    if (key === 'leave') return online.leave()
    if (key === 'copy' || key === 'link') return online.copy(key === 'link')
    if (['create', 'join', 'rejoin', 'launch', 'again'].includes(key)) {
      if (window.AudioContext && !engine && sound) engine = motor()
      return online.request(key === 'launch' ? 'start' : key)
    }
    if (key === 'assist') {
      lane = 0
      assist = !assist
      localStorage.setItem('afterglow.assist', assist ? 'on' : 'off')
      $('.race-assist').outerHTML = assistButton()
    }
    if (key === 'music') {
      music = !music
      localStorage.setItem('afterglow.music', music ? 'on' : 'off')
      syncAudio()
      $('[data-race=music]').outerHTML = musicButton()
    }
    if (key === 'audio') {
      sound = !sound
      localStorage.setItem('afterglow.sound',sound?'on':'off')
      if (window.AudioContext && !engine && sound) engine = motor()
      syncAudio()
      $('[data-race=audio]').outerHTML = audioButton()
    }
    if (key === 'stats') {
      timing = !timing
      stats.hidden = !timing
    }
    if (key === 'start' || key === 'watch' || key === 'restart')
      start(key === 'restart' ? automatic : key === 'watch')
    if (key === 'pause') pause()
    if (key === 'resume') resume()
    if (key === 'menu') {
      selectGrid()
      intro()
    }
    if (key === 'cam') cam = (cam + 1) % cameras.length
    if ((key === 'nitro' || key === 'pulse') && phase === 'running' && !automatic)
      queued |= key === 'nitro' ? NITRO : PULSE
    if (key === 'recover' && phase === 'running' && !automatic) {
      lane = 0
      recovering = true
    }
  }
  listen(root, 'input', (e) => {
    if (e.target.id !== 'steering-gain') return
    sensitivity = e.target.valueAsNumber
    $('.race-sensitivity output').textContent = sensitivity + '×'
    e.target.setAttribute('aria-valuetext', sensitivity + '×')
    localStorage.setItem('afterglow.sensitivity', String(sensitivity))
  })
  listen(root, 'change', (e) => {
    if (e.target.id === 'course' || e.target.id === 'vehicle') {
      const map = $('#course').value,
        model = $('#vehicle').value
      if (phase === 'lobby') online.request('setup')
      else if (phase === 'intro' && Object.hasOwn(courses, map) && Object.hasOwn(vehicles, model)) {
        course = map
        vehicle = model
        selectGrid()
        intro()
      }
      return
    }
    if (e.target.id === 'fill') online.request('fill')
  })
  listen(root, 'click', (e) => {
    const b = e.target.closest('[data-race]')
    if (b) {
      // Pointer presses fire immediately below. Keep keyboard and accessible clicks.
      if (e.detail && b.closest('.inventory')) return
      b.blur()
      action(b.dataset.race)
    }
  })
  // Remember the press even when both down and up happen between two frames.
  // Sending the selected side as a held key keeps replay and the server in sync.
  function pickLane(key) {
    if (!assist || automatic || (phase !== 'count' && phase !== 'running')) return
    if (key === 'Space') lane = 0
    if (held.has('Space')) return
    if (key === 'KeyA' || key === 'ArrowLeft') lane = 4
    if (key === 'KeyD' || key === 'ArrowRight') lane = 8
  }
  listen(root, 'pointerdown', (e) => {
    // A second finger does not reliably produce a click while Gas is held.
    const pickup = e.target.closest('.inventory button')
    if (pickup && e.button === 0) {
      e.preventDefault()
      action(pickup.dataset.race)
      return
    }
    const b = e.target.closest('[data-pad]')
    if (!b) return
    e.preventDefault()
    b.setPointerCapture(e.pointerId)
    b.classList.add('pressed')
    touches.set(e.pointerId, b.dataset.pad)
    pickLane(b.dataset.pad)
  })
  listen(root, 'lostpointercapture', (e) => {
    touches.delete(e.pointerId)
    e.target.closest('[data-pad]')?.classList.remove('pressed')
  })
  listen(window, 'keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('select')) return
    if (e.target.id === 'steering-gain' && e.code.startsWith('Arrow')) return
    if (phase === 'multiplayer' || phase === 'lobby') {
      if (e.code === 'Escape') action(phase === 'lobby' ? 'leave' : 'back')
      if (e.code === 'Enter' && phase === 'multiplayer' && e.target.matches('input'))
        action($('#invite').value.trim() ? 'join' : 'create')
      return
    }
    if (gearKeys.includes(e.code)) {
      if (e.code === 'Space' && e.target.closest('button')) return
      e.preventDefault()
      held.add(e.code)
      if (!e.repeat) pickLane(e.code)
    }
    if (e.repeat) return
    if (e.code === 'Enter' && !e.target.closest('button')) {
      if (phase === 'intro' || (phase === 'finish' && !online.link)) action('start')
      else resume()
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (phase === 'finish' && online.link) online.leave()
      else if (phase === 'intro' || phase === 'finish') leave()
      else if (phase === 'pause') resume()
      else pause()
    }
    const op = {
      KeyE: 'nitro',
      KeyF: 'pulse',
      KeyT: 'stats',
      KeyR: 'recover',
      KeyM: 'audio',
      KeyN: 'music',
      KeyC: 'cam',
    }[e.code]
    if (op) action(op)
  })
  listen(window, 'keyup', (e) => held.delete(e.code))
  listen(window, 'blur', () => {
    clearKeys()
    if (!online.link) pause()
  })
  listen(document, 'visibilitychange', () => {
    syncAudio()
    if (!document.hidden) return
    if (!online.link) pause()
    else if (phase === 'running' || phase === 'count') {
      clearKeys()
      online.link.advance(tickAt(online.elapsed()), AI)
    }
  })
  function controls() {
    if (automatic) return null
    throttle = Number(pressed('ArrowUp', 'KeyW'))
    const handbrake = held.has('Space')
    const steering =
      assist && !handbrake
        ? lane
        : (pressed('ArrowLeft', 'KeyA') ? 4 : 0) | (pressed('ArrowRight', 'KeyD') ? 8 : 0)
    const mask =
      throttle |
      (pressed('ArrowDown', 'KeyS') ? 2 : 0) |
      steering |
      sensitivityBits(sensitivity) |
      (handbrake ? 16 : 0) |
      (assist ? 32 : 0) |
      (recovering ? recover : 0) |
      queued
    queued = 0
    recovering = false
    return mask
  }
  function loop(timestamp) {
    const elapsed = last ? Math.max(0, (timestamp - last) / 1000) : 0
    const dt = Math.min(0.1, elapsed)
    last = timestamp
    now += dt
    if (phase === 'count') {
      count = online.link ? -online.elapsed() / 1000 : count - dt
      $('.race-count').textContent = Math.ceil(count) > 0 ? Math.ceil(count) : 'GO'
      if (count <= 0) setPhase('running')
    }
    if (phase === 'running' || (phase === 'pause' && online.link)) {
      const before = performance.now()
      const completed = player.lapTimes.length
      if (online.link) {
        steps += online.link.advance(
          tickAt(online.elapsed()),
          phase === 'pause' || document.hidden ? AI : controls(),
        )
      } else {
        acc += dt
        while (acc >= step && !player.finish) {
          race.tick(controls())
          acc -= step
          steps++
        }
      }
      simTime += performance.now() - before
      if (completed !== player.lapTimes.length) {
        messageUntil = now + 2.8
        $('.race-note').textContent = 'Final lap  ·  ' + stopwatch(player.lapTimes[0])
      }
      if (race.clock > 0.72) $('.race-count').textContent = ''
      if (now >= displayAt) {
        hud()
        displayAt = now + 1 / 30
      }
      if (online.link ? online.link.finished() : player.finish) finish()
    }
    engine?.update(s, automatic ? 0.68 : throttle, player.power, vehicle === 'bike', player.air)
    if (phase !== 'pause') {
      view.draw(
        phase === 'finish'
          ? 'finish'
          : ['intro', 'multiplayer', 'lobby'].includes(phase)
            ? 'intro'
            : cameras[cam],
        now,
        dt,
        seat,
      )
      frames++
      span += elapsed
      if (span >= 0.75) {
        stats.textContent =
          Math.round(frames / span) +
          ' FPS   /   ' +
          (steps ? ((1000 * simTime) / steps).toFixed(0) + ' µs per step' : 'Ready')
        frames = span = simTime = steps = 0
      }
    }
    frame = requestAnimationFrame(loop)
  }
  try {
    view = await renderRace($('canvas'), race.cars)
    selectGrid()
    view.draw('intro', 0, 0)
    intro()
    const invite = new URLSearchParams(location.search).get('room')
    if (invite) {
      action('multi')
      $('#invite').value = invite.slice(0, 6).toUpperCase()
    }
    frame = requestAnimationFrame(loop)
  } catch (e) {
    console.error(e)
    setPhase('error')
    screen.innerHTML =
      '<h1>Afterglow</h1><p>Unable to load the circuit. Check that WebGL 2 is enabled.</p>' + libraryBtn
  }
}

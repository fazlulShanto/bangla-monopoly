import {
  AI,
  colors,
  courses,
  createRace,
  hz,
  items,
  keys,
  laps,
  models,
  pilots,
  tracks,
} from '@deshi/game/skybreak/simulation.ts'
import { view } from './view.mjs'
import { connect, saved, forget } from './network.mjs'
import { audio } from './audio.mjs'

const escape = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const clock = (t) => Math.floor(t / 60) + ':' + (t % 60).toFixed(2).padStart(5, '0')
const short = ['Balanced', 'Top speed', 'Agility']
const button = (act, label, style = '', disabled = false) =>
  '<button data-act="' +
  act +
  '" class="' +
  style +
  '" ' +
  (disabled ? 'disabled' : '') +
  '>' +
  label +
  '</button>'
const paths = {
  sound: 'M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
  off: 'M3 9h4l5-4v14l-5-4H3z M16 9l6 6 M22 9l-6 6',
  back: 'M20 12H4m7-7-7 7 7 7',
  next: 'M4 12h16m-7-7 7 7-7 7',
  solo: 'M4 21V4q4-3 8 0t8 0v10q-4 3-8 0t-8 0',
  crew: 'M10 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21a8 7 0 0 1 16 0M17 6q5 3 0 6m2 3q3 1 3 5',
  keys: 'M2 5h20v14H2z M6 9h.1m4 0h.1m4 0h.1m4 0h.1M7 12h.1m4 0h.1m4 0h.1M8 15h8',
  pause: 'M8 5v14m8-14v14',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  full: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
}
const icon = (id) =>
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  paths[id] +
  '"/></svg>'
const tool = (act, label, id) =>
  '<button data-act="' +
  act +
  '" aria-label="' +
  label +
  '" title="' +
  label +
  '">' +
  icon(id) +
  '</button>'
const routes = tracks.map((track) =>
  track.points
    .filter((_, i) => !(i % 8))
    .map((p) => p.x + ',' + p.z)
    .join(' '),
)
const mapSVG = (i, race, seat) =>
  '<svg viewBox="-600 -600 1200 1200" aria-hidden="true"><polygon points="' +
  routes[i] +
  '" fill="none" stroke="#0a0d1c" stroke-width="66"/><polygon points="' +
  routes[i] +
  '" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="29"/>' +
  (race
    ? race.ships
        .map((_, i) => i)
        .sort((a, b) => Number(a === seat) - Number(b === seat))
        .map(
          (j) =>
            '<circle id="sb-dot-' +
            j +
            '" r="' +
            (seat === j ? 54 : 36) +
            '" stroke="#101024" stroke-width="14" fill="' +
            colors[j] +
            '"/>',
        )
        .join('')
    : '') +
  '</svg>'

export function launch(root, module, hosted = false) {
  root.className = 'skybreak'
  root.innerHTML =
    '<canvas class="sb-scene"></canvas><div class="sb-overlay"></div><div class="sb-notice" role="status"></div>'
  const $ = (s) => root.querySelector(s),
    overlay = $('.sb-overlay'),
    gfx = view($('canvas')),
    sound = audio()
  let invite = new URLSearchParams(location.search).get('room')?.toUpperCase()
  let page,
    course = 0,
    model = 0,
    seat = 0,
    room,
    net,
    race,
    players,
    angle = 0,
    paused = false,
    busy = false,
    held = 0,
    action = 0
  let epoch = 0,
    previous = 0,
    pausedAt = 0,
    inputs = [],
    noticeTimer,
    rankKey,
    helpFrom
  let assisted = localStorage.getItem('skybreak.thrust') !== 'manual'
  const touches = new Map()
  const note = (message = '') => {
    clearTimeout(noticeTimer)
    $('.sb-notice').textContent = message
    if (message) noticeTimer = setTimeout(() => note(), 4400)
  }
  function show(name, content) {
    page = name
    root.dataset.page = name
    overlay.innerHTML = content
  }
  const nav = (back = '') =>
    '<header>' +
    (back
      ? button(back, icon('back') + (back === 'leave' ? 'Leave room' : 'Back'))
      : hosted
        ? '<a href="/">' + icon('back') + 'All games</a>'
        : '<span></span>') +
    '<nav>' +
    tool('help', 'Controls', 'keys') +
    tool('audio', sound.enabled ? 'Mute sound' : 'Enable sound', sound.enabled ? 'sound' : 'off') +
    (document.fullscreenEnabled ? tool('full', 'Fullscreen', 'full') : '') +
    '</nav></header>'
  function choice(act, title, main, sub, art = '', lock = false) {
    return button(
      act,
      art +
        '<span><small>' +
        title +
        '</small><strong>' +
        main +
        '</strong><em>' +
        sub +
        '</em></span>' +
        (lock ? '' : '<b>›</b>'),
      'sb-choice',
      lock,
    )
  }
  const selectors = (lock = false) =>
    '<div class="sb-choices">' +
    choice(
      'course',
      'Circuit 0' + (course + 1),
      courses[course],
      (tracks[course].length / 1000).toFixed(2) + ' km',
      mapSVG(course),
      lock,
    ) +
    choice('model', 'Ship 0' + (model + 1), models[model], short[model]) +
    '</div>'
  const auto = () =>
    '<label class="sb-auto"><input type="checkbox" data-check="auto" ' +
    (assisted ? 'checked' : '') +
    '>Auto thrust</label>'
  function preview() {
    gfx.prepare(course, [model], true, room?.seat || 0)
  }
  function home() {
    preview()
    const best = localStorage.getItem('skybreak.best.' + course)
    show(
      'menu',
      nav() +
        '<section class="sb-panel"><div class="sb-kicker"><i></i> ANTI-GRAVITY LEAGUE</div>' +
        '<h1>SKY<span>BREAK</span></h1><div class="sb-meta"><span>3 laps</span><span>1–6 pilots</span><span>' +
        (best ? 'Best ' + clock(Number(best)) : 'Combat racing') +
        '</span></div>' +
        selectors() +
        button('friends', icon('crew') + 'Multiplayer' + icon('next'), 'sb-primary') +
        button('solo', icon('solo') + 'Race solo <small>5 AI rivals</small>', 'sb-alt') +
        '<div class="sb-foot">' +
        auto() +
        button('help', 'How to fly') +
        '</div></section>',
    )
  }
  function friends() {
    preview()
    const last = saved()
    const name = localStorage.getItem('skybreak.name') || 'Pilot'
    show(
      'friends',
      nav('home') +
        '<section class="sb-panel sb-box"><small>PRIVATE RACE</small><h2>Multiplayer</h2>' +
        '<label>Pilot name<input aria-label="Pilot name" id="sb-name" maxlength="20" autocomplete="nickname" value="' +
        escape(name) +
        '"></label>' +
        (last ? button('rejoin', 'Rejoin ' + escape(last.code), 'sb-alt') : '') +
        button('create', icon('crew') + 'Create room' + icon('next'), 'sb-primary') +
        '<div class="sb-join"><input aria-label="Invite code" id="sb-invite" maxlength="6" placeholder="Invite code" autocomplete="off" value="' +
        escape(invite || '') +
        '">' +
        button('join', 'Join room', 'sb-alt') +
        '</div><p>Share your room link or join with a six-character code.</p></section>',
    )
  }
  function lobby() {
    preview()
    const host = room.host === room.seat
    show(
      'lobby',
      nav('leave') +
        '<section class="sb-panel sb-box"><small>RACE LOBBY</small>' +
        '<div class="sb-code"><h2>' +
        room.code +
        '</h2>' +
        button('copy', 'Copy invite link') +
        '</div>' +
        selectors(!host) +
        '<ol>' +
        Array.from({ length: 6 }, (_, i) => {
          const p = room.players[i]
          return (
            '<li><i style="background:' +
            colors[i] +
            '"></i><b>' +
            escape(p?.name ?? (room.fill ? pilots[i] : 'Open seat')) +
            (room.seat === i ? ' · You' : '') +
            '</b><span>' +
            (p ? models[p.model] : room.fill ? 'AI' : '') +
            '</span><small>' +
            (room.host === i ? 'Host' : '') +
            '</small></li>'
          )
        }).join('') +
        '</ol><div class="sb-foot">' +
        auto() +
        (host
          ? '<label><input type="checkbox" data-check="fill" ' +
            (room.fill ? 'checked' : '') +
            '>Fill with AI</label>'
          : '') +
        '</div>' +
        (host
          ? button(
              'start',
              'Start race' + icon('next'),
              'sb-primary',
              !room.fill && room.players.length < 2,
            )
          : '<p>Waiting for the host to start…</p>') +
        '</section>',
    )
  }
  function help() {
    helpFrom = page
    show(
      'help',
      '<section class="sb-dialog sb-box"><small>FLIGHT SCHOOL</small><h2>How to fly</h2>' +
        '<p>Finish three laps first. Your ship follows the course. Steer into bends to avoid scraping the rail.</p>' +
        '<dl>' +
        [
          ['A D / ← →', 'Steer'],
          ['W S / ↑ ↓', 'Thrust and brake'],
          ['Q / E', 'Left or right airbrake'],
          ['Shift', 'Boost'],
          ['Space', 'Use item'],
          ['C / Esc', 'Camera and menu'],
        ]
          .map(([a, b]) => '<dt>' + a + '</dt><dd>' + b + '</dd>')
          .join('') +
        '</dl>' +
        '<p><b>Blue strips</b> boost speed. Draft close behind a ship to recharge. <b>Pink crystals</b> hold one item. Pulse hits the nearest unshielded pilot within 145 m ahead. Barrier blocks hits. Overdrive boosts for 2.4 seconds.</p>' +
        '<p>On touchscreens, hold the arrows to steer. Auto thrust keeps you moving unless you brake.</p>' +
        button('close', 'Got it', 'sb-primary') +
        '</section>',
    )
  }
  const control = (name, label) => '<button data-control="' + keys[name] + '">' + label + '</button>'
  function hud() {
    show(
      'race',
      '<div class="sb-hud"><div class="sb-top"><div><small>Position</small><strong id="sb-place"></strong> / ' +
        players.length +
        '</div><div><small>Lap</small><strong id="sb-lap"></strong> / ' +
        laps +
        '</div><div class="sb-time"><small>' +
        courses[course] +
        '</small><strong id="sb-time"></strong></div>' +
        tool('camera', 'Camera', 'camera') +
        tool('pause', 'Race menu', 'pause') +
        '</div><div class="sb-ranks"></div><div class="sb-map">' +
        mapSVG(course, race, seat) +
        '</div>' +
        '<div class="sb-speed"><strong id="sb-speed"></strong> km/h<small>Boost <span id="sb-energy"></span></small><div><i></i></div></div>' +
        '<div class="sb-status"></div><div class="sb-count"></div><div class="sb-touch"><div>' +
        control('left', '←') +
        control('right', '→') +
        '</div><div>' +
        control('brake', 'Brake') +
        (!assisted ? control('thrust', 'Go') : '') +
        control('boost', 'Boost') +
        control('use', 'Item') +
        '</div></div></div>',
    )
    rankKey = null
  }
  function start() {
    held = action = 0
    paused = false
    touches.clear()
    if (room) {
      seat = room.seat
      players = room.players
      inputs = [...room.state.controls]
    } else {
      seat = 0
      players = pilots.map((name, i) => ({ name: i ? name : 'You', bot: !!i, model: i ? i % 3 : model }))
      inputs = players.map(() => AI)
    }
    race = createRace(
      module,
      course,
      players.map((p) => p.model),
    )
    gfx.prepare(
      course,
      players.map((p) => p.model),
    )
    hud()
    epoch = performance.now() + 3000
  }
  function pause() {
    if (page !== 'race') return
    paused = true
    pausedAt = performance.now()
    held = action = 0
    touches.clear()
    show(
      'pause',
      '<section class="sb-dialog sb-box"><small>' +
        courses[course] +
        '</small><h2>' +
        (room ? 'Autopilot' : 'Paused') +
        '</h2>' +
        (room ? '<p>The race continues. AI flies your ship until you resume.</p>' : '') +
        auto() +
        button('resume', 'Resume', 'sb-primary') +
        button('help', 'How to fly', 'sb-alt') +
        button('audio', sound.enabled ? 'Mute sound' : 'Enable sound', 'sb-alt') +
        button('leave', room ? 'Leave race' : 'End race', 'sb-quit') +
        '</section>',
    )
    net?.wake()
  }
  function pilotLabel(i) {
    const pilot = players[i]
    if (!room) return pilot.name
    if (i === seat) return 'You · ' + pilot.name
    return pilot.bot ? 'AI · ' + pilot.name : pilot.name
  }
  function results() {
    paused = false
    const place = race.order().indexOf(seat) + 1,
      time = race.finish[seat] / hz
    const key = 'skybreak.best.' + course
    const record = !room && time && time < Number(localStorage.getItem(key) || Infinity)
    if (record) localStorage.setItem(key, String(time))
    show(
      'results',
      '<section class="sb-dialog sb-box"><small>' +
        courses[course] +
        ' · ' +
        (record ? 'New personal best' : 'Race results') +
        '</small><h2>' +
        (time ? (place === 1 ? 'Victory' : 'Place ' + place) : 'Time up') +
        '</h2>' +
        '<ol>' +
        race
          .order()
          .map(
            (i, j) =>
              '<li><strong>' +
              (j + 1) +
              '</strong><i style="background:' +
              colors[i] +
              '"></i><b>' +
              escape(pilotLabel(i)) +
              '</b><span>' +
              (race.finish[i] ? clock(race.finish[i] / hz) : room ? 'DNF' : 'Racing') +
              '</span></li>',
          )
          .join('') +
        '</ol>' +
        (room
          ? room.host === seat
            ? button('again', 'Back to lobby', 'sb-primary')
            : '<p>Waiting for the host…</p>'
          : button('solo', 'Race again', 'sb-primary')) +
        button('leave', room ? 'Leave room' : 'Main menu', 'sb-quit') +
        '</section>',
    )
  }
  function controls(consume = true) {
    if (paused) return AI
    let mask = held | action
    touches.forEach((k) => (mask |= k))
    if (consume) action = 0
    if (assisted) mask |= keys.thrust
    return mask
  }
  function receive(next, old, lag) {
    room = next
    course = next.course
    model = next.players[next.seat].model
    if (!room.start) {
      if (!old || old.revision !== room.revision || old.start) {
        race = null
        paused = false
        lobby()
      }
      return
    }
    if (!race || old?.round !== room.round) start()
    players = room.players
    inputs = [...room.state.controls]
    epoch = performance.now() - (room.now - room.start) - lag
    race.restore(room.state)
    if (room.end && (page !== 'results' || room.revision !== old?.revision)) results()
  }
  function leave() {
    if (net) {
      net.close()
      net = null
      forget()
    }
    room = race = null
    paused = false
    if (invite) {
      history.replaceState(null, '', location.pathname)
      invite = null
    }
    home()
  }
  function connectionError(message) {
    if (/expired|no longer available/.test(message)) {
      leave()
      friends()
    }
    note(message)
  }
  async function online(act, extra = {}) {
    if (busy) return
    busy = true
    try {
      if (!room) {
        const name = $('#sb-name').value.trim()
        if (!name) throw Error('Enter a pilot name.')
        localStorage.setItem('skybreak.name', name)
        const code = $('#sb-invite').value.trim().toUpperCase()
        net = connect(receive, connectionError, controls, hosted, act === 'rejoin')
        await net.request(
          act === 'rejoin'
            ? { op: 'sync', code: saved().code }
            : act === 'create'
              ? { op: act, name, model, course, fill: true }
              : { op: act, code, name, model },
        )
      } else await net.request({ op: act, code: room.code, round: room.round, ...extra })
    } catch (e) {
      if (!room) {
        net?.close()
        net = null
      }
      if (act === 'rejoin' && /expired|no longer/.test(e.message)) {
        forget()
        friends()
      }
      if (room && !room.start) lobby()
      note(e.message)
    } finally {
      busy = false
    }
  }
  async function click(act) {
    sound.unlock()
    if (busy) return
    if (act === 'home') home()
    else if (act === 'friends') {
      if (location.protocol === 'file:')
        note('Open the hosted game or run pnpm skybreak to play online.')
      else friends()
    } else if (act === 'help') help()
    else if (act === 'close') {
      if (helpFrom === 'pause') {
        const at = pausedAt
        page = 'race'
        pause()
        pausedAt = at
      } else if (helpFrom === 'friends') friends()
      else if (helpFrom === 'lobby') lobby()
      else home()
    } else if (act === 'audio') {
      sound.toggle()
      const b = $('[data-act="audio"]')
      const message = sound.enabled ? 'Mute sound' : 'Enable sound'
      b.title = message
      b.setAttribute('aria-label', message)
      b.innerHTML = page === 'pause' ? message : icon(sound.enabled ? 'sound' : 'off')
    } else if (act === 'full') {
      try {
        if (document.fullscreenElement) await document.exitFullscreen()
        else await root.requestFullscreen()
      } catch {
        note('Fullscreen is unavailable.')
      }
    } else if (act === 'course') {
      const next = (course + 1) % courses.length
      if (room) void online('setup', { course: next, fill: room.fill })
      else {
        course = next
        home()
      }
    } else if (act === 'model') {
      const next = (model + 1) % models.length
      if (room) void online('ship', { model: next })
      else {
        model = next
        home()
      }
    } else if (act === 'solo') start()
    else if (act === 'leave') leave()
    else if (act === 'pause') pause()
    else if (act === 'resume') {
      if (!room) epoch += performance.now() - pausedAt
      paused = false
      hud()
      net?.wake()
    } else if (act === 'camera') angle = (angle + 1) % 3
    else if (act === 'copy') {
      try {
        await navigator.clipboard.writeText(location.origin + location.pathname + '?room=' + room.code)
        note('Invite link copied')
      } catch {
        note('Share code ' + room.code)
      }
    } else await online(act)
  }
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]')
    if (btn) void click(btn.dataset.act)
  })
  root.addEventListener('change', (e) => {
    if (e.target.dataset.check === 'auto') {
      assisted = e.target.checked
      localStorage.setItem('skybreak.thrust', assisted ? 'auto' : 'manual')
    }
    if (e.target.dataset.check === 'fill') void online('setup', { course, fill: e.target.checked })
  })
  const bindings = {
    KeyW: 1,
    ArrowUp: 1,
    KeyS: 2,
    ArrowDown: 2,
    KeyA: 4,
    ArrowLeft: 4,
    KeyD: 8,
    ArrowRight: 8,
    KeyQ: 16,
    KeyE: 32,
    ShiftLeft: 64,
    ShiftRight: 64,
    Space: 128,
  }
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && !e.repeat) {
      if (page === 'help') void click('close')
      else if (page === 'pause') void click('resume')
      else if (page === 'race') pause()
    }
    if (page !== 'race' || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.code === 'KeyC' && !e.repeat) void click('camera')
    const k = bindings[e.code]
    if (!k) return
    e.preventDefault()
    if (e.repeat) return
    if (k === 128) action = 128
    else held |= k
    net?.wake()
  })
  window.addEventListener('keyup', (e) => {
    const k = bindings[e.code]
    if (k) {
      held &= ~k
      net?.wake()
    }
  })
  window.addEventListener('blur', () => {
    held = action = 0
    touches.clear()
    if (!room && page === 'race') pause()
  })
  root.addEventListener('pointerdown', (e) => {
    const k = Number(e.target.dataset.control)
    if (!k) return
    e.preventDefault()
    e.target.setPointerCapture(e.pointerId)
    if (k === 128) action = k
    else touches.set(e.pointerId, k)
    net?.wake()
  })
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    root.addEventListener(event, (e) => {
      if (touches.delete(e.pointerId)) net?.wake()
    })
  function instruments(elapsed) {
    const s = race.ships[seat],
      track = race.track,
      order = race.order()
    const count = Math.min(3, Math.ceil(-elapsed / 1000))
    const finished = !!race.finish[seat]
    sound.update(finished ? null : s, count)
    $('#sb-place').textContent = order.indexOf(seat) + 1
    $('#sb-lap').textContent = Math.max(1, Math.min(laps, Math.floor(s[0] / track.length) + 1))
    $('#sb-time').textContent = clock((race.finish[seat] || race.tick) / hz)
    $('#sb-speed').textContent = finished ? 0 : Math.round(s[2] * 3.6)
    $('#sb-energy').textContent = Math.floor(s[4]) + '%'
    $('.sb-speed i').style.transform = 'scaleX(' + s[4] / 100 + ')'
    $('.sb-count').textContent =
      count > 0 ? count : elapsed < 700 ? 'GO' : race.finish[seat] ? 'FINISH' : ''
    const item = items[s[8]]
    const target = race.target(seat)
    const status =
      s[7] > 0
        ? 'Disrupted'
        : s[6] > 0
          ? 'Barrier'
          : s[5] > 0
            ? 'Overdrive'
            : race.drafting(seat)
              ? 'Drafting'
              : ''
    $('.sb-status').textContent = [
      status,
      s[8]
        ? item +
          (s[8] === 1 ? (target < 0 ? ' · No lock' : ' → ' + pilotLabel(target)) : ' · Use item')
        : null,
    ]
      .filter(Boolean)
      .join('   /   ')
    if (finished) {
      const first = Math.min(...race.finish.filter(Boolean))
      const remaining = Math.max(0, Math.ceil(Math.min(180, first / hz + 25) - race.tick / hz))
      $('.sb-status').textContent = 'Waiting for other pilots · ' + remaining + 's'
    }
    root.classList.toggle('sb-hit', !finished && s[10] > 0.25)
    const nextRankKey = order.join() + '/' + room?.revision
    if (rankKey !== nextRankKey) {
      rankKey = nextRankKey
      $('.sb-ranks').innerHTML = order
        .map(
          (i, j) =>
            '<div class="' +
            (i === seat ? 'sb-mine' : '') +
            '">' +
            (j + 1) +
            '<i style="background:' +
            colors[i] +
            '"></i>' +
            escape(pilotLabel(i)) +
            '</div>',
        )
        .join('')
    }
    for (const [i, state] of race.ships.entries()) {
      const p = track.points[Math.floor(track.wrap(state[0]) / track.step) % track.points.length]
      $('#sb-dot-' + i).setAttribute('cx', p.x)
      $('#sb-dot-' + i).setAttribute('cy', p.z)
    }
  }
  function frame(now) {
    const dt = Math.max(0.001, Math.min(0.12, (now - previous) / 1000))
    previous = now
    if (race && (page === 'race' || (room && paused))) {
      const elapsed = now - epoch
      const until = Math.min(
        race.tick + 12,
        Math.floor((elapsed * hz) / 1000),
        room ? room.state.tick + 24 : Infinity,
      )
      while (race.tick < until) {
        inputs[seat] = controls(!room)
        race.step(inputs)
        for (let i = 0; i < inputs.length; i++) inputs[i] &= ~keys.use
      }
      if (!room && race.finish[seat]) results()
      else if (page === 'race') instruments(elapsed)
    }
    if (page !== 'race') {
      sound.update(null)
      root.classList.remove('sb-hit')
    }
    if (!race || page === 'race' || page === 'results') gfx.draw(race, seat, now / 1000, dt, angle)
    requestAnimationFrame(frame)
  }
  if (invite) friends()
  else home()
  requestAnimationFrame(frame)
}

import { choices } from './options.mjs'
import { icon } from './icons.mjs'
import { colors } from '@deshi/game/afterglow/constants.mjs'
import { savedRace, raceConnection, forgetRace } from './multiplayer.mjs'

const escape = (word) =>
  String(word)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const color = (i) => '#' + colors[i].toString(16).padStart(6, '0')
export function multiplayerMenu(button) {
  const name = localStorage.getItem('afterglow.name') || 'Player'
  const saved = savedRace()
  return (
    '<div class="race-room"><h1>Multiplayer</h1>' +
    '<p>Create a private race or enter a friend’s invite code.</p>' +
    '<label>Driver name<input id="driver" maxlength="20" autocomplete="nickname" value="' +
    escape(name) +
    '"></label>' +
    (saved ? button('rejoin', 'Rejoin ' + escape(saved.code), 'neutral') : '') +
    button('create', 'Create lobby' + icon('users'), 'ignite') +
    '<div class="race-join"><input id="invite" placeholder="Invite code" aria-label="Invite code" autocapitalize="characters" maxlength="6" autocomplete="off">' +
    button('join', 'Join lobby', 'neutral') +
    '</div><div class="race-error" role="alert"></div></div>'
  )
}
export function lobbyGrid(room, button) {
  const host = room.seat === room.host
  const humans = room.players.filter((p) => !p.bot).length
  const ready = room.fill || humans >= 2
  return (
    '<div class="race-room"><h1>Race lobby</h1><div class="invite-strip"><span>Invite code</span>' +
    button('copy', room.code + icon('copy', 18), 'race-code', 'Copy invite code') +
    '</div>' +
    choices(room.course, room.vehicle, host) +
    '<ol class="drivers">' +
    Array.from({ length: 6 }, (_, i) => {
      const entry = room.players[i]
      const tag = !entry ? 'Open' : entry.bot ? 'AI' : room.host === i ? 'Host' : 'Driver'
      return (
        '<li><i style="background:' +
        color(i) +
        '"></i><b>' +
        (!entry ? 'Waiting for a driver' : escape(entry.name)) +
        (room.seat === i ? ' (you)' : '') +
        '</b><span>' +
        tag +
        '</span></li>'
      )
    }).join('') +
    '</ol>' +
    (host
      ? '<label class="fill-grid"><input type="checkbox" id="fill" ' +
        (room.fill ? 'checked' : '') +
        '> Fill open seats with AI</label>' +
        (ready
          ? button('launch', 'Start race' + icon('arrow'), 'ignite')
          : '<p>Invite another driver or turn on AI to start.</p>')
      : '<p>Waiting for ' + escape(room.players[room.host].name) + ' to start the race.</p>') +
    '<div class="race-error" role="alert"></div><p class="grid-hint">' +
    humans +
    ' of 6 human drivers' +
    button('link','Copy invite link','copy-link') +
    '</p></div>'
  )
}
export function ranking(room, standings, cars) {
  return standings
    .map((car, pos) => {
      const index = cars.indexOf(car),
        driver = room.players[index]
      if (driver.bot) return ''
      return (
        '<li class="' +
        (index === room.seat ? 'mine' : '') +
        '"><b>P' +
        (pos + 1) +
        '</b><i style="background:' +
        color(index) +
        '"></i><span>' +
        escape(driver.name) +
        (index === room.seat ? ' (you)' : '') +
        '</span></li>'
      )
    })
    .join('')
}

export function lobby({ root, button, update, reset, settings }) {
  const find = (sel) => root.querySelector(sel)
  let connection,
    grid,
    link,
    busy = false
  function problem(message) {
    const display = find('.race-error, .net-warning')
    if (display) display.textContent = message
  }
  function receive(room, old) {
    grid = room
    problem('')
    if (!room.start) {
      link = null
      if (
        !old ||
        old.start ||
        room.course !== old.course ||
        room.vehicle !== old.vehicle ||
        room.fill !== old.fill ||
        room.host !== old.host ||
        room.seat !== old.seat ||
        JSON.stringify(room.players) !== JSON.stringify(old.players)
      ) {
        update(room, lobbyGrid(room, button))
      }
    } else if (!link || old?.round !== room.round) {
      link = update(room, null, connection.wake)
    } else {
      link.receive(room)
      if (find('[data-race=again]')) rematch()
    }
  }
  function rematch() {
    const b = find('[data-race=again]')
    b.hidden = grid.host !== grid.seat
    const waiting = grid.players.some((p) => !p.bot && !p.done)
    b.disabled = waiting
    find('.grid-hint').textContent = waiting
      ? 'Waiting for other drivers to finish…'
      : b.hidden
        ? 'Waiting for the host to return to the lobby.'
        : ''
  }
  async function request(op) {
    if (busy) return
    busy = true
    const pending = root.querySelectorAll(
      '.race-room button:not([data-race=copy]),.race-room #fill,.race-room select:enabled',
    )
    pending.forEach((el) => (el.disabled = true))
    problem('')
    let fields = {}
    try {
      if (op === 'create' || op === 'join' || op === 'rejoin') {
        const name = find('#driver').value.trim()
        if (!name) throw Error('Enter a driver name.')
        localStorage.setItem('afterglow.name', name)
        const rejoin = op === 'rejoin'
        fields = {
          name,
          rejoin,
          code: rejoin ? savedRace().code : find('#invite').value.trim().toUpperCase(),
        }
        if (op === 'create') Object.assign(fields, settings())
        if (rejoin) op = 'join'
        connection?.stop()
        connection = raceConnection(receive, problem, () => link?.packet())
      } else if (op === 'setup')
        fields = { course: find('#course').value, vehicle: find('#vehicle').value }
      else if (op === 'fill') fields = { fill: find('#fill').checked }
      await connection.request(op, fields)
    } catch (e) {
      if (!grid) {
        connection?.stop()
        if (fields.rejoin && /not found|no longer|already started/.test(e.message)) {
          forgetRace()
          find('[data-race=rejoin]')?.remove()
        }
      }
      if (grid && find('#course')) {
        find('#course').value = grid.course
        find('#vehicle').value = grid.vehicle
      }
      if (find('#fill') && grid) find('#fill').checked = grid.fill
      problem(e.message)
    } finally {
      busy = false
      pending.forEach((el) => (el.disabled = false))
    }
  }
  async function copy(link = false) {
    const code = grid.code
    try {
      const url = new URL('/games/afterglow', location.origin)
      url.searchParams.set('room',code)
      await navigator.clipboard.writeText(link ? url.href : code)
      const label = find('.grid-hint')
      if (label) label.firstChild.textContent = link ? 'Invite link copied' : 'Invite code copied'
    } catch {
      problem('Share this code with friends — ' + code)
    }
  }
  function leave() {
    connection?.stop()
    connection = grid = link = null
    forgetRace()
    reset()
  }
  return {
    request,
    copy,
    leave,
    rematch,
    get busy() {
      return busy
    },
    get room() {
      return grid
    },
    get link() {
      return link
    },
    elapsed: () => connection.now() - grid.start,
  }
}

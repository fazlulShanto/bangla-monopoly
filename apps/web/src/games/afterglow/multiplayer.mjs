import Pusher from 'pusher-js'

const session = 'afterglow.grid'
export const savedRace = () => JSON.parse(sessionStorage.getItem(session) || 'null')
export function forgetRace() {
  sessionStorage.removeItem(session)
}

export function raceConnection(onRoom, onProblem, getPacket) {
  let token, current, socket, timer
  let offset = 0, best = Infinity, stopped = false, urgent = false, busy = false
  let queue = Promise.resolve()
  const now = () => performance.now() + offset
  async function subscribe(code) {
    const config = await fetch('/api/realtime').then(r => r.json())
    if (stopped) return
    const url = new URL(config.url || location.origin)
    const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80))
    socket = new Pusher(config.key, {
      cluster: 'mt1', wsHost: url.hostname, wsPort: port, wssPort: port,
      forceTLS: url.protocol === 'https:', enabledTransports: ['ws','wss'], disableStats: true,
      channelAuthorization: {
        endpoint: '/api/pusher/auth', transport: 'ajax',
        headers: { Authorization: 'Bearer ' + token },
      },
    })
    const channel = socket.subscribe('private-afterglow-' + code)
    channel.bind('room:updated', ({revision}) => {
      if (revision > current.revision) wake()
    })
    channel.bind('pusher:subscription_succeeded', wake)
  }
  function wake() {
    if (stopped) return
    urgent = true
    if (!busy) schedule()
  }
  function schedule() {
    clearTimeout(timer)
    if (!current || stopped) return
    const active = current.start && !current.players[current.seat].done
    const live = socket?.channel('private-afterglow-' + current.code)?.subscribed
    const delay = urgent ? 8 : active ? (live ? 350 : 72) : 700
    timer = setTimeout(() => request('poll').catch(e => onProblem(e.message)), delay)
  }
  async function send(command) {
    const response = await fetch('/api/afterglow', {
      method: 'POST',
      headers: {'Content-Type':'application/json', Authorization:'Bearer ' + token},
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(6500),
      keepalive: command.op === 'leave',
    })
    const result = await response.json()
    if (!response.ok || result.error) throw Error(result.error || result.message || 'Race service unavailable.')
    return result.room
  }
  async function perform(op, fields) {
    if (stopped) return
    clearTimeout(timer)
    busy = true
    urgent = false
    let command
    if (op === 'create' || op === 'join') {
      token = fields.rejoin ? savedRace().token : crypto.randomUUID().replaceAll('-', '')
      command = op === 'create' ? {op, name:fields.name, course:fields.course, vehicle:fields.vehicle} : {op, ...fields}
    } else {
      const packet = getPacket()
      if (op === 'poll') op = packet ? 'drive' : 'sync'
      command = {op, code:current.code, round:current.round, cursor:current.cursor, ...fields}
      if (op === 'drive') command.inputs = packet.inputs
    }
    const start = performance.now()
    const room = await send(command)
    const end = performance.now()
    if (stopped) return
    if (end-start < best) {
      best = end-start
      offset = room.now - (start+end)/2
    }
    const previous = current
    current = room
    if (!previous) {
      sessionStorage.setItem(session, JSON.stringify({code:room.code,token}))
      // HTTP polling continues if the live transport is temporarily unavailable.
      void subscribe(room.code).catch(() => {})
    }
    onRoom(room, previous)
  }
  function request(op, fields = {}) {
    clearTimeout(timer)
    const result = queue.then(() => perform(op,fields))
    queue = result.catch(() => {}).finally(() => { busy = false; schedule() })
    return result
  }
  function stop() {
    stopped = true
    clearTimeout(timer)
    socket?.disconnect()
    if (current) queue.then(() => send({op:'leave',code:current.code})).catch(() => {})
  }
  return {request, now, stop, wake}
}

import Pusher from 'pusher-js'

const session = 'skybreak.room'
export const saved = () => JSON.parse(sessionStorage.getItem(session) || 'null')
export const forget = () => sessionStorage.removeItem(session)
export function connect(receive, problem, controls, hosted, rejoin) {
  const token = rejoin
    ? saved().token
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('')
  let room,
    timer,
    socket,
    busy = false,
    stopped = false,
    seq = 0,
    urgent = false
  let pending
  async function subscribe(code) {
    const config = await fetch('/api/realtime').then((r) => r.json())
    if (stopped) return
    const url = new URL(config.url || location.origin)
    const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80))
    socket = new Pusher(config.key, {
      cluster: 'mt1',
      wsHost: url.hostname,
      wsPort: port,
      wssPort: port,
      forceTLS: url.protocol === 'https:',
      enabledTransports: ['ws', 'wss'],
      disableStats: true,
      channelAuthorization: {
        endpoint: '/api/pusher/auth',
        transport: 'ajax',
        headers: { Authorization: 'Bearer ' + token },
      },
    })
    socket.subscribe('private-skybreak-' + code).bind('room:updated', ({ revision }) => {
      if (revision > room.revision) wake()
    })
  }
  function schedule() {
    clearTimeout(timer)
    if (!room || stopped || busy) return
    timer = setTimeout(poll, urgent ? 5 : room.start && !room.end ? 63 : 650)
  }
  function wake() {
    urgent = true
    schedule()
  }
  async function send(cmd) {
    const response = await fetch('/api/skybreak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(cmd),
      signal: AbortSignal.timeout(4500),
      keepalive: cmd.op === 'leave',
    })
    const result = await response.json()
    if (!response.ok || result.error)
      throw Error(result.error || result.message || 'Race server unavailable.')
    return result.room
  }
  let queue = Promise.resolve()
  function request(command) {
    clearTimeout(timer)
    const run = queue.then(async () => {
      if (stopped) return
      busy = true
      urgent = false
      const start = performance.now()
      const next = await send(command)
      if (stopped) return
      const old = room
      room = next
      if (!old) {
        sessionStorage.setItem(session, JSON.stringify({ token, code: room.code }))
        if (hosted) void subscribe(room.code).catch(() => {})
      }
      if (!old || room.round !== old.round || !room.start) {
        seq = room.ack
        pending = null
      }
      if (pending && room.ack >= pending.seq) pending = null
      receive(room, old, Math.min(250, (performance.now() - start) / 2))
    })
    queue = run
      .catch(() => {})
      .finally(() => {
        busy = false
        schedule()
      })
    return run
  }
  function poll() {
    const { code, start, end, round } = room
    const cmd =
      start && !end
        ? (pending ??= { op: 'fly', code, round, seq: ++seq, keys: controls() })
        : { op: 'sync', code }
    request(cmd).catch((e) => {
      if (!stopped) problem(e.message)
    })
  }
  function close() {
    stopped = true
    clearTimeout(timer)
    socket?.disconnect()
    if (room) void send({ op: 'leave', code: room.code }).catch(() => {})
  }
  return { request, wake, close }
}

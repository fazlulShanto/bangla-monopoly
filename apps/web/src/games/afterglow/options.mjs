import { courses, vehicles } from '@deshi/game/afterglow/circuit.mjs'
import { targetAhead, BURN, RANGE } from '@deshi/game/afterglow/powers.mjs'

export function choices(course, vehicle, editable = true) {
  const field = (label, key, options, value) =>
    '<label>' +
    label +
    '<select id="' +
    key +
    '" ' +
    (editable ? '' : 'disabled') +
    '>' +
    Object.entries(options)
      .map(
        ([id, name]) =>
          '<option value="' + id + '" ' + (id === value ? 'selected' : '') + '>' + name + '</option>',
      )
      .join('') +
    '</select></label>'
  return (
    '<div class="race-selectors">' +
    field('Circuit', 'course', courses, course) +
    field('Vehicle', 'vehicle', vehicles, vehicle) +
    '</div>' +
    (course === 'jungle'
      ? '<div class="race-stunts">3 jumps per lap · Roll on the right to earn nitro</div>'
      : '')
  )
}

const bottle = '<path d="M9 2h6m-5 0v4l-3 3v11l2 2h6l2-2V9l-3-3V2M7 10h10M7 18h10m-5-6-1 2h2l-1 2"/>'
const pulse =
  '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/>'
function charge(key, action, title, icon) {
  return (
    '<button type="button" data-race="' +
    action +
    '" aria-label="' +
    title +
    '" title="' +
    title +
    '">' +
    '<svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" fill="none">' +
    icon +
    '</svg>' +
    '<span><b>' +
    (action === 'nitro' ? 'Nitro' : 'KO') +
    '</b><span class="cells"><i></i><i></i></span></span><kbd>' +
    key +
    '</kbd></button>'
  )
}
export const inventory =
  '<div class="inventory">' +
  charge('E', 'nitro', 'Use nitro (E)', bottle) +
  charge('F', 'pulse', 'Knock out the nearest driver within ' + RANGE + ' m (F)', pulse) +
  '</div><div class="race-power-note" role="status"></div>'

export function powerHud(find, player, cars) {
  const p = player.power
  const target = p.pulse && targetAhead(cars, player)
  const nitro = find('[data-race=nitro]'),
    pulse = find('[data-race=pulse]')
  nitro.dataset.stock = p.nitro
  pulse.dataset.stock = p.pulse
  nitro.classList.toggle('active', !!p.burn)
  nitro.style.setProperty('--remaining', p.burn / BURN)
  pulse.classList.toggle('active', !!target)
  pulse.querySelector('b').textContent = target
    ? 'KO ' + Math.ceil(target.state[0] - player.state[0]) + 'm'
    : 'KO'
  const note = find('.race-power-note')
  note.textContent = p.stun
    ? 'Knocked out · ' + (p.stun / 120).toFixed(1) + ' s'
    : p.shield
      ? 'Shield · ' + (p.shield / 120).toFixed(1) + ' s'
      : p.notice
        ? p.message
        : ''
}

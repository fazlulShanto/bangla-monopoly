const paths = {
  play: '<path fill="currentColor" d="M6 4.7Q6 3 7.8 4L20 11Q21.5 12 20 13L7.8 20Q6 21 6 19.3Z"/>',
  volume: '<path d="M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8M19 5q7 7 0 14"/>',
  mute: '<path d="M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6"/>',
  users: '<circle cx="9" cy="8" r="3.4"/><path d="M2 20v-1q0-5 7-5t7 5v1M16 5q5 3 0 6m2 4q4 0 4 5"/>',
  arrow: '<path d="M3 12h17m-7-7 7 7-7 7"/>',
  back: '<path d="M21 12H4m7-7-7 7 7 7"/>',
  copy: '<rect x="8" y="8" height="13" width="13" rx="2"/><path d="M4 16q-1 0-1-2V5q0-2 2-2h9q2 0 2 2"/>',
}
export function icon(name, size = 20) {
  return (
    '<svg width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    paths[name] +
    '</svg>'
  )
}

import * as T from 'three'
import { BURN } from '@deshi/game/afterglow/powers.mjs'
import { mesh, paint, line, surface, label, batch, vec } from './mesh.mjs'

const pi = Math.PI
// A continuous tapered sleeve follows each bent limb. Intermediate
// stations round the joint while retaining a clear crease on the inside.
function limb(group, material, stations) {
  const pts = stations.map(([x, y, z]) => vec(x, y, z))
  const axes = pts.map((p, i) => {
    const along = pts[Math.min(i + 1, pts.length - 1)]
      .clone()
      .sub(pts[Math.max(0, i - 1)])
      .normalize()
    const normal = along
      .clone()
      .cross(vec(1, 0, 0))
      .normalize()
    return [normal, normal.clone().cross(along)]
  })
  surface(group, material, 12, pts.length - 1, (u, v, i, j) => {
    const [a, b] = axes[j],
      r = stations[j][3]
    return pts[j]
      .clone()
      .addScaledVector(a, r * Math.sin(2 * pi * u))
      .addScaledVector(b, r * Math.cos(2 * pi * u))
      .toArray()
  })
}

// Each section gives the height, centre on the bike, half width and depth.
// A partial sweep lays a panel directly onto the suit or helmet.
function wrap(group, m, rows, from = -pi, to = pi, lift = 0) {
  surface(group, m, 24, rows.length - 1, (u, v, i, j) => {
    const [y, z, w, d] = rows[j],
      a = from + u * (to - from)
    return [(w + lift) * Math.sin(a), y, z + (d + lift) * Math.cos(a)]
  })
}

function helmet(mats, detailed) {
  const { carbon, ceramic, body, edge, titanium, alloy, rubber } = mats
  const head = new T.Group()
  // The chin bar projects forward. The back ends higher to clear the collar.
  const shell = [
    [-0.145, -0.053, 0.074, 0.103],
    [-0.124, -0.039, 0.108, 0.142],
    [-0.089, -0.014, 0.136, 0.172],
    [-0.048, -0.004, 0.147, 0.183],
    [0.014, 0.003, 0.153, 0.191],
    [0.061, 0.009, 0.151, 0.184],
    [0.102, 0.014, 0.139, 0.162],
    [0.137, 0.014, 0.112, 0.129],
    [0.158, 0.014, 0.071, 0.092],
    [0.169, 0.014, 0.026, 0.035],
    [0.17, 0.014, 0.001, 0.001],
  ]
  wrap(head, carbon, shell)
  wrap(head, ceramic, shell.slice(1, 4), 1.01, 2 * pi - 1.01, 0.004)
  wrap(head, ceramic, shell.slice(5), -pi, pi, 0.004)
  wrap(head, body, shell.slice(5), -0.65, 0.65, 0.007)
  wrap(head, carbon, shell.slice(5), -0.27, 0.27, 0.009)
  const lens = label(96, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h)
    for (const [t, c] of [
      [0, '#050c22'],
      [0.26, '#127da6'],
      [0.44, '#9defff'],
      [0.51, '#23508f'],
      [0.62, '#141537'],
      [1, '#081020'],
    ])
      g.addColorStop(t, c)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  })
  const glass = paint(0xffffff, 0.095, 0.5, { map: lens, emissive: 0x0b4179, emissiveMap: lens })
  wrap(head, glass, shell.slice(3, 6), 1.49, 2 * pi - 1.49, 0.009)
  for (const side of [-1, 1]) {
    const band = (m, a, b, h) => wrap(head, m, shell.slice(5), side * a, side * b, h)
    band(carbon, 0.81, 1.08, 0.008)
    band(body, 1.55, 1.69, 0.007)
    const rim = (m, pts, r) =>
      line(
        head,
        m,
        pts.map(([x, y, z]) => [x * side, y, z]),
        r,
        12,
      )
    rim(
      carbon,
      [
        [0.151, 0.045, -0.014],
        [0.144, 0.05, -0.072],
        [0.107, 0.062, -0.13],
        [0.044, 0.066, -0.177],
        [0, 0.067, -0.18],
      ],
      0.009,
    )
    rim(
      edge,
      [
        [0.141, 0.034, -0.069],
        [0.103, 0.049, -0.134],
        [0.04, 0.052, -0.18],
        [0, 0.053, -0.182],
      ],
      0.003,
    )
    rim(
      titanium,
      [
        [0.142, -0.057, -0.043],
        [0.122, -0.073, -0.13],
        [0.059, -0.078, -0.172],
        [0, -0.079, -0.184],
      ],
      0.009,
    )
    // Recessed visor ratchets, rear stabilizer and cooling ports.
    const disc = (m, x, r, thick) =>
      mesh(head, new T.CylinderGeometry(r, r, thick, 20), m, x * side, 0.003, 0.02).rotateZ(pi / 2)
    disc(rubber, 0.149, 0.048, 0.014)
    disc(titanium, 0.158, 0.039, 0.01)
    disc(edge, 0.164, 0.026, 0.004)
    disc(carbon, 0.167, 0.021, 0.005)
    if (detailed) disc(alloy, 0.17, 0.008, 0.003)
    rim(
      body,
      [
        [0.141, 0.019, 0.059],
        [0.12, 0.04, 0.126],
        [0.092, 0.045, 0.163],
        [0, 0.052, 0.208],
      ],
      0.014,
    )
    rim(
      edge,
      [
        [0.119, 0.024, 0.128],
        [0.071, 0.013, 0.184],
        [0.014, 0.019, 0.197],
      ],
      0.004,
    )
    if (detailed)
      for (let i = 0; i < 3; i++) {
        const y = -0.025 - 0.011 * i
        rim(
          titanium,
          [
            [0.121, y, 0.119],
            [0.085, y - 0.006, 0.159],
            [0.048, y - 0.004, 0.178],
          ],
          0.0035,
        )
      }
  }
  return batch(head)
}

export function rider(frame, base, number, mats, detailed) {
  const { leather, carbon, ceramic, body, edge, titanium, alloy, rubber } = mats
  const chest = new T.Group()
  const guards = paint(0x323b4b, 0.39, 0.3)
  const helmetMount = new T.Group()
  const head = helmet(mats, detailed)
  const segments = detailed ? 20 : 12
  const unit = new T.SphereGeometry(1, segments, segments / 2)
  const pad = (g, m, x, y, z, w, h, d, tilt = 0) => {
    const piece = mesh(g, unit, m, x, y, z)
    piece.scale.set(w, h, d)
    piece.rotation.x = tilt
    return piece
  }
  const suit = [
    [0.687, 0.208, 0.134, 0.114],
    [0.74, 0.195, 0.175, 0.177],
    [0.817, 0.149, 0.171, 0.196],
    [0.884, 0.071, 0.155, 0.219],
    [0.933, -0.021, 0.168, 0.244],
    [1.005, -0.093, 0.197, 0.248],
    [1.079, -0.166, 0.224, 0.211],
    [1.134, -0.196, 0.214, 0.169],
    [1.17, -0.214, 0.162, 0.132],
    [1.184, -0.213, 0.093, 0.074],
  ]
  wrap(chest, leather, suit)
  wrap(chest, carbon, suit.slice(3), -1.08, 1.08, 0.006)
  wrap(chest, body, suit.slice(2, 4), -pi, pi, 0.007)
  wrap(chest, rubber, suit.slice(1, 3), -pi, pi, 0.006)
  // Flexible neck inside a raised racing collar.
  limb(chest, rubber, [
    [0, 1.086, -0.221, 0.097],
    [0, 1.177, -0.284, 0.091],
    [0, 1.22, -0.346, 0.088],
  ])
  limb(chest, titanium, [
    [0, 1.125, -0.25, 0.116],
    [0, 1.161, -0.268, 0.109],
    [0, 1.173, -0.275, 0.102],
  ])
  const jersey = label(384, 512, (ctx, w, h) => {
    ctx.fillStyle = '#121825'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#263140'
    for (let x = 0; x < w; x += 12)
      for (let y = 0; y < h; y += 12) ctx.fillRect(x + ((y / 12) % 2) * 5, y, 6, 4)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#8ef6ff'
    ctx.font = '900 40px sans-serif'
    ctx.fillText('A F T E R G L O W', 192, 81, 305)
    ctx.fillStyle = '#f5fbff'
    ctx.font = 'italic 900 284px sans-serif'
    ctx.fillText(String(number).padStart(2, '0'), 182, 357, 313)
    ctx.fillStyle = '#79efff'
    for (let i = 0; i < 3; i++) ctx.fillRect(99 + i * 66, 415, 50, 13)
  })
  wrap(chest, paint(0xffffff, 0.47, 0.09, { map: jersey }), suit.slice(4, 8), -0.57, 0.57, 0.017)
  for (const side of [-1, 1]) {
    const p = (x, y, z, r) => [x * side, y, z, r]
    const protect = (group, m, x, ...args) => pad(group, m, side * x, ...args)
    const seam = (g, m, pts, r) =>
      line(
        g,
        m,
        pts.map(([x, y, z]) => [x * side, y, z]),
        r,
        10,
      )
    wrap(chest, ceramic, suit.slice(4, 9), side * 0.62, side * 1.27, 0.012)
    wrap(chest, body, suit.slice(3, 9), side * 1.27, side * 1.73, 0.014)
    // Shoulder caps overlap the sleeves while the upper body moves.
    protect(chest, leather, 0.184, 1.078, -0.173, 0.118, 0.099, 0.139, 0.67)
    protect(chest, ceramic, 0.208, 1.104, -0.157, 0.109, 0.092, 0.114, 0.63)
    protect(chest, body, 0.237, 1.112, -0.157, 0.091, 0.087, 0.093, 0.63)
    protect(chest, carbon, 0.252, 1.139, -0.172, 0.078, 0.062, 0.083, 0.63)
    seam(
      chest,
      edge,
      [
        [0.208, 1.193, -0.129],
        [0.256, 1.187, -0.102],
        [0.306, 1.15, -0.105],
        [0.325, 1.109, -0.134],
      ],
      0.004,
    )
    // Elbow and forearm follow the bar. The wrist ends inside the glove.
    limb(base, leather, [
      p(0.206, 1.099, -0.183, 0.08),
      p(0.238, 1.031, -0.143, 0.085),
      p(0.277, 0.949, -0.107, 0.081),
      p(0.316, 0.853, -0.082, 0.062),
      p(0.33, 0.816, -0.093, 0.063),
      p(0.338, 0.805, -0.166, 0.07),
      p(0.333, 0.818, -0.258, 0.069),
      p(0.321, 0.824, -0.352, 0.052),
      p(0.312, 0.816, -0.443, 0.042),
    ])
    limb(base, body, [
      p(0.242, 1.023, -0.135, 0.09),
      p(0.257, 0.992, -0.123, 0.089),
      p(0.278, 0.939, -0.104, 0.081),
    ])
    limb(base, ceramic, [p(0.274, 0.957, -0.11, 0.085), p(0.282, 0.935, -0.105, 0.083)])
    protect(base, carbon, 0.331, 0.826, -0.089, 0.071, 0.066, 0.072, -0.35)
    protect(base, guards, 0.364, 0.834, -0.077, 0.041, 0.045, 0.064, -0.58)
    seam(
      base,
      titanium,
      [
        [0.396, 0.817, -0.114],
        [0.407, 0.821, -0.078],
        [0.388, 0.846, -0.036],
      ],
      0.005,
    )
    limb(base, carbon, [
      p(0.337, 0.813, -0.184, 0.074),
      p(0.331, 0.819, -0.264, 0.073),
      p(0.319, 0.825, -0.379, 0.057),
    ])
    seam(
      base,
      ceramic,
      [
        [0.404, 0.835, -0.183],
        [0.406, 0.834, -0.241],
        [0.383, 0.831, -0.336],
      ],
      0.009,
    )
    limb(base, body, [p(0.32, 0.822, -0.361, 0.058), p(0.314, 0.82, -0.405, 0.054)])
    protect(base, leather, 0.309, 0.817, -0.479, 0.058, 0.046, 0.084, 0.02)
    protect(base, ceramic, 0.309, 0.85, -0.486, 0.048, 0.021, 0.046, 0.025)
    if (detailed)
      for (let i = 0; i < 4; i++) {
        const x = 0.273 + i * 0.023
        seam(
          base,
          rubber,
          [
            [x, 0.841, -0.504],
            [x, 0.819, -0.545],
            [x, 0.785, -0.54],
            [x, 0.774, -0.519],
          ],
          0.011,
        )
      }
    // Hips, thighs, knee shells and calf guards are anchored to the seat.
    limb(base, leather, [
      p(0.082, 0.75, 0.252, 0.088),
      p(0.143, 0.74, 0.189, 0.118),
      p(0.187, 0.695, 0.085, 0.126),
      p(0.233, 0.624, -0.031, 0.104),
      p(0.263, 0.57, -0.124, 0.087),
      p(0.262, 0.519, -0.12, 0.079),
      p(0.256, 0.491, -0.04, 0.074),
      p(0.247, 0.469, 0.094, 0.071),
      p(0.238, 0.416, 0.256, 0.054),
    ])
    protect(base, carbon, 0.263, 0.554, -0.106, 0.1, 0.086, 0.106, 0.29)
    protect(base, ceramic, 0.314, 0.568, -0.103, 0.056, 0.07, 0.081, 0.32)
    protect(base, guards, 0.351, 0.577, -0.104, 0.022, 0.055, 0.072, 0.42)
    seam(
      base,
      carbon,
      [
        [0.358, 0.621, -0.11],
        [0.374, 0.583, -0.1],
        [0.366, 0.551, -0.09],
      ],
      0.006,
    )
    limb(base, body, [
      p(0.17, 0.721, 0.134, 0.125),
      p(0.199, 0.685, 0.063, 0.125),
      p(0.225, 0.648, 0.005, 0.113),
    ])
    seam(
      base,
      carbon,
      [
        [0.244, 0.781, 0.19],
        [0.308, 0.713, 0.064],
        [0.338, 0.619, -0.064],
      ],
      0.018,
    )
    seam(
      base,
      ceramic,
      [
        [0.255, 0.767, 0.181],
        [0.315, 0.706, 0.061],
        [0.341, 0.627, -0.032],
      ],
      0.006,
    )
    limb(base, carbon, [
      p(0.25, 0.472, 0.054, 0.078),
      p(0.244, 0.448, 0.144, 0.083),
      p(0.235, 0.399, 0.298, 0.068),
    ])
    limb(base, ceramic, [p(0.247, 0.46, 0.094, 0.083), p(0.241, 0.433, 0.186, 0.08)])
    protect(base, titanium, 0.288, 0.403, 0.253, 0.028, 0.044, 0.05, 0.15)
    protect(base, leather, 0.241, 0.342, 0.221, 0.073, 0.077, 0.159, -0.37)
    protect(base, rubber, 0.241, 0.29, 0.196, 0.074, 0.031, 0.158, -0.31)
    protect(base, carbon, 0.241, 0.378, 0.321, 0.071, 0.054, 0.059, -0.23)
    seam(
      base,
      alloy,
      [
        [0.153, 0.25, 0.166],
        [0.251, 0.259, 0.172],
        [0.3, 0.269, 0.181],
      ],
      0.016,
    )
  }
  // Lean at the waist and look through the bend. A boost lowers the
  // upper body progressively while braking lifts it away from the tank.
  const waist = new T.Group()
  waist.position.set(0, 0.766, 0.19)
  chest.position.copy(waist.position).negate()
  helmetMount.position.set(0, 1.274, -0.396)
  helmetMount.add(head)
  batch(chest)
  chest.add(helmetMount)
  waist.add(chest)
  frame.add(waist)
  return (s, power) => {
    const lean = T.MathUtils.clamp(s[8] / 12, -1, 1)
    const tuck = power.burn ? Math.sin((Math.PI * power.burn) / BURN) : 0
    waist.rotation.x = 0.073 * s[13] - 0.054 * tuck - 0.025 * Math.min(1, s[3] / 40) - 0.019
    waist.rotation.z = -0.085 * lean
    helmetMount.rotation.z = 0.23 * lean
    helmetMount.rotation.y = -T.MathUtils.clamp(s[5] * 0.53 + s[6] * 0.87, -0.4, 0.4)
    helmetMount.rotation.x = -waist.rotation.x * 0.7
  }
}

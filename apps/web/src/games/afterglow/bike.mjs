import { rider } from './rider.mjs'
import * as T from 'three'
import { paint, mesh, vec, batch, label, line, surface, light } from './mesh.mjs'

const pi = Math.PI
const sides = [-1, 1]
const radius = 0.355
const axle = 0.96

// Revolve the tyre, rim and annular motor around the same hollow bearing.
function wheel(front, detailed, { rubber, carbon, titanium, edge, alloy }) {
  const g = new T.Group()
  const n = detailed ? 72 : 36,
    width = front ? 0.112 : 0.147
  function revolve(material, profile) {
    surface(g, material, n, profile.length - 1, (t, v, i, j) => {
      const [x, r] = profile[j]
      return [width * x, r * Math.cos(t * pi * 2), r * Math.sin(t * pi * 2)]
    })
  }
  revolve(rubber, [
    [-0.95, 0.261],
    [-1, 0.293],
    [-0.91, 0.323],
    [-0.67, 0.346],
    [-0.33, 0.354],
    [0, radius],
    [0.33, 0.354],
    [0.67, 0.346],
    [0.91, 0.323],
    [1, 0.293],
    [0.95, 0.261],
  ])
  revolve(carbon, [
    [-1, 0.27],
    [-0.98, 0.239],
    [-0.77, 0.216],
    [-0.72, 0.17],
    [-0.9, 0.147],
    [0.9, 0.147],
    [0.72, 0.17],
    [0.77, 0.216],
    [0.98, 0.239],
    [1, 0.27],
  ])
  for (const sign of sides) {
    const arc = (m, x, r, t) =>
      mesh(g, new T.TorusGeometry(r, t, 6, n), m, sign * x * width).rotateY(pi / 2)
    arc(titanium, 1, 0.264, 0.008)
    arc(edge, 0.99, 0.254, 0.006)
    arc(alloy, 0.904, 0.147, 0.009)
    arc(edge, 0.88, 0.16, 0.005)
    arc(titanium, 0.84, 0.208, 0.009)
    if (!detailed) continue
    for (let i = 0; i < 36; i++) {
      const a = (i * pi) / 18
      surface(g, i % 6 === 0 ? alloy : titanium, 1, 1, (u, v) => {
        const theta = a + u * 0.111 + v * 0.12
        return [
          sign * (0.83 + v * 0.12) * width,
          (0.18 + 0.052 * v) * Math.cos(theta),
          (0.18 + 0.052 * v) * Math.sin(theta),
        ]
      })
      const tread = [
        [0.14, 0.355, a],
        [0.44, 0.353, a + 0.052],
        [0.7, 0.345, a + 0.115],
        [0.9, 0.324, a + 0.13],
      ]
      line(
        g,
        carbon,
        tread.map(([x, r, t]) => [sign * width * x, r * Math.cos(t), r * Math.sin(t)]),
        0.0024,
        5,
      )
    }
  }
  const spin = batch(g)
  spin.position.set(0, radius, front ? -axle : axle)
  spin.rotation.order = 'YXZ'
  return spin
}

// A sequence of cross-sections forms a continuous shell. Each station
// specifies depth, keel height, spine height and half-width.
function shellPart(parent, material, stations) {
  const section = [
    [0, 1],
    [0.69, 0.95],
    [0.97, 0.77],
    [1, 0.53],
    [0.78, 0.12],
    [0.49, 0.02],
    [0, 0],
  ]
  for (const sign of sides) {
    surface(parent, material, section.length - 1, stations.length - 1, (_, v, i, j) => {
      const [z, base, top, width] = stations[j]
      const [x, y] = section[i]
      return [sign * x * width, base + y * (top - base), z]
    })
  }
}

export function superbike(color, detailed, number) {
  const root = new T.Group(),
    frame = new T.Group(),
    shell = new T.Group()
  root.add(frame)
  frame.add(shell)
  const materials = {
    body: paint(color, 0.22, 0.36),
    carbon: paint(0x151c29, 0.31, 0.46),
    titanium: paint(0x495365, 0.26, 0.69),
    alloy: paint(0x9fadc2, 0.22, 0.73),
    rubber: paint(0x101216, 0.78, 0),
    leather: paint(0x1b202e, 0.66, 0.03),
    ceramic: paint(0xe5eef6, 0.36, 0.16),
    visor: paint(0x142644, 0.081, 0.85),
    edge: light(0x28dfff, 2.9),
  }
  const { carbon, body, titanium, ceramic, visor, alloy, rubber, edge } = materials
  const lamp = light(0xff1032, 4)
  const wheels = [false, true].map((front) => wheel(front, detailed, materials))
  frame.add(...wheels)
  const cover = (m, rows) => shellPart(shell, m, rows)
  // A low central monocoque between two enclosed wheel arches.
  cover(carbon, [
    [-0.73, 0.41, 0.43, 0.05],
    [-0.605, 0.212, 0.716, 0.222],
    [-0.34, 0.142, 0.79, 0.31],
    [0.25, 0.14, 0.682, 0.267],
    [0.542, 0.205, 0.72, 0.185],
    [0.69, 0.45, 0.56, 0.023],
  ])
  cover(body, [
    [-0.622, 0.235, 0.24, 0.15],
    [-0.447, 0.127, 0.259, 0.25],
    [-0.31, 0.116, 0.226, 0.28],
    [0.287, 0.118, 0.183, 0.235],
    [0.58, 0.235, 0.238, 0.119],
  ])
  cover(body, [
    [-0.788, 0.742, 0.75, 0.035],
    [-0.599, 0.593, 0.827, 0.283],
    [-0.381, 0.528, 0.868, 0.29],
    [-0.203, 0.566, 0.854, 0.24],
    [0.089, 0.631, 0.701, 0.139],
  ])
  cover(rubber, [
    [-0.141, 0.62, 0.726, 0.121],
    [0.147, 0.626, 0.687, 0.144],
    [0.348, 0.666, 0.738, 0.174],
    [0.52, 0.758, 0.78, 0.131],
  ])
  // Nose, swept optical canopy and floating tail.
  cover(body, [
    [-1.297, 0.641, 0.644, 0.088],
    [-1.196, 0.65, 0.742, 0.178],
    [-0.984, 0.723, 0.812, 0.235],
    [-0.77, 0.672, 0.875, 0.287],
    [-0.54, 0.654, 0.769, 0.286],
    [-0.38, 0.643, 0.649, 0.136],
  ])
  cover(visor, [
    [-1.185, 0.73, 0.739, 0.067],
    [-1.003, 0.783, 0.847, 0.147],
    [-0.821, 0.828, 0.927, 0.176],
    [-0.68, 0.824, 0.99, 0.184],
    [-0.599, 0.811, 0.944, 0.126],
    [-0.556, 0.826, 0.877, 0.049],
  ])
  cover(carbon, [
    [0.249, 0.556, 0.657, 0.13],
    [0.494, 0.543, 0.806, 0.202],
    [0.739, 0.688, 0.843, 0.217],
    [0.981, 0.741, 0.846, 0.169],
    [1.205, 0.768, 0.805, 0.121],
    [1.243, 0.805, 0.806, 0.107],
  ])
  cover(body, [
    [0.307, 0.695, 0.704, 0.163],
    [0.523, 0.744, 0.825, 0.226],
    [0.764, 0.8, 0.88, 0.236],
    [1.021, 0.821, 0.879, 0.187],
    [1.243, 0.808, 0.827, 0.143],
    [1.276, 0.821, 0.822, 0.095],
  ])
  cover(visor, [
    [0.431, 0.768, 0.778, 0.084],
    [0.61, 0.83, 0.875, 0.135],
    [0.832, 0.864, 0.911, 0.126],
    [1.116, 0.847, 0.868, 0.079],
    [1.164, 0.848, 0.85, 0.034],
  ])
  for (const side of sides) {
    const path = (m, pts, r) =>
      line(
        shell,
        m,
        pts.map(([x, y, z]) => [x * side, y, z]),
        r,
        detailed ? 16 : 8,
      )
    const wing = (m, top, bottom) =>
      surface(shell, m, top.length - 1, 1, (u, v, i, j) => {
        const [x, y, z] = (j ? bottom : top)[i]
        return [side * x, y, z]
      })
    // Main side blades. Keep the cutouts open around the hub motors.
    wing(
      carbon,
      [
        [0.153, 0.51, -1.19],
        [0.223, 0.726, -0.87],
        [0.264, 0.685, -0.572],
        [0.238, 0.748, -0.18],
      ],
      [
        [0.153, 0.51, -1.19],
        [0.161, 0.398, -0.723],
        [0.247, 0.237, -0.414],
        [0.259, 0.205, -0.212],
      ],
    )
    wing(
      body,
      [
        [0.164, 0.683, -1.249],
        [0.259, 0.78, -0.955],
        [0.328, 0.783, -0.659],
        [0.313, 0.761, -0.391],
      ],
      [
        [0.164, 0.683, -1.249],
        [0.203, 0.603, -0.875],
        [0.313, 0.338, -0.412],
        [0.327, 0.371, -0.241],
      ],
    )
    wing(
      titanium,
      [
        [0.166, 0.604, -0.881],
        [0.248, 0.443, -0.592],
        [0.305, 0.624, -0.425],
      ],
      [
        [0.166, 0.604, -0.881],
        [0.271, 0.269, -0.457],
        [0.305, 0.624, -0.425],
      ],
    )
    wing(
      carbon,
      [
        [0.305, 0.675, -0.791],
        [0.347, 0.695, -0.652],
        [0.343, 0.743, -0.392],
      ],
      [
        [0.305, 0.675, -0.791],
        [0.337, 0.622, -0.579],
        [0.343, 0.743, -0.392],
      ],
    )
    path(
      edge,
      [
        [0.024, 0.697, -1.266],
        [0.16, 0.704, -1.226],
        [0.245, 0.755, -0.957],
        [0.301, 0.762, -0.768],
      ],
      0.011,
    )
    path(
      edge,
      [
        [0.177, 0.59, -0.862],
        [0.244, 0.452, -0.61],
        [0.28, 0.294, -0.423],
        [0.281, 0.232, -0.297],
      ],
      0.006,
    )
    path(
      alloy,
      [
        [0.103, 0.807, -1.047],
        [0.17, 0.873, -0.868],
        [0.179, 0.951, -0.663],
      ],
      0.009,
    )
    path(
      titanium,
      [
        [0.197, 0.759, -0.654],
        [0.297, 0.794, -0.561],
        [0.347, 0.788, -0.516],
      ],
      0.022,
    )
    for (let k = 0; k < 3; k++) {
      const z = -0.611 + k * 0.059
      wing(
        ceramic,
        [
          [0.337, 0.558, z],
          [0.337, 0.563, z + 0.031],
        ],
        [
          [0.328, 0.427, z + 0.08],
          [0.328, 0.434, z + 0.109],
        ],
      )
    }
    // Blade of light under the sill, independent rear suspension and arch.
    path(
      edge,
      [
        [0.278, 0.176, -0.392],
        [0.283, 0.169, -0.262],
        [0.267, 0.163, -0.047],
        [0.246, 0.15, 0.27],
        [0.213, 0.171, 0.372],
      ],
      0.006,
    )
    wing(
      titanium,
      [
        [0.229, 0.56, 0.062],
        [0.253, 0.541, 0.395],
        [0.182, 0.391, 0.799],
      ],
      [
        [0.229, 0.56, 0.062],
        [0.229, 0.283, 0.265],
        [0.182, 0.272, 0.811],
      ],
    )
    wing(
      carbon,
      [
        [0.178, 0.754, 0.251],
        [0.214, 0.726, 0.644],
        [0.169, 0.736, 1.081],
        [0.156, 0.549, 1.196],
      ],
      [
        [0.213, 0.271, 0.278],
        [0.232, 0.331, 0.619],
        [0.183, 0.689, 1.018],
        [0.156, 0.549, 1.196],
      ],
    )
    wing(
      body,
      [
        [0.206, 0.708, 0.34],
        [0.259, 0.808, 0.57],
        [0.23, 0.857, 0.936],
        [0.151, 0.815, 1.235],
      ],
      [
        [0.206, 0.708, 0.34],
        [0.264, 0.587, 0.556],
        [0.234, 0.749, 0.926],
        [0.151, 0.815, 1.235],
      ],
    )
    path(
      ceramic,
      [
        [0.236, 0.721, 0.454],
        [0.268, 0.771, 0.591],
        [0.248, 0.813, 0.836],
      ],
      0.006,
    )
    path(
      lamp,
      [
        [0.005, 0.787, 1.251],
        [0.15, 0.801, 1.248],
        [0.213, 0.788, 1.06],
        [0.238, 0.766, 0.887],
      ],
      0.012,
    )
    path(
      lamp,
      [
        [0.008, 0.765, 1.186],
        [0.121, 0.781, 1.207],
        [0.169, 0.793, 1.111],
      ],
      0.004,
    )
    path(
      edge,
      [
        [0.258, 0.54, 0.529],
        [0.251, 0.597, 0.679],
        [0.218, 0.714, 0.935],
        [0.202, 0.72, 1.049],
      ],
      0.006,
    )
    // Recessed side thrusters under the tail and heat sinks across the motor.
    const point = (t) => vec(side * (0.222 + 0.053 * t), 0.357 + 0.153 * t, 0.369 + 0.469 * t)
    const jet = (m, start, end, r, top = r) => {
      const a = point(start),
        b = point(end),
        mid = a.clone().lerp(b, 0.5)
      const dir = b.sub(a)
      mesh(
        shell,
        new T.CylinderGeometry(top, r, dir.length(), detailed ? 24 : 12),
        m,
        ...mid.toArray(),
      ).quaternion.setFromUnitVectors(vec(0, 1, 0), dir.normalize())
    }
    jet(carbon, 0, 0.88, 0.044, 0.089)
    jet(titanium, 0.5, 0.91, 0.083, 0.09)
    jet(alloy, 0.91, 0.961, 0.091, 0.078)
    jet(edge, 0.961, 0.989, 0.078, 0.075)
    jet(rubber, 0.989, 1, 0.069)
    for (let i = 0; i < 5; i++) jet(carbon, 0.48 + i * 0.065, 0.516 + i * 0.065, 0.085 + 0.001 * i)
  }
  const pose = rider(frame, shell, number, materials, detailed)
  batch(shell)
  const shadow = label(96, 192, (ctx, w, h) => {
    ctx.filter = 'blur(8px)'
    ctx.fillStyle = '#000e'
    ctx.fillRect(18, 8, w - 36, h - 16)
    ctx.fillStyle = '#1ebcf244'
    ctx.fillRect(10, 64, w - 20, 64)
  })
  const contactShadow = mesh(
    root,
    new T.PlaneGeometry(1.26, 3.24),
    new T.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false }),
    0,
    0.022,
  ).rotateX(-pi / 2)
  return {
    root,
    body,
    frame,
    update(s, power, air) {
      contactShadow.visible = !air[3]
      pose(s, power)
      frame.rotation.z = -Math.atan2(s[8], 11.8)
      lamp.color.set(0xff1027).multiplyScalar(4 + 13 * s[13])
      wheels[1].rotation.y = -s[6]
      for (const wheel of wheels) wheel.rotation.x = -s[15] / radius
    },
  }
}

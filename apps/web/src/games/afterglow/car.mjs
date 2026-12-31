import * as T from 'three'
import { vec, paint, light, mesh, box, line, surface, batch, label } from './mesh.mjs'

const pi = Math.PI
const hubs = [-1.31, 1.39]
function wheel(side, detailed) {
  const g = new T.Group()
  const rubber = paint(0x131419, 0.88),
    rim = paint(0x35353b, 0.24, 0.86),
    alloy = paint(0xb3a89b, 0.23, 0.85)
  const cylinder = (m, x, r, d) =>
    mesh(g, new T.CylinderGeometry(r, r, d, detailed ? 40 : 22), m, x * side).rotateZ(pi / 2)
  const hoop = (m, x, r, t) =>
    mesh(g, new T.TorusGeometry(r, t, 8, detailed ? 44 : 24), m, x * side).rotateY(pi / 2)
  cylinder(rubber, 0, 0.346, 0.255)
  hoop(rubber, 0.112, 0.302, 0.047)
  cylinder(rim, 0.139, 0.267, 0.054)
  cylinder(alloy, 0.166, 0.213, 0.008)
  hoop(alloy, 0.175, 0.258, 0.009)
  for (let i = 0; i < 10; i++) {
    const a = (i * pi) / 5
    const spoke = box(g, rim, side * 0.179, 0.143 * Math.cos(a), 0.143 * Math.sin(a), 0.029, 0.22, 0.029)
    spoke.rotation.x = a + 0.13 * side
    if (detailed) {
      box(
        g,
        alloy,
        side * 0.195,
        0.146 * Math.cos(a),
        0.146 * Math.sin(a),
        0.003,
        0.208,
        0.005,
      ).rotation.x = a + 0.13 * side
      cylinder(alloy, 0.2, 0.009, 0.02).position.set(
        side * 0.2,
        0.048 * Math.cos(a),
        0.048 * Math.sin(a),
      )
    }
  }
  cylinder(rim, 0.186, 0.074, 0.048)
  cylinder(alloy, 0.214, 0.03, 0.008)
  if (detailed) {
    hoop(rubber, 0.153, 0.311, 0.005)
    for (let j = -2; j <= 2; j++) hoop(rim, j * 0.047, 0.345, 0.002)
  }
  return batch(g, false)
}

function bodywork(g, body, glass, carbon, detailed) {
  // z, half beam, centreline height, fender crown, waist, sill
  const sections = [
    [-2.26, 0.75, 0.44, 0.455, 0.39, 0.2],
    [-2.21, 0.87, 0.49, 0.51, 0.4, 0.17],
    [-2.08, 0.964, 0.548, 0.61, 0.49, 0.158],
    [-1.83, 0.994, 0.616, 0.716, 0.562, 0.16],
    [-1.31, 1.015, 0.68, 0.819, 0.638, 0.16],
    [-0.89, 0.988, 0.751, 0.786, 0.659, 0.157],
    [-0.52, 0.953, 0.798, 0.803, 0.672, 0.154],
    [0.18, 0.94, 0.83, 0.812, 0.66, 0.15],
    [0.76, 0.977, 0.869, 0.856, 0.683, 0.146],
    [1.19, 1.027, 0.875, 0.929, 0.73, 0.155],
    [1.51, 1.04, 0.888, 0.933, 0.75, 0.154],
    [1.96, 1.023, 0.848, 0.88, 0.737, 0.168],
    [2.19, 0.992, 0.839, 0.857, 0.737, 0.19],
    [2.253, 0.905, 0.83, 0.835, 0.716, 0.21],
  ]
  const rails = [1, 2, 3, 4, 5].map(
    (c) => new T.CatmullRomCurve3(sections.map((s) => vec(s[0], s[c], 0))),
  )
  const n = detailed ? 136 : 62
  const slices = Array.from({ length: n + 1 }, (_, j) => {
    const t = j / n
    const z = rails[0].getPoint(t).x
    const [w, h, f, b, s] = rails.map((r) => r.getPoint(t).y)
    const d = Math.min(...hubs.map((k) => Math.abs(z - k)))
    const cut = d < 0.409 ? 0.344 + Math.sqrt(0.409 ** 2 - d * d) : s
    const lower = Math.max(cut, s)
    return new T.CatmullRomCurve3(
      [
        [0, h],
        [w * 0.45, h - 0.012],
        [w * 0.69, h * 0.5 + f * 0.5 - 0.016],
        [w * 0.828, f],
        [w * 0.93, f - 0.021],
        [w * 0.981, Math.max(f - 0.063, lower + 0.015)],
        [w, Math.max(b, lower + 0.01)],
        [w * 0.992, Math.max(b - 0.04, lower + 0.005)],
        [w * (lower > s ? 0.995 : 0.95), Math.max(s + 0.13, lower)],
        [w * (lower > s ? 0.993 : 0.96), lower],
      ].map(([x, y]) => vec(x, y, z)),
    )
  })
  for (const side of [-1, 1]) {
    surface(g, body, detailed ? 28 : 14, n, (x, y, i, j) => {
      const p = slices[j].getPoint(x)
      return [side * p.x, p.y, p.z]
    })
    for (const z of hubs) {
      const rear = z > 0
      surface(g, carbon, 1, 18, (u, t) => [
        side * (0.636 + 0.347 * u),
        0.352 + 0.38 * Math.sin(t * pi),
        z + 0.38 * Math.cos(t * pi),
      ])
      line(
        g,
        carbon,
        Array.from({ length: 17 }, (_, i) => {
          const a = (pi * i) / 16
          return [
            side * ((rear ? 1.028 : 1.004) - 0.02 * Math.abs(Math.cos(a))),
            0.345 + 0.393 * Math.sin(a),
            z + 0.393 * Math.cos(a),
          ]
        }),
        0.018,
        24,
      )
    }
    box(g, carbon, side * 0.929, 0.16, 0, 0.136, 0.094, 1.94, 0.025)
    box(g, body, side * 0.981, 0.21, 0, 0.036, 0.044, 1.94, 0.017)
    // Recessed side inlet, mirror and flush handle.
    surface(g, carbon, 1, 1, (x, y) => [
      side * (0.943 + x * 0.04 + y * 0.006),
      0.28 + x * 0.017 + y * (0.077 + 0.279 * x),
      0.28 + 0.57 * x - y * 0.048,
    ])
    line(
      g,
      body,
      [
        [side * 0.946, 0.296, 0.29],
        [side * 0.971, 0.322, 0.693],
        [side * 0.988, 0.544, 0.8],
        [side * 0.981, 0.69, 0.827],
      ],
      0.023,
    )
    line(
      g,
      carbon,
      [
        [side * 0.798, 0.814, -0.512],
        [side * 0.968, 0.896, -0.506],
        [side * 1.06, 0.91, -0.56],
      ],
      0.026,
    )
    box(g, body, side * 1.063, 0.921, -0.577, 0.197, 0.099, 0.134, 0.048)
    box(g, glass, side * 1.065, 0.924, -0.514, 0.16, 0.068, 0.016, 0.008)
    box(g, carbon, side * 0.974, 0.736, 0.618, 0.018, 0.034, 0.166, 0.012)
  }
  // Compound-curved glasshouse with a fastback and a floating roof.
  const roof = [
    [-1.015, 0.71, 0.8, 0.759],
    [-0.94, 0.756, 0.854, 0.78],
    [-0.75, 0.79, 0.987, 0.797],
    [-0.31, 0.805, 1.209, 0.815],
    [-0.13, 0.808, 1.271, 0.827],
    [0.05, 0.81, 1.301, 0.84],
    [0.44, 0.813, 1.312, 0.847],
    [0.82, 0.822, 1.267, 0.857],
    [1.26, 0.836, 1.093, 0.864],
    [1.69, 0.817, 0.912, 0.874],
    [1.79, 0.762, 0.878, 0.865],
  ]
  const canopy = roof.map(
    ([z, w, h, b]) =>
      new T.CatmullRomCurve3(
        [
          [0, h],
          [w * 0.45, h - 0.012],
          [w * 0.68, h - 0.034],
          [w * 0.76, h - 0.052],
          [w * 0.828, h - 0.096],
          [w * 0.925, b + (h - b) * 0.39],
          [w, b - 0.018],
        ].map(([x, y]) => vec(x, Math.max(b - 0.02, y), z)),
      ),
  )
  function cabin(t, u, side, lift = 0) {
    const c = new T.CatmullRomCurve3(canopy.map((row) => row.getPoint(t)))
    const p = c.getPoint(u)
    return [side * (p.x + lift * t), p.y + lift * (1 - t * 0.6), p.z]
  }
  for (const side of [-1, 1]) {
    surface(g, glass, 16, 30, (x, y) => cabin(x, y, side))
    surface(g, body, 10, 18, (x, y) => cabin(x * 0.63, 0.403 + y * 0.292, side, 0.012))
    surface(g, body, 5, 22, (x, y) =>
      cabin(0.513 + x * 0.094 + y * 0.38, 0.095 + (1 - y) * 0.32 + x * 0.04, side, 0.014),
    )
    surface(g, body, 8, 18, (x, y) =>
      cabin(0.55 + 0.45 * x, 0.67 - x * 0.044 + y * (0.31 + x * 0.041), side, 0.015),
    )
    surface(g, carbon, 3, 8, (x, y) => cabin(0.61 + 0.39 * x, 0.602 + y * 0.025, side, 0.012))
    line(
      g,
      carbon,
      Array.from({ length: 14 }, (_, i) => cabin(0.99, 0.05 + i * 0.065, side, 0.003)),
      0.016,
    )
    for (let i = 0; i < 5; i++) {
      const u = 0.736 + i * 0.041
      line(
        g,
        carbon,
        Array.from({ length: 11 }, (_, j) => cabin((0.553 * j) / 10, u, side, 0.018)),
        0.012,
        10,
      )
    }
  }
}

// The floor steps up between the axles, leaving space for the driveline
// and two exhaust runs. Keep the wheel wells open underneath the tyres.
function underbody(g, body, carbon, dark, detailed) {
  box(g, dark, 0, 0.362, 0, 1.37, 0.119, 4.22)
  box(g, carbon, 0, 0.264, -1.91, 1.78, 0.144, 0.44)
  box(g, carbon, 0, 0.246, 1.994, 1.82, 0.128, 0.42)
  for (const side of [-1, 1]) {
    box(g, carbon, side * 0.632, 0.253, 0.04, 0.59, 0.131, 1.89)
    box(g, body, side * 0.819, 0.175, 0.04, 0.099, 0.084, 1.88)
    box(g, carbon, side * 0.553, 0.251, 0.04, 0.109, 0.118, 3.64)
    for (let i = 0; i < 3; i++)
      box(g, carbon, side * (0.078 + i * 0.139), 0.155, 1.998, 0.025, 0.11, 0.65).rotateX(-0.09)
  }

  // Merge by finish once at load time. Draw this assembly only in the air.
  const parts = new T.Group()
  const alloy = paint(0xbac2ca, 0.37, 0.52)
  const steel = paint(0x515c6c, 0.51, 0.4)
  const bronze = paint(0xd89453, 0.31, 0.59)
  const pipe = (m, x, y, z, radius, length) =>
    mesh(
      parts,
      new T.CylinderGeometry(radius, radius, length, detailed ? 12 : 7),
      m,
      x,
      y,
      z,
    ).rotateX(pi / 2)
  // Sump, prop shaft, rear differential and finned housing.
  box(parts, steel, 0, 0.235, -1.31, 0.56, 0.19, 0.58, 0.056)
  box(parts, alloy, 0, 0.158, -1.31, 0.39, 0.055, 0.44, 0.024)
  pipe(steel, 0, 0.23, 0, 0.068, 2.29)
  box(parts, steel, 0, 0.226, 1.35, 0.45, 0.242, 0.52, 0.069)
  for (let j = -3; j <= 3; j++) box(parts, alloy, j * 0.05, 0.106, 1.36, 0.021, 0.032, 0.365)
  for (const z of hubs) {
    mesh(parts, new T.CylinderGeometry(0.046, 0.046, 1.58, 8), steel, 0, 0.316, z).rotateZ(pi / 2)
    for (const side of [-1, 1]) {
      // Lower wishbones meet the inner hub, clear of the rotating tread.
      for (const dir of [-1, 1])
        line(
          parts,
          alloy,
          [
            [side * 0.35, 0.169, z + dir * 0.31],
            [side * 0.74, 0.227, z],
          ],
          0.035,
          2,
        )
      if (detailed) {
        mesh(
          parts,
          new T.CylinderGeometry(0.149, 0.149, 0.09, 14),
          steel,
          side * 0.697,
          0.352,
          z,
        ).rotateZ(pi / 2)
        box(parts, body, side * 0.641, 0.327, z + 0.096, 0.046, 0.156, 0.069)
      }
    }
  }
  for (const side of [-1, 1]) {
    // Each pipe passes through a resonator, bends around the differential
    // and feeds the pair of existing tailpipes at this side of the bumper.
    const x = side * 0.193
    line(
      parts,
      bronze,
      [
        [side * 0.398, 0.263, -1.56],
        [side * 0.355, 0.182, -1.02],
        [x, 0.166, -0.68],
        [x, 0.166, 0.72],
        [side * 0.297, 0.173, 1.21],
        [side * 0.335, 0.176, 1.53],
        [side * 0.659, 0.267, 1.917],
      ],
      0.05,
      detailed ? 32 : 14,
    )
    pipe(alloy, x, 0.176, -0.42, 0.082, 0.426)
    for (const dx of [0.581, 0.753])
      line(
        parts,
        alloy,
        [
          [side * 0.659, 0.267, 1.917],
          [side * dx, 0.313, 2.212],
        ],
        0.059,
        2,
      )
    box(parts, steel, side * 0.55, 0.18, 0.032, 0.382, 0.039, 1.642)
    for (const dir of [-1, 1]) {
      box(parts, alloy, side * 0.545, 0.139, dir * 0.422, 0.054, 0.045, 0.861).rotateY(
        dir * side * 0.412,
      )
      if (!detailed) continue
      for (let i = 0; i < 4; i++)
        box(parts, carbon, side * 0.548, 0.147, dir * (0.14 + 0.129 * i), 0.251, 0.021, 0.052)
      for (const z of [0.06, 0.77]) {
        mesh(
          parts,
          new T.CylinderGeometry(0.024, 0.024, 0.028, 6),
          alloy,
          side * 0.8,
          0.132,
          z * dir,
        )
      }
    }
    if (detailed) {
      for (const z of [-0.615, -0.228, 0.125, 0.653])
        pipe(steel, x, 0.176, z, z < 0 ? 0.089 : 0.062, 0.034)
      for (let j = 0; j < 5; j++)
        box(parts, steel, side * (0.12 + j * 0.134), 0.175, -1.928, 0.058, 0.037, 0.277)
    }
  }
  return batch(parts, false)
}

export function vehicle(color, detailed) {
  const root = new T.Group(),
    shell = new T.Group()
  const body = new T.MeshPhysicalMaterial({
    color,
    metalness: 0.47,
    roughness: 0.22,
    clearcoat: 1,
    clearcoatRoughness: 0.09,
  })
  const glass = paint(0x0c1623, 0.11, 0.55)
  const carbon = paint(0x101219, 0.41, 0.35),
    chrome = paint(0xbdbec2, 0.23, 0.87),
    voidMat = paint(0x050609, 0.9)
  const red = light(0xff1205, 4.2),
    white = light(0xfff4db, 5)
  bodywork(shell, body, glass, carbon, detailed)
  // Front splitter, grille and inset headlamp blades.
  box(shell, body, 0, 0.354, -2.17, 1.789, 0.301, 0.17, 0.079)
  box(shell, carbon, 0, 0.173, -2.125, 1.892, 0.071, 0.38, 0.03)
  box(shell, voidMat, 0, 0.332, -2.261, 1.06, 0.194, 0.032, 0.015)
  // Rear bumper, full-width lamp recess, diffuser and wing.
  box(shell, body, 0, 0.497, 2.115, 1.942, 0.642, 0.278, 0.106)
  box(shell, carbon, 0, 0.643, 2.245, 1.874, 0.241, 0.056, 0.026)
  box(shell, voidMat, 0, 0.294, 2.218, 1.806, 0.3, 0.102, 0.045)
  box(shell, carbon, 0, 0.181, 2.162, 1.951, 0.074, 0.322, 0.033)
  box(shell, carbon, 0, 0.848, 2.19, 1.895, 0.042, 0.165, 0.02)
  box(shell, carbon, 0, 1.004, 2.123, 2.034, 0.052, 0.23, 0.02).rotateX(-0.106)
  box(shell, body, 0, 1.034, 2.223, 2.021, 0.018, 0.023)
  for (let i = -3; i <= 3; i++)
    box(shell, carbon, i * 0.139, 0.197, 2.271, 0.023, 0.164, 0.196).rotation.x = 0.42
  for (const side of [-1, 1]) {
    box(shell, voidMat, side * 0.695, 0.35, -2.256, 0.254, 0.169, 0.048, 0.02)
    box(shell, glass, side * 0.691, 0.548, -2.102, 0.493, 0.069, 0.24, 0.032)
      .rotateZ(side * 0.12)
      .rotateX(-0.34)
    for (const h of [0, 0.043])
      line(
        shell,
        white,
        [
          [side * 0.471, 0.519 + h, -2.208],
          [side * 0.702, 0.544 + h, -2.221],
          [side * 0.893, 0.591 + h, -2.139],
        ],
        0.012,
      )
    box(shell, carbon, side * 0.535, 0.913, 2.063, 0.045, 0.21, 0.143, 0.018).rotateX(0.36)
    box(shell, carbon, side * 1.008, 1.005, 2.116, 0.034, 0.109, 0.267, 0.016)
    box(shell, red, side * 0.615, 0.718, 2.28, 0.542, 0.012, 0.017)
    for (let i = 0; i < 2; i++) {
      const x = side * (0.531 + 0.226 * i)
      const barrel = (r, z, m) =>
        mesh(shell, new T.CylinderGeometry(r, r, 0.055, 32), m, x, 0.635, z).rotateX(pi / 2)
      barrel(0.111, 2.266, voidMat)
      barrel(0.084, 2.279, paint(0x39090b, 0.3, 0.38))
      mesh(shell, new T.TorusGeometry(0.083, 0.014, 8, 36), red, x, 0.635, 2.306)
      mesh(shell, new T.TorusGeometry(0.056, 0.004, 5, 28), red, x, 0.635, 2.307)
    }
    for (const dx of [0.581, 0.753]) {
      const x = side * dx
      mesh(shell, new T.CylinderGeometry(0.086, 0.086, 0.163, 22), voidMat, x, 0.313, 2.25).rotateX(
        pi / 2,
      )
      mesh(shell, new T.TorusGeometry(0.078, 0.011, 7, 22), chrome, x, 0.313, 2.332)
    }
    box(shell, red, side * 0.83, 0.47, 2.254, 0.15, 0.024, 0.012)
  }
  if (detailed) {
    const plate = label(512, 128, (c, w, h) => {
      c.fillStyle = '#15161b'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#fff6d8'
      c.textAlign = 'center'
      c.font = '900 94px sans-serif'
      c.fillText('AG  •  01', 256, 100)
      c.fillStyle = '#ff5a17'
      c.fillRect(15, 0, 482, 9)
    })
    mesh(
      shell,
      new T.PlaneGeometry(0.47, 0.118),
      paint(0xffffff, 0.4, 0.2, { map: plate }),
      0,
      0.422,
      2.277,
    )
    const logo = label(512, 96, (c) => {
      c.fillStyle = '#d8d6d1'
      c.textAlign = 'center'
      c.font = 'italic 900 74px sans-serif'
      c.fillText('A  U  R  A', 256, 75)
    })
    mesh(
      shell,
      new T.PlaneGeometry(0.611, 0.114),
      paint(0xffffff, 0.3, 0.45, { map: logo, alphaTest: 0.3 }),
      0,
      0.63,
      2.281,
    )
    for (let i = -8; i <= 8; i++) box(shell, carbon, i * 0.053, 0.311, -2.285, 0.012, 0.136, 0.012)
  }
  const runningGear = underbody(shell, body, carbon, voidMat, detailed)
  root.add(batch(shell))
  shell.add(runningGear)
  const wheels = []
  for (const side of [-1, 1]) {
    const w = wheel(side, detailed)
    for (const z of hubs) {
      const obj = w.clone()
      obj.position.set(side * 0.855, 0.352, z)
      root.add(obj)
      wheels.push(obj)
    }
  }
  const shade = label(128, 256, (c, w, h) => {
    c.filter = 'blur(8px)'
    c.fillStyle = '#000e'
    c.fillRect(12, 14, w - 24, h - 28)
  })
  const contactShadow = mesh(
    root,
    new T.PlaneGeometry(2.61, 5.59),
    new T.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }),
    0,
    0.029,
    0,
  ).rotateX(-pi / 2)
  return {
    root,
    body,
    update(s, power, air) {
      contactShadow.visible = !air[3]
      runningGear.visible = !!air[3]
      shell.position.y = -0.093 * Math.max(0, (air[6] - 1.08) / 0.17)
      shell.rotation.x = s[7] * 0.0032
      shell.rotation.z = s[8] * 0.0041
      red.color.set(0xff2208).multiplyScalar(3.5 + s[13] * 12)
      wheels.forEach((obj, i) => {
        obj.rotation.order = 'YXZ'
        obj.rotation.y = i % 2 ? 0 : -s[6]
        obj.rotation.x = -s[15] / 0.35
      })
    },
  }
}

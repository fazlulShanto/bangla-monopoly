import * as T from 'three'
import { paint, mesh, box, vec, batch, label } from './mesh.mjs'

// The lean pivot is on the tire contact line. Wheel rotation and the front
// steering joint remain independent of the frame and rider.
export function superbike(color, detailed) {
  const root = new T.Group(),
    frame = new T.Group(),
    shell = new T.Group()
  root.add(frame)
  frame.add(shell)
  const body = paint(color, 0.24, 0.5),
    dark = paint(0x141725, 0.48, 0.22),
    rubber = paint(0x101015, 0.78)
  const leathers = paint(0x232633, 0.57, 0.1),
    trim = paint(0xbac1c6, 0.24, 0.82),
    accent = paint(0xffbd49, 0.38, 0.64)
  const visor = paint(0x0c1420, 0.085, 0.86),
    bright = paint(0xf0ede3, 0.3, 0.23)
  const lamp = new T.MeshBasicMaterial({ color: 0xff1708 })
  const ball = new T.SphereGeometry(1, detailed ? 24 : 12, detailed ? 16 : 8)
  function oval(m, x, y, z, w, h, d, r = 0) {
    const o = mesh(shell, ball, m, x, y, z)
    o.scale.set(w, h, d)
    o.rotation.x = r
  }
  function rod(m, a, b, r, top = r) {
    const dir = vec(...b).sub(vec(...a))
    const mid = vec(...a).addScaledVector(dir, 0.5)
    const o = mesh(shell, new T.CylinderGeometry(top, r, dir.length(), 12), m, ...mid.toArray())
    o.quaternion.setFromUnitVectors(vec(0, 1, 0), dir.normalize())
  }
  const wheels = []
  for (const z of [0.747, -0.747]) {
    const wheel = new T.Group()
    wheel.position.set(0, 0.347, z)
    const part = new T.Group()
    mesh(part, new T.TorusGeometry(0.262, 0.085, 12, 36), rubber).rotateY(Math.PI / 2)
    mesh(part, new T.CylinderGeometry(0.17, 0.17, 0.045, 24), trim).rotateZ(Math.PI / 2)
    for (const side of [-1, 1]) {
      mesh(part, new T.TorusGeometry(0.211, 0.012, 6, 28), body, side * 0.067, 0, 0).rotateY(Math.PI / 2)
      for (let j = 0; j < 5; j++) {
        const a = (2 * Math.PI * j) / 5
        box(
          part,
          dark,
          side * 0.063,
          0.113 * Math.cos(a),
          0.113 * Math.sin(a),
          0.022,
          0.205,
          0.038,
        ).rotateX(a + 0.23)
      }
    }
    wheel.add(batch(part))
    frame.add(wheel)
    wheels.push(wheel)
  }
  oval(dark, 0, 0.51, 0, 0.255, 0.31, 0.45)
  oval(body, 0, 0.52, -0.255, 0.306, 0.352, 0.37, 0.32)
  oval(body, 0, 0.83, -0.23, 0.297, 0.21, 0.41, 0.06)
  oval(dark, 0, 0.799, 0.25, 0.244, 0.076, 0.38, 0.17)
  oval(body, 0, 0.878, 0.6, 0.224, 0.105, 0.43, -0.21)
  oval(lamp, 0, 0.922, 0.965, 0.16, 0.026, 0.075, -0.12)
  oval(body, 0, 0.912, -0.713, 0.32, 0.19, 0.31, 0.48)
  oval(visor, 0, 1.082, -0.677, 0.216, 0.141, 0.25, -0.56)
  for (const sign of [-1, 1]) {
    const x = (n) => sign * n
    rod(accent, [x(0.113), 0.35, -0.747], [x(0.113), 1.01, -0.48], 0.036)
    rod(dark, [x(0.119), 0.36, 0.747], [x(0.13), 0.48, 0.02], 0.049)
    rod(trim, [x(0.22), 0.248, 0.16], [x(0.255), 0.45, 0.73], 0.06, 0.083)
    rod(rubber, [x(0.255), 0.45, 0.73], [x(0.256), 0.475, 0.79], 0.067)
    rod(dark, [x(0.28), 0.85, -0.68], [x(0.38), 0.981, -0.39], 0.024)
    rod(body, [x(0.045), 0.897, 0.954], [x(0.179), 0.79, 0.63], 0.031)
    oval(body, x(0.231), 0.653, -0.27, 0.075, 0.175, 0.315, -0.14)
    oval(bright, x(0.221), 0.943, -0.91, 0.088, 0.03, 0.083)
    // Boots on the pegs, knees against the tank, hands on the grips.
    oval(rubber, x(0.216), 0.394, 0.249, 0.088, 0.08, 0.158, -0.22)
    rod(leathers, [x(0.22), 0.41, 0.32], [x(0.298), 0.622, -0.092], 0.087, 0.098)
    oval(body, x(0.296), 0.63, -0.086, 0.107, 0.119, 0.102)
    rod(leathers, [x(0.298), 0.65, -0.09], [x(0.158), 0.94, 0.261], 0.114, 0.135)
    rod(leathers, [x(0.212), 1.26, -0.158], [x(0.355), 0.978, 0.004], 0.118, 0.081)
    oval(body, x(0.233), 1.26, -0.163, 0.108, 0.105, 0.131)
    rod(bright, [x(0.355), 0.978, 0.004], [x(0.354), 0.98, -0.319], 0.08, 0.06)
    oval(dark, x(0.355), 0.98, -0.363, 0.079, 0.078, 0.108)
  }
  oval(leathers, 0, 0.959, 0.255, 0.259, 0.158, 0.21)
  oval(leathers, 0, 1.15, 0.025, 0.283, 0.208, 0.411, 0.59)
  oval(body, 0, 1.236, 0.089, 0.217, 0.154, 0.313, 0.58)
  oval(bright, 0, 1.274, 0.103, 0.064, 0.15, 0.31, 0.58)
  oval(dark, 0, 1.344, -0.252, 0.119, 0.12, 0.16)
  oval(body, 0, 1.49, -0.361, 0.203, 0.224, 0.228, 0.24)
  oval(visor, 0, 1.492, -0.428, 0.208, 0.116, 0.205, 0.23)
  oval(bright, 0, 1.515, -0.352, 0.053, 0.215, 0.23, 0.24)
  batch(shell)
  const shadow = label(64, 128, (c, w, h) => {
    c.filter = 'blur(6px)'
    c.fillStyle = '#000c'
    c.fillRect(11, 12, w - 22, h - 24)
  })
  mesh(
    root,
    new T.PlaneGeometry(1.15, 2.8),
    new T.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false }),
    0,
    0.022,
    0,
  ).rotateX(-Math.PI / 2)
  return {
    root,
    body,
    update(s) {
      frame.rotation.z = -Math.atan2(s[8], 11.8)
      lamp.color.set(0xff1404).multiplyScalar(5 + 15 * s[13])
      wheels[1].rotation.order = 'YXZ'
      wheels[1].rotation.y = -s[6]
      for (const wheel of wheels) wheel.rotation.x = -s[15] / 0.347
    },
  }
}

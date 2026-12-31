import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export function glowMap() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d'),
    fill = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [at, a] of [
    [0, 1],
    [0.13, 0.8],
    [0.34, 0.32],
    [0.65, 0.07],
    [1, 0],
  ])
    fill.addColorStop(at, 'rgba(255,255,255,' + a + ')')
  g.fillStyle = fill
  g.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(c)
}

// Build a hard-surface hull from faceted cross sections. Nose is local -Z.
export function ship(model, color, glow) {
  const root = new T.Group(),
    pieces = new Map(),
    flames = []
  const paint = new T.MeshStandardMaterial({
    color,
    metalness: 0.32,
    roughness: 0.33,
    flatShading: true,
  })
  const dark = new T.MeshStandardMaterial({
    color: 0x24263e,
    metalness: 0.55,
    roughness: 0.34,
    flatShading: true,
  })
  const silver = new T.MeshStandardMaterial({
    color: 0xabb7d5,
    metalness: 0.48,
    roughness: 0.36,
    flatShading: true,
  })
  const glass = new T.MeshStandardMaterial({
    color: 0x101932,
    metalness: 0.36,
    roughness: 0.16,
    flatShading: true,
  })
  const hot = new T.MeshBasicMaterial({ color: 0xf1ffff })
  const trim = new T.MeshBasicMaterial({ color })
  const ion = new T.MeshBasicMaterial({ color: 0x5afaff })
  function add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z)
    const flat = geo.index ? geo.toNonIndexed() : geo
    flat.deleteAttribute('uv')
    flat.computeVertexNormals()
    if (!pieces.has(mat)) pieces.set(mat, [])
    pieces.get(mat).push(flat)
  }
  function hull(mat, sections) {
    const positions = []
    const loops = sections.map(([z, x, y, w, h]) =>
      [
        [-1, 0],
        [-0.65, -1],
        [0.65, -1],
        [1, 0],
        [0.68, 1],
        [-0.68, 1],
      ].map(([u, v]) => [x + w * u, y + h * v, z]),
    )
    for (let i = 1; i < loops.length; i++)
      for (let j = 0; j < 6; j++) {
        const a = loops[i - 1],
          b = loops[i],
          k = (j + 1) % 6
        positions.push(...a[j], ...a[k], ...b[j], ...a[k], ...b[k], ...b[j])
      }
    for (let j = 1; j < 5; j++)
      positions.push(
        ...loops[0][0],
        ...loops[0][j + 1],
        ...loops[0][j],
        ...loops.at(-1)[0],
        ...loops.at(-1)[j],
        ...loops.at(-1)[j + 1],
      )
    add(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(positions, 3)), mat)
  }
  function engine(x, y, z, r) {
    for (const [size, len, d, mat] of [
      [1.24, 0.97, -0.42, dark],
      [1.14, 0.24, -0.13, silver],
      [1.04, 0.22, 0.03, dark],
      [0.88, 0.12, 0.13, ion],
      [0.64, 0.12, 0.15, hot],
    ]) {
      add(new T.CylinderGeometry(size * r, size * r, len, 12), mat, x, y, z + d, Math.PI / 2)
    }
    const sprite = new T.Sprite(
      new T.SpriteMaterial({
        map: glow,
        color: 0x46dbff,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    )
    sprite.position.set(x, y, z + 0.3)
    sprite.scale.setScalar(r * 8)
    root.add(sprite)
    const tail = new T.Mesh(
      new T.ConeGeometry(r * 0.84, 1, 12, 1, true),
      new T.MeshBasicMaterial({
        transparent: true,
        opacity: 0.55,
        color: 0x44cfff,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide,
      }),
    )
    tail.rotation.x = Math.PI / 2
    root.add(tail)
    flames.push({ tail, sprite, x, y, z })
  }
  const nose = [-4.1, -4.9, -3.35][model],
    width = [1.66, 1.33, 1.98][model]
  hull(dark, [
    [nose + 0.2, 0, -0.08, 0.14, 0.06],
    [-1, 0, -0.11, 0.98, 0.38],
    [1.1, 0, -0.14, 1.18, 0.47],
    [2.7, 0, -0.06, 0.75, 0.3],
  ])
  hull(paint, [
    [nose, 0, 0, 0.04, 0.05],
    [-2, 0, 0.07, 0.64, 0.19],
    [-0.2, 0, 0.19, 1, 0.37],
    [1.4, 0, 0.22, 0.91, 0.28],
    [2.45, 0, 0.1, 0.6, 0.17],
  ])
  hull(glass, [
    [-2.25, 0, 0.26, 0.15, 0.045],
    [-0.45, 0, 0.53, 0.6, 0.44],
    [0.5, 0, 0.53, 0.62, 0.47],
    [1.55, 0, 0.39, 0.43, 0.11],
  ])
  hull(silver, [
    [-1.94, 0, 0.37, 0.033, 0.018],
    [-0.43, 0, 0.974, 0.043, 0.01],
    [0.5, 0, 1.01, 0.052, 0.01],
    [1.47, 0, 0.53, 0.045, 0.012],
  ])
  for (const sign of [-1, 1]) {
    const u = sign * width,
      tip = sign * [3.3, 2.65, 3.64][model],
      sweep = [2.9, 3.6, 1.65][model]
    hull(dark, [
      [-1, 0.73 * sign, -0.2, 0.13, 0.1],
      [0.48, u, -0.14, 1.13, 0.21],
      [2, u, -0.04, 0.89, 0.16],
    ])
    hull(paint, [
      [-1.95, sign * 0.67, -0.02, 0.13, 0.07],
      [0.44, u, -0.01, 1.12, 0.2],
      [sweep, tip, 0.24, 0.15, 0.08],
    ])
    hull(trim, [
      [0.46, u + sign * 1.09, 0.002, 0.045, 0.045],
      [sweep, tip + sign * 0.1, 0.27, 0.062, 0.045],
    ])
    hull(paint, [
      [model === 1 ? -3.7 : -2.65, u * 0.85, -0.02, 0.035, 0.04],
      [-0.52, u, 0.08, 0.46, 0.27],
      [1.62, u, 0.17, 0.57, 0.55],
      [2.55, u, 0.16, 0.47, 0.37],
    ])
    hull(dark, [
      [-1.95, u * 0.9, 0.14, 0.021, 0.015],
      [-0.5, u, 0.36, 0.13, 0.02],
      [1.69, u, 0.74, 0.18, 0.035],
      [2.44, u, 0.58, 0.1, 0.02],
    ])
    for (let j = 0; j < 4; j++)
      add(new T.BoxGeometry(0.53, 0.065, 0.105), silver, u, 0.74 - j * 0.043, 1.62 - j * 0.244, -0.16)
    hull(dark, [
      [0.34, u, 0.5, 0.13, 0.07],
      [2.1, u + sign * 0.32, 0.9, 0.12, 0.78],
      [2.75, u + sign * 0.44, 1.32, 0.065, 0.42],
    ])
    hull(trim, [
      [1.86, u + sign * 0.29, 1.53, 0.058, 0.052],
      [2.08, u + sign * 0.32, 1.68, 0.085, 0.06],
      [2.79, u + sign * 0.44, 1.74, 0.067, 0.046],
    ])
    add(new T.BoxGeometry(0.35, 0.105, 0.12), hot, u, 0.03, model === 1 ? -3.16 : -2.14)
    engine(u, 0.07, 2.71, model === 1 ? 0.4 : 0.47)
    add(new T.BoxGeometry(0.47, 0.14, 0.14), trim, 0.47 * sign, 0.15, 2.69)
  }
  if (model === 1) engine(0, -0.03, 2.93, 0.49)
  else
    for (let j = 0; j < 5; j++)
      add(
        new T.BoxGeometry(0.73, 0.065, 0.095),
        j === 4 ? trim : silver,
        0,
        0.51 - j * 0.044,
        1.6 + j * 0.194,
      )
  for (const [mat, geos] of pieces) root.add(new T.Mesh(mergeGeometries(geos), mat))
  const shield = new T.Mesh(
    new T.IcosahedronGeometry(4.22, 1),
    new T.MeshBasicMaterial({
      color: 0x77efff,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  )
  shield.scale.y = 0.55
  root.add(shield)
  const shadow = new T.Mesh(
    new T.PlaneGeometry(13, 15),
    new T.MeshBasicMaterial({ map: glow, color: 0x00000b, transparent: true, depthWrite: false }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = -1.22
  root.add(shadow)
  function power(speed, boost, protectedNow, time) {
    shield.visible = protectedNow
    for (const { tail, sprite, x, y, z } of flames) {
      const len = (0.46 + speed * 0.013 + boost * 3.6) * (1 + 0.08 * Math.sin(time * 48 + x))
      tail.position.set(x, y, z + 0.17 + len / 2)
      tail.scale.y = len
      sprite.material.opacity = 0.79 + boost * 0.21
      tail.material.opacity = 0.29 + 0.48 * boost
    }
  }
  return { root, power, shadow }
}

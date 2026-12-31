import { jungle } from './jungle.mjs'
import { foliageGeometry, needles } from './foliage.mjs'
import * as T from 'three'
import { vec, paint, light, mesh, box, line, grid, batch, label } from './mesh.mjs'
import { road, sample, length } from '@deshi/game/afterglow/circuit.mjs'

export function buildCoast(scene, maps, course) {
  const forest = course === 'jungle',
    snow = course === 'summit',
    city = course === 'harbor'
  let seed = 467
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const steel = paint(0x8c8d8b, 0.37, 0.72),
    dark = paint(0x24232b, 0.43, 0.51),
    white = paint(0xe1dfce),
    red = paint(0xb52911)
  const lamp = light(0xffbf69, 5),
    gold = paint(0xff890c, 0.34, 0.25)
  const total = Math.ceil(length / 1.9)
  const frames = Array.from({ length: total + 1 }, (_, j) => road((j * length) / total))
  function strip(m, lo, hi, y = 0, y2 = y, scale = 7) {
    const geo = grid(
      1,
      total,
      (x, t, i, j) => frames[j].point(x ? hi : lo, x ? y2 : y).toArray(),
      (x, t) => [(x * (hi - lo)) / scale, t * Math.round(length / scale)],
    )
    const o = mesh(scene, geo, m)
    o.receiveShadow = true
    m.side = T.DoubleSide
    return o
  }
  // Surface detail stays in world metres as the road pitches and banks.
  const roadMat = paint(city ? 0x565772 : 0x929297, city ? 0.29 : 0.51, 0.09, {
    map: maps.asphalt,
    normalMap: maps.normal,
    normalScale: new T.Vector2(0.36, 0.36),
    roughnessMap: maps.asphalt,
  })
  roadMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      float track=abs(vMapUv.x*6.-6.25);
      float wear=exp(-pow(abs(track-2.3)*1.12,2.))+exp(-pow(abs(track-4.18)*1.12,2.));
      float roughnessFactor=.46+texture2D(map,vMapUv).g*.41-.055*wear;
      diffuseColor.rgb*=1.-.32*wear+.19*sin(track*42.)*sin(track*17.)*wear;
    `,
    )
  }
  strip(roadMat, -6.25, 6.25, 0, 0, 6)
  const dirt = paint(snow ? 0xffffff : 0x9a8880, 0.93, 0, { map: maps.rock })
  const curbs = label(32, 256, (c, w, h) => {
    c.fillStyle = forest ? '#008070' : '#c13521'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#e5dfcf'
    c.fillRect(0, 0, w, h / 2)
    c.fillStyle = '#29242450'
    for (let y = 0; y < h; y += 8) c.fillRect(0, y, w, 1)
  })
  curbs.wrapS = curbs.wrapT = T.RepeatWrapping
  const curb = paint(0xffffff, 0.52, 0, { map: curbs })
  const lineMat = paint(0xf6ebd2, 0.55, 0, { map: maps.asphalt })
  lineMat.color.multiplyScalar(2.5)
  const asphaltLine = paint(0xf7b949, 0.68)
  const instances = new Map()
  const cube = new T.BoxGeometry(1, 1, 1)
  const post = new T.CylinderGeometry(0.5, 0.5, 1, 7)
  const tmp = new T.Object3D()
  function add(geo, m, p, x, y, z, q, shade = true) {
    let set = instances.get(m)
    if (!set) instances.set(m, (set = new Map()))
    if (!set.has(geo)) set.set(geo, { data: [], shade })
    tmp.position.copy(p)
    tmp.scale.set(x, y, z)
    tmp.quaternion.copy(q)
    tmp.updateMatrix()
    set.get(geo).data.push(tmp.matrix.clone())
  }
  function rotation(f) {
    return new T.Quaternion().setFromRotationMatrix(
      new T.Matrix4().makeBasis(f.right, f.up, f.forward.clone().negate()),
    )
  }
  const short = paint(0x32343a),
    concrete = paint(0x8b8780, 0.91, 0, { map: maps.rock })
  const chevron = label(256, 160, (c, w, h) => {
    c.fillStyle = '#ffe495'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#171822'
    for (let j = -15; j < 270; j += 116) {
      c.beginPath()
      for (const [x, y] of [
        [j, 0],
        [j + 56, 0],
        [j + 120, 80],
        [j + 56, h],
        [j, h],
        [j + 64, 80],
      ])
        c.lineTo(x, y)
      c.fill()
    }
  })
  const sign = paint(0xffffff, 0.48, 0.05, {
    map: chevron,
    emissive: 0xffe5ab,
    emissiveMap: chevron,
    emissiveIntensity: 0.4,
    side: T.DoubleSide,
  })
  const signPlane = new T.PlaneGeometry(1, 1)
  const pineGeo = !forest && foliageGeometry()
  const pineColors = !forest && [
    needles(22, 0x858a71),
    needles(107, 0xa2b899),
    needles(612, 0x748387),
  ]
  const stone = new T.DodecahedronGeometry(0.55, 1)
  const verts = stone.attributes.position
  for (let i = 0; i < verts.count; i++) {
    const x = verts.getX(i),
      y = verts.getY(i),
      z = verts.getZ(i)
    const scale = 0.94 + 0.13 * Math.sin(25 * x + 3 * y) * Math.cos(15 * z - 21 * y)
    verts.setXYZ(i, x * scale + y * 0.24, y * scale, z * scale)
  }
  stone.computeVertexNormals()
  const cliff = paint(0xa4a29e, 0.9, 0, { map: maps.rock })
  const bark = paint(0x493326)
  const edgeLamp = light(city ? 0x43eaff : 0xffc764, 2.5)
  const neon = [light(0x17d6ff, 3.5), light(0xff2181, 3.2)]
  const tower = paint(0x11122a, 0.33, 0.46)
  const windowMat = light(0xf0acff, 1.7)
  if (city) {
    for (let i = 0; i < 118; i++) {
      const angle = (i * Math.PI * 2) / 118,
        radius = 714 + rand() * 110
      const h = 33 + rand() * 134
      const center = vec(395 + Math.cos(angle) * radius, h / 2, -93 + Math.sin(angle) * radius)
      const q = new T.Quaternion().setFromAxisAngle(vec(0, 1, 0), -angle)
      const w = 21 + rand() * 16,
        d = 19 + rand() * 15
      add(cube, tower, center, w, h, d, q, false)
      add(cube, neon[i % 2], center.clone().setY(h), w + 1, 1.1, d + 1, q, false)
      for (let floor = 8; floor < h - 2; floor += 4.2) {
        const pos = vec(-w / 2 - 0.1, floor - h / 2, 0)
          .applyQuaternion(q)
          .add(center)
        add(cube, rand() > 0.4 ? windowMat : neon[i % 2], pos, 0.25, 0.64, d * rand(), q, false)
      }
    }
  }
  for (const side of [-1, 1]) {
    const band = (m, a, b, y = 0, h = y) =>
      side === 1 ? strip(m, a, b, y, h) : strip(m, -b, -a, h, y)
    if (city) {
      band(neon[side === 1 ? 0 : 1], 7.97, 8.03, 0.73, 0.83)
      band(neon[side === 1 ? 1 : 0], 6.55, 6.67, 0.061)
    }
    band(dirt, 6.25, 8.7, -0.009)
    band(lineMat, 5.695, 5.843, 0.011)
    band(curb, 5.99, 6.54, 0.013, 0.051)
    band(asphaltLine, 0.078, 0.142, 0.008)
    band(steel, 8.06, 8.18, 0.79)
    band(steel, 8.06, 8.06, 0.45, 0.803)
    band(dark, 8.054, 8.054, 0.58, 0.62)
    band(short, 8.14, 8.65, -0.87, 0)
    // Rock shelves fall to the sea outside the loop, and rise into hills inland.
    if (!forest) {
      const ground = grid(
        22,
        total,
        (u, f, i, j) => {
          const t = Math.min(1, i / 18)
          const d = f * length
          const bridge = snow
            ? 0
            : Math.min(1, Math.max(0, Math.min((d - 18) / 67, (360 - d) / 101)))
          const h =
            side > 0
              ? Math.sin(d * 0.013) * 9 + 15 + 4 * Math.cos(d * 0.042)
              : snow
                ? 13 + 10 * Math.sin(d * 0.023)
                : -29 + Math.sin(d * 0.017) * 7
          const y =
            t === 0
              ? -0.18
              : h * t +
                ((rand() - 0.54) * 1.48 + Math.cos(d * 0.14 + t * 8) * 2.4) * Math.min(1, t * 4) -
                bridge * (29 + 23 * t)
          const shelf = Math.max(0, i - 18)
          const x = 8.36 + t * 58 + shelf * (11 + 3 * Math.sin(34 * f) + rand() * 2)
          const coast = side > 0 ? -shelf * 16 : -shelf * 11
          return frames[j].point(side * x, y + coast).toArray()
        },
        (t, f) => [t * 5, (f * length) / 12],
      )
      const terrain = mesh(
        scene,
        ground,
        paint(snow ? 0xe2f3ff : side > 0 ? 0x736856 : 0x888078, 0.94, 0, {
          map: snow ? null : maps.rock,
          side: T.DoubleSide,
        }),
      )
      terrain.visible = !city
      terrain.receiveShadow = true
    }
    for (let i = 0; i < length; i += 3.75) {
      const f = road(i),
        q = rotation(f)
      const place = (m, x, y, w, h, d) => add(cube, m, f.point(side * x, y), w, h, d, q)
      place(steel, 8.22, 0.422, 0.135, 0.89, 0.125)
      if (i % 15 === 0) {
        place(dark, 8.18, 0.934, 0.125, 0.314, 0.16)
        place(edgeLamp, 8.18, 0.997, 0.139, 0.099, 0.177)
      }
      if (Math.abs(sample(i).k) > 0.008 && sample(i).k * side < 0 && i % 15 === 0) {
        place(dark, 8.36, 1.39, 0.081, 1.46, 0.081)
        const turn = q
          .clone()
          .multiply(
            new T.Quaternion().setFromAxisAngle(vec(0, 1, 0), -side * 0.56 + (side === 1 ? Math.PI : 0)),
          )
        add(signPlane, sign, f.point(side * 8.36, 1.72), 1.75, 1.07, 1, turn, false)
      }
      if (forest) continue
      if (city) {
        if (i % 30 === 0) {
          const led = neon[(i / 30) % 2]
          place(tower, 9, 2.6, 1.1, 13, 1.4)
          place(led, 8.37, 5.2, 0.13, 7.4, 0.34)
          place(led, 6.8, 8.6, 4.7, 0.17, 0.28)
          if (side === 1 && i % 90 === 0) place(led, 0, 8.6, 17, 0.17, 0.26)
          place(tower, 8, -10, 1.6, 22, 1.9)
        }
        continue
      }
      if (!snow && i > 32 && i < 308) continue
      if (i % 30 === 0 && (side > 0 || i > length - 150)) {
        place(dark, 8.65, 4.61, 0.122, 9.4, 0.122)
        place(steel, 7.51, 9.24, 2.37, 0.091, 0.12)
        place(dark, 6.49, 9.19, 0.99, 0.121, 0.357)
        place(lamp, 6.49, 9.114, 0.854, 0.042, 0.278)
      }
      if (side === 1 && rand() < 0.58) {
        const r = 4 + rand() * 9,
          x = 14 + rand() * 14
        add(stone, cliff, f.point(x, 1), r, 3 + rand() * 14, r * 1.21, q)
      }
      const dense = snow || side === 1 || (Math.sin(i * 0.022) > 0.41 && i > 380)
      if (dense && rand() < 0.7) {
        const height = 7 + rand() * 12,
          x = side * (11 + rand() * 19)
        const base = f.point(x, side === 1 ? 1 : -4)
        const upright = new T.Quaternion().setFromAxisAngle(vec(0, 1, 0), rand() * 6)
        add(post, bark, base.clone().add(vec(0, 1, 0)), 0.39, height, 0.39, upright)
        const trees = pineColors[Math.floor(rand() * pineColors.length)]
        add(
          pineGeo,
          trees,
          base.clone().add(vec(0, height * 0.41, 0)),
          height * 0.51,
          height * 1.13,
          height * 0.51,
          upright,
        )
        for (let n = 0; n < 3; n++) {
          const w = 1.2 + rand() * 3.3
          add(
            pineGeo,
            trees,
            f.point(side * (10 + rand() * 3), w * 0.42 - 1),
            w * 1.35,
            w,
            w * 1.35,
            upright,
          )
        }
      }
    }
  }

  // A steel suspension span forms the longest straight.
  if (!city && !snow && !forest) {
    const bridge = new T.Group()
    box(bridge, dark, 0, 17.14, -168, 17.33, 1.55, 306)
    for (const x of [-9.33, 9.33]) {
      for (const z of [-79, -259]) {
        box(bridge, red, x, 26, z, 2.46, 68, 3.34)
        box(bridge, red, x, 26, z, 2.94, 68, 2.48)
        box(bridge, concrete, x, 1, z, 7.1, 10, 8.1)
        for (const dy of [20, 35, 47, 58]) {
          box(bridge, red, x, dy, z, 3.17, 0.84, 3.66)
        }
        box(bridge, lamp, x, 60.35, z, 0.48, 0.62, 0.48)
        for (const dz of [-1.699, 1.699]) box(bridge, red, x, 40, z + dz, 1.4, 38, 0.24)
      }
      for (let i = 0; i < 3; i++) {
        const start = [-8, 79, 259][i],
          end = [79, 259, 346][i]
        function cable(t) {
          return i === 1 ? 58.5 - 129 * t * (1 - t) : 19.7 + 38.8 * (i === 0 ? t * t : (1 - t) ** 2)
        }
        line(
          bridge,
          red,
          Array.from({ length: 25 }, (_, j) => [x, cable(j / 24), -start - ((end - start) * j) / 24]),
          0.274,
          64,
        )
        for (let j = start + 5; j < end - 2; j += 5) {
          const h = cable((j - start) / (end - start)) - 17
          box(bridge, red, x, 17 + h / 2, -j, 0.076, h, 0.076)
          box(bridge, red, x * 0.925, 17.85, -j, 1.74, 0.47, 0.45)
        }
      }
    }
    for (const z of [-79, -259]) {
      for (const y of [32, 43, 55]) {
        box(bridge, red, 0, y, z, 18.5, 2.13, 2.12)
        for (const d of [-1, 1]) box(bridge, red, 0, y + d, z, 19, 0.24, 2.59)
        for (let i = -7; i <= 7; i += 2) box(bridge, red, i, y, z, 0.21, 1.97, 2.31)
      }
    }
    scene.add(batch(bridge))
  }
  const checker = label(512, 64, (c, w, h) => {
    for (let x = 0; x < 32; x++)
      for (let y = 0; y < 4; y++) {
        c.fillStyle = (x + y) % 2 ? '#252830' : '#f1eee4'
        c.fillRect(x * 16, y * 16, 16, 16)
      }
  })
  const finish = mesh(
    scene,
    new T.PlaneGeometry(12, 1.5),
    paint(0xffffff, 0.5, 0.01, { map: checker }),
    0,
    18.018,
    0,
  )
  finish.rotateX(-Math.PI / 2)
  const banner = label(1536, 192, (c, w, h) => {
    c.fillStyle = '#10141c'
    c.fillRect(0, 0, w, h)
    c.textAlign = 'center'
    c.fillStyle = '#fff4e6'
    c.font = 'italic 900 126px sans-serif'
    c.fillText('AFTERGLOW', w / 2, 142)
    for (const x of [42, w - 353])
      for (let j = 0; j < 5; j++) {
        c.fillStyle = ['#f8502a', '#ff7122', '#ff9839', '#ffbc44', '#ffdb73'][j]
        c.beginPath()
        c.moveTo(x + j * 55, 161)
        c.lineTo(x + j * 55 + 68, 31)
        c.lineTo(x + j * 55 + 109, 31)
        c.lineTo(x + j * 55 + 41, 161)
        c.fill()
      }
  })
  const graphic = paint(0xffffff, 0.48, 0.02, {
    map: banner,
    emissive: 0xffffff,
    emissiveMap: banner,
    emissiveIntensity: 0.38,
  })
  for (const s of forest ? [0] : [0, length * 0.31, length * 0.67]) {
    const f = road(s),
      q = rotation(f)
    for (const side of [-1, 1]) {
      add(cube, dark, f.point(side * 8.68, 3.9), 0.62, 8.1, 0.68, q)
      add(cube, gold, f.point(side * 8.68, 3.9), 0.67, 4.8, 0.72, q)
    }
    add(cube, dark, f.point(0, 7.09), 17.91, 1.96, 1.04, q)
    add(signPlane, graphic, f.point(0, 7.09).addScaledVector(f.forward, -0.53), 15.33, 1.9, 1, q)
  }
  for (const [m, set] of instances)
    for (const [geo, { data, shade }] of set) {
      const inst = new T.InstancedMesh(geo, m, data.length)
      data.forEach((matrix, i) => inst.setMatrixAt(i, matrix))
      inst.castShadow = shade
      inst.receiveShadow = true
      scene.add(inst)
    }

  if (forest) return jungle(scene, maps, rand, rotation)

  // Distant ridges built at several depths for aerial perspective.
  for (let layer = 0; layer < (city ? 0 : 3); layer++) {
    const radius = 954 + layer * 345
    const count = 512
    const heights = Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2
      return (
        (95 +
          layer * 72 +
          44 * Math.sin(5 * a + layer * 9) +
          38 * Math.cos(13 * a + layer) +
          14 * Math.sin(38 * a) +
          7 * Math.sin(83 * a) +
          rand() * 10) *
        (snow ? 2.5 : 0.3 + 0.7 * Math.min(1, Math.abs(Math.sin(a + 0.46)) * 3))
      )
    })
    const geometry = grid(count, 9, (t, y, i) => {
      const a = t * 2 * Math.PI,
        r = radius + y * 172 + rand() * 7
      return [320 + r * Math.sin(a), -15 + heights[i % count] * y + rand() * 5, -180 - r * Math.cos(a)]
    })
    mesh(
      scene,
      geometry,
      paint(snow ? 0xbfd8fa : 0x393642, 0.9, 0, { flatShading: true, side: T.DoubleSide }),
    )
  }
}

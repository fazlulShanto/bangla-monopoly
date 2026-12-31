import * as T from 'three'
import { label, paint } from './mesh.mjs'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Three interlocking branch planes. Draw individual needle sprays once per tree family.
export function needles(seed, shade) {
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const map = label(512, 1024, (c) => {
    c.fillStyle = '#473833'
    c.fillRect(249, 100, 14, 925)
    for (let i = 0; i < 194; i++) {
      const y = 805 - i * 4.05 + random() * 14
      const side = i % 2 ? 1 : -1
      const w = (0.38 + random() * 0.66) * (Math.pow(y / 805, 0.73) * 211 + 9)
      const slope = (random() - 0.34) * 0.43 + (0.22 * y) / 805
      c.strokeStyle = '#41382a'
      c.lineWidth = 2.5
      c.beginPath()
      c.moveTo(256, y)
      c.lineTo(256 + side * w, y + w * slope)
      c.stroke()
      const n = Math.ceil(w * 0.38)
      for (let j = 0; j < n; j++) {
        const f = j / n
        const x = 256 + side * f * w,
          py = y + f * w * slope
        const tone = random() * (0.44 + f * 0.56)
        c.fillStyle =
          'rgb(' + [36 + 64 * tone, 49 + 65 * tone, 35 + 43 * tone].map(Math.floor).join(',') + ')'
        const reach = (0.5 + random()) * (0.62 - f * 0.25) * Math.min(42, 12 + w * 0.22)
        for (let k = 0; k < 6; k++) {
          const end = x + side * reach * random() * 1.6
          const tip = py + reach * (random() * 2.38 - 1.08) - 4
          c.beginPath()
          c.moveTo(x, py + 5)
          c.lineTo(end, tip)
          c.lineTo(x, py - 5)
          c.fill()
        }
      }
    }
  })
  map.anisotropy = 2
  return paint(shade, 0.92, 0, {
    map,
    alphaTest: 0.49,
    side: T.DoubleSide,
    emissive: 0x14221c,
    emissiveIntensity: 0.55,
  })
}
export function foliageGeometry() {
  return mergeGeometries([0, 1, 2].map((i) => new T.PlaneGeometry(1, 1).rotateY((i * Math.PI) / 3)))
}

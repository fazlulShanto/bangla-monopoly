import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export const vec = (...p) => new T.Vector3(...p)
export const paint = (color, roughness = 0.6, metalness = 0.05, extra = {}) =>
  new T.MeshStandardMaterial({ color, roughness, metalness, ...extra })
export const light = (color, gain = 1) =>
  new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(gain) })
export function mesh(parent, geo, material, x = 0, y = 0, z = 0) {
  const obj = new T.Mesh(geo, material)
  obj.position.set(x, y, z)
  parent.add(obj)
  return obj
}
export function box(g, m, x, y, z, w, h, d, r = 0) {
  return mesh(g, r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d), m, x, y, z)
}
export function line(g, m, pts, r, segs = 16) {
  const curve = new T.CatmullRomCurve3(pts.map((p) => (Array.isArray(p) ? vec(...p) : p)))
  return mesh(g, new T.TubeGeometry(curve, segs, r, 6, false), m)
}
// Mesh a sampled grid with a continuous normal field.
export function grid(nx, ny, point, uv) {
  const vertices = [],
    tex = [],
    indices = []
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const x = i / nx,
        y = j / ny
      vertices.push(...point(x, y, i, j))
      tex.push(...(uv ? uv(x, y, i, j) : [x, y]))
      const k = i + j * (nx + 1)
      if (i < nx && j < ny) indices.push(k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1)
    }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(tex, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}
export function surface(g, m, ...args) {
  m.side = T.DoubleSide
  return mesh(g, grid(...args), m)
}
// Bake static parts so each material needs only one draw per group.
export function batch(group, cast = true) {
  const sets = new Map()
  for (const o of group.children) {
    o.updateMatrix()
    if (!sets.has(o.material)) sets.set(o.material, [])
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry
    geo.applyMatrix4(o.matrix)
    sets.get(o.material).push(geo)
  }
  group.clear()
  for (const [m, list] of sets) {
    const o = mesh(group, mergeGeometries(list), m)
    o.castShadow = cast
    o.receiveShadow = true
  }
  return group
}
export function label(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}
export function disposeScene(scene, keep = []) {
  const resources = new Set()
  scene.traverse((o) => {
    if (o.isInstancedMesh) resources.add(o)
    if (o.geometry) resources.add(o.geometry)
    if (o.shadow) resources.add(o.shadow)
    if (o.material) {
      for (const m of [o.material].flat()) {
        resources.add(m)
        for (const t of Object.values(m)) if (t?.isTexture) resources.add(t)
      }
    }
  })
  for (const r of resources) if (!keep.includes(r)) r.dispose()
}

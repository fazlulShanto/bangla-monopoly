import * as T from 'three'
import { world } from './world.mjs'
import { ship, glowMap } from './ship.mjs'
import { colors, tracks } from '@deshi/game/skybreak/simulation.ts'

function dispose(root) {
  root.traverse((o) => {
    if (o.isInstancedMesh) o.dispose()
    if (!o.isSprite) o.geometry?.dispose()
    o.material?.map?.dispose()
    o.material?.dispose()
  })
}
export function view(canvas) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  const camera = new T.PerspectiveCamera(68, 1, 0.18, 2800)
  let scene, env, ships, course, setup, poses, preview
  const resize = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7, Math.sqrt(2600000 / (w * h))))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.clearViewOffset()
    if (preview)
      camera.setViewOffset(w, h, w < 700 ? 0 : -0.19 * w, w < 700 ? 0.235 * h : -0.061 * h, w, h)
    camera.updateProjectionMatrix()
  }
  window.addEventListener('resize', resize)
  function prepare(index, models, showcase = false, seat = 0) {
    const id = [index, showcase, seat, ...models].join('/')
    if (id === setup) return
    setup = id
    preview = showcase
    if (course !== index) {
      if (scene) dispose(scene)
      scene = new T.Scene()
      env = world(scene, tracks[index], index)
      course = index
    } else
      for (const craft of ships) {
        scene.remove(craft.root)
        dispose(craft.root)
      }
    const glow = glowMap()
    ships = models.map((m, i) => {
      const craft = ship(m, colors[preview ? seat : i], glow)
      scene.add(craft.root)
      return craft
    })
    poses = []
    resize()
  }
  function draw(race, seat, t, dt, angle) {
    const narrow = camera.aspect < 1.04
    if (preview) {
      const { pos, rot, normal } = env.pose(-62, 0, 1.74)
      const craft = ships[0]
      craft.root.position.copy(pos).addScaledVector(normal, 0.18 * Math.sin(t * 1.85))
      craft.root.quaternion.copy(rot)
      craft.root.rotateZ(0.13 + 0.04 * Math.sin(t))
      craft.root.rotateY(0.31 + 0.08 * Math.sin(t * 0.53))
      craft.power(39, 0.12, false, t)
      const zoom = narrow ? Math.max(1, 1.12 / camera.aspect) : Math.max(1, 1.54 / camera.aspect)
      camera.position
        .copy(new T.Vector3(-7, 4.1, 9.6).multiplyScalar(zoom).applyQuaternion(rot))
        .add(pos)
      camera.up.copy(normal).lerp(new T.Vector3(0, 1, 0), 0.47)
      camera.lookAt(pos)
      camera.fov = 46
    } else {
      for (const [i, state] of race.ships.entries()) {
        const craft = ships[i]
        const last = (poses[i] ??= [state[0], state[1], state[9]])
        const gain = 1 - Math.exp(-dt * 22)
        last[0] += Math.abs(state[0] - last[0]) > 30 ? state[0] - last[0] : (state[0] - last[0]) * gain
        last[1] += (state[1] - last[1]) * gain
        last[2] += (state[9] - last[2]) * gain
        const wave = 0.09 * Math.sin(t * 5 + i)
        const { pos, rot } = env.pose(last[0], last[1], 1.34 + wave)
        craft.root.position.copy(pos)
        craft.root.quaternion.copy(rot)
        craft.root.rotateY(-last[2] * 0.22)
        craft.root.rotateZ(-last[2] * 0.69)
        // A trailing pilot should never pass between the chase camera and its ship.
        const delta =
          race.track.wrap(state[0] - race.ships[seat][0] + race.track.length / 2) - race.track.length / 2
        craft.root.visible = i === seat ? angle !== 2 : !race.finish[i] && delta > -5.5
        craft.shadow.visible = Math.abs(last[2]) < 0.24
        craft.shadow.position.y = -1.21 - wave
        craft.power(state[2], state[11], state[6] > 0, t)
      }
      const [d, x, bank] = poses[seat],
        s = race.ships[seat]
      const far = angle === 1 || narrow
      const height = angle === 2 ? 2.15 : far ? 7.2 : 5.1
      const back = angle === 2 ? 0 : far ? (narrow ? 18 : 14) : 10.9
      const here = env.pose(d - back, x * 0.91, height)
      const aim = env.pose(d + 25, x * 0.78, angle === 2 ? 2.1 : 1.25)
      camera.position.copy(here.pos)
      camera.up
        .copy(here.normal)
        .lerp(new T.Vector3(0, 1, 0), 0.31)
        .normalize()
      camera.lookAt(aim.pos)
      camera.rotateZ(-bank * 0.059)
      camera.fov = 68 + s[2] * 0.042 + s[11] * 6
    }
    camera.updateProjectionMatrix()
    env.update(camera, t, preview)
    renderer.render(scene, camera)
  }
  return { prepare, draw }
}

import * as T from 'three'
import { vec, mesh, paint, box, batch, light, label } from './mesh.mjs'
import { gates, gateLocation, NITRO, FLASH, STUN, targetAhead } from '@deshi/game/afterglow/powers.mjs'
import { road, length } from '@deshi/game/afterglow/circuit.mjs'

const glow = (color, power = 2) =>
  new T.MeshBasicMaterial({
    color: new T.Color(color).multiplyScalar(power),
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
function pickup(nitro) {
  const group = new T.Group(),
    model = new T.Group()
  const rim = light(nitro ? 0x1edbff : 0xff4468, 3.5)
  const chrome = paint(0xbad5e7, 0.23, 0.78),
    core = paint(0x092344, 0.24, 0.54)
  if (nitro) {
    const tank = paint(0x0071cd, 0.24, 0.6, { emissive: 0x003692 })
    mesh(model, new T.CapsuleGeometry(0.325, 0.62, 6, 18), tank)
    for (const y of [-0.355, 0.355]) {
      mesh(model, new T.CylinderGeometry(0.342, 0.342, 0.116, 20), chrome, 0, y)
      mesh(model, new T.CylinderGeometry(0.345, 0.345, 0.055, 20), rim, 0, y * 0.81)
    }
    mesh(model, new T.CylinderGeometry(0.119, 0.137, 0.215, 12), chrome, 0, 0.671)
    box(model, core, 0, 0.81, 0, 0.403, 0.11, 0.153, 0.036)
    box(model, rim, 0, 0.835, 0, 0.29, 0.076, 0.16, 0.025)
    const bolt = new T.Shape()
    bolt.moveTo(0.108, 0.244)
    bolt.lineTo(-0.137, -0.015)
    bolt.lineTo(-0.022, -0.015)
    bolt.lineTo(-0.106, -0.245)
    bolt.lineTo(0.137, 0.034)
    bolt.lineTo(0.035, 0.034)
    bolt.closePath()
    for (let j = 0; j < 4; j++) {
      const a = (j * Math.PI) / 2
      mesh(
        model,
        new T.ShapeGeometry(bolt),
        light(0xeeffff, 4),
        0.327 * Math.sin(a),
        0,
        0.327 * Math.cos(a),
      ).rotateY(a)
    }
  } else {
    const shell = paint(0x6d112c, 0.2, 0.55, { emissive: 0x510516 })
    mesh(model, new T.IcosahedronGeometry(0.43, 1), shell)
    for (let j = 0; j < 3; j++)
      mesh(model, new T.TorusGeometry(0.53, 0.036, 7, 32), rim).rotateY((j * Math.PI) / 3)
    mesh(model, new T.TorusGeometry(0.63, 0.05, 8, 4), chrome).rotateZ(Math.PI / 4)
    for (const z of [-0.386, 0.386])
      mesh(model, new T.SphereGeometry(0.182, 12, 8), light(0xffccae, 4), 0, 0, z)
  }
  group.add(batch(model, false))
  const ring = mesh(group, new T.RingGeometry(0.67, 0.76, 36), rim, 0, 0.05, 0)
  ring.rotateX(-Math.PI / 2)
  const texture = label(96, 96, (c) => {
    const g = c.createRadialGradient(48, 48, 0, 48, 48, 48)
    g.addColorStop(0, '#fff')
    g.addColorStop(1, '#fff0')
    c.fillStyle = g
    c.fillRect(0, 0, 96, 96)
  })
  const mat = glow(nitro ? 0x06c9ff : 0xff1740, 1.7)
  mat.map = texture
  mesh(group, new T.PlaneGeometry(2.78, 2.78), mat, 0, 0.04, 0).rotateX(-Math.PI / 2)
  return group
}
export function trackEffects(scene, cars) {
  const slots = [true, false].map((nitro) => {
    const first = pickup(nitro)
    return Array.from({ length: 6 }, () => {
      const item = first.clone()
      scene.add(item)
      return item
    })
  })
  const axes = new T.Matrix4()
  // Pool the nearest three rows. No per-frame texture or mesh creation.
  function draw(player, now, enabled) {
    const count = [0, 0]
    if (enabled)
      for (let j = 0; j < 3; j++) {
        const index = player.power.next + j
        const gate = gates[index % gates.length]
        const at = gateLocation(index, length)
        if (at >= length * 2 || at - player.state[0] > 145) break
        const axis = road(at)
        axes.makeBasis(axis.right, axis.up, axis.forward.clone().negate())
        for (const slot of gate.slots) {
          const type = slot.kind === NITRO ? 0 : 1
          const o = slots[type][count[type]++]
          o.visible = true
          o.position.copy(axis.point(slot.x))
          o.quaternion.setFromRotationMatrix(axes)
          o.children[0].position.y = 1.34 + 0.116 * Math.sin(now * 3.8 + slot.x)
          o.children[0].scale.setScalar(
            1 + Math.min(0.62, Math.max(0, (at - player.state[0] - 10) / 72)),
          )
          o.children[0].rotation.y = now * 1.75 + slot.x
          o.children[0].rotation.z = 0.15 * Math.cos(now * 2)
        }
      }
    for (let i = 0; i < 2; i++)
      for (let n = count[i]; n < slots[i].length; n++) slots[i][n].visible = false
  }
  const marker = mesh(scene, new T.TorusGeometry(0.41, 0.042, 6, 4), light(0xff3059, 3.2))
  const bursts = cars.map(() => {
    const arc = mesh(scene, new T.TorusGeometry(1, 0.024, 6, 52), glow(0xff2858, 4))
    const beam = mesh(scene, new T.CylinderGeometry(0.046, 0.046, 1, 7), glow(0xff4765, 5))
    return { arc, beam }
  })
  return (player, now, enabled, camera) => {
    draw(player, now, enabled)
    const target = enabled && player.power.pulse ? targetAhead(cars, player) : null
    marker.visible = !!target
    if (target) {
      marker.position.copy(
        road(target.state[0]).point(target.state[1], target.air[0] + (target.bike ? 1.86 : 1.98)),
      )
      marker.quaternion.copy(camera.quaternion)
      marker.scale.setScalar(0.63 + 0.08 * Math.sin(now * 9))
    }
    for (const [i, { arc, beam }] of bursts.entries()) {
      const car = cars[i]
      const power = car?.power
      arc.visible = !!power?.stun
      beam.visible = !!power?.flash && power.flash > FLASH - 32
      if (arc.visible) {
        const axis = road(car.state[0])
        arc.position.copy(axis.point(car.state[1], car.air[0] + 0.45))
        arc.quaternion.setFromUnitVectors(vec(0, 0, 1), axis.up)
        const f = (STUN - power.stun) / STUN
        arc.scale.setScalar(1.2 + 6 * ((f * 3) % 1))
        arc.material.opacity = 1 - ((f * 3) % 1)
      }
      if (beam.visible) {
        const victim = cars[power.victim]
        const a = road(car.state[0]).point(car.state[1], car.air[0] + 1.12)
        const b = road(victim.state[0]).point(victim.state[1], victim.air[0] + 0.94)
        beam.position.copy(a).lerp(b, 0.5)
        beam.scale.y = a.distanceTo(b)
        beam.quaternion.setFromUnitVectors(vec(0, 1, 0), b.sub(a).normalize())
        beam.material.opacity = (power.flash - FLASH + 32) / 32
      }
    }
  }
}

export function vehicleEffects(model, bike) {
  const jets = new T.Group()
  ;(model.frame ?? model.root).add(jets)
  const flame = new T.ShaderMaterial({
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader:
      'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:
      'varying vec2 v; void main(){float t=1.-v.y;gl_FragColor=vec4(mix(vec3(.01,.23,2.),vec3(.4,2.,4.),t*t),t*.74);}',
  })
  for (const x of bike ? [-0.275, 0.275] : [-0.753, -0.581, 0.581, 0.753]) {
    mesh(
      jets,
      new T.ConeGeometry(bike ? 0.07 : 0.109, 1, 12, 1, true),
      flame,
      x,
      bike ? 0.51 : 0.31,
      0.5,
    ).rotateX(Math.PI / 2)
  }
  jets.position.z = bike ? 0.84 : 2.31
  const shield = mesh(model.root, new T.TorusGeometry(1, 0.014, 6, 48), glow(0x58fcff, 2), 0, 0.12, 0)
  shield.rotateX(-Math.PI / 2)
  shield.scale.set(bike ? 0.68 : 1.28, bike ? 1.42 : 2.44, 1)
  return (p, now) => {
    jets.visible = !!p.burn
    jets.scale.z = (bike ? 1.11 : 1.55) + Math.sin(now * 81) * 0.21
    shield.visible = !!p.shield
    shield.material.color.set(p.stun ? 0xff1846 : 0x36e6ff).multiplyScalar(2.5)
    if (p.stun) {
      const f = 1 - p.stun / STUN
      model.root.rotateY(Math.PI * 2 * f * f * (3 - 2 * f))
    }
  }
}

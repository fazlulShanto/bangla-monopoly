import * as T from 'three'
import { vec } from './mesh.mjs'

// A fixed particle pool keeps an impact or a long slide from allocating GPU buffers per frame.
export function spray(scene) {
  const count = 184
  const position = new T.BufferAttribute(new Float32Array(count * 3), 3)
  const kind = new T.BufferAttribute(new Float32Array(count * 3), 3)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', position)
  geo.setAttribute('kind', kind)
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec3 kind;
      varying vec3 effect;
      void main(){
        effect=kind;
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=min(180.,kind.x/max(.5,-p.z));
      }`,
    fragmentShader: `
      varying vec3 effect;
      void main(){
        float d=length(gl_PointCoord-.5);
        float a=1.-smoothstep(.02,.5,d);
        vec3 color=mix(vec3(.57,.59,.62),vec3(.43,.23,.115),effect.z);
        if(effect.z>1.5)color=vec3(8.,2.1,.27);
        gl_FragColor=vec4(color,effect.y*a*a);
      }`,
  })
  const particles = new T.Points(geo, mat)
  particles.frustumCulled = false
  scene.add(particles)
  let next = 0,
    inAir = false,
    impact = 0,
    interval = 0
  const pool = Array.from({ length: count }, () => ({ p: vec(), v: vec(), life: 0 }))
  function spawn(model, x, y, z, type) {
    const obj = pool[next]
    next = (next + 1) % count
    obj.p.set(x, y, z).applyQuaternion(model.quaternion).add(model.position)
    obj.type = type
    const spark = type === 2
    obj.v
      .set(
        (Math.random() - 0.5) * (spark ? 6 : 1.9),
        Math.random() * (spark ? 4.4 : 1.15),
        Math.random() * (spark ? 13 : 2),
      )
      .applyQuaternion(model.quaternion)
    obj.life = obj.duration = (spark ? 0.24 : 0.62) * (0.62 + Math.random() * 0.7)
  }
  return (model, s, dt, air) => {
    if (inAir && air[6] > 1 && s[3] > 18) {
      for (let i = 0; i < 22; i++) spawn(model, i % 2 ? -0.8 : 0.8, 0.09, 1.48, i % 3 ? 0 : 2)
    }
    inAir = !!air[3]
    interval += dt
    if (dt === 0) for (const obj of pool) obj.life = 0
    const dirt = Math.abs(s[1]) > 5.79
    if (!inAir && interval > 0.024 && s[3] > 6 && (s[9] > 0.14 || dirt)) {
      for (const side of [-1, 1])
        if (!dirt || side * s[1] > 0) spawn(model, side * 0.85, 0.16, 1.68, dirt ? 1 : 0)
      interval = 0
    }
    if (s[14] > 4 && s[14] > impact + 1 && Math.abs(s[1]) > 5.8)
      for (let j = 0; j < 27; j++) spawn(model, Math.sign(s[1]), 0.49, Math.random() * 2, 2)
    impact = s[14]
    let n = 0
    for (const obj of pool) {
      if (obj.life <= 0) continue
      obj.life -= dt
      const fraction = Math.max(0, obj.life / obj.duration)
      obj.p.addScaledVector(obj.v, dt)
      if (obj.type === 2) obj.v.y -= 9.81 * dt
      position.setXYZ(n, obj.p.x, obj.p.y, obj.p.z)
      kind.setXYZ(
        n++,
        obj.type === 2 ? 42 : 240 + 650 * (1 - fraction),
        fraction * (obj.type === 2 ? 1 : 0.27),
        obj.type,
      )
    }
    particles.visible = n > 0
    geo.setDrawRange(0, n)
    if (n) position.needsUpdate = kind.needsUpdate = true
  }
}

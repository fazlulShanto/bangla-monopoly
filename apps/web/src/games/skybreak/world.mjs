import * as T from 'three'

const V = T.Vector3
const up = new V(0, 1, 0)
const paint = (color) => new T.MeshBasicMaterial({ color, side: T.DoubleSide })
const schemes = [
  ['#120e39', '#58409e', '#fd8aa2', '#57ffef', '#bf78ff'],
  ['#210f32', '#af3456', '#ffb859', '#ffdf64', '#ff566f'],
  ['#061731', '#135587', '#55e7dd', '#b1ff59', '#41a0ff'],
]
function randomSequence(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
function texture(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const map = new T.CanvasTexture(c)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
function atmosphere(scene, scheme) {
  const sky = new T.Mesh(
    new T.SphereGeometry(1900, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: Object.fromEntries(
        ['night', 'haze', 'day'].map((n, i) => [n, { value: new T.Color(scheme[i]) }]),
      ),
      vertexShader: `varying vec3 dir;
      void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform vec3 night,haze,day;
      varying vec3 dir;
      float hash(vec2 p){return fract(sin(dot(p,vec2(133.3,257.1)))*3578.91);}
      void main(){
        vec3 d=normalize(dir);
        float h=max(d.y,0.);
        vec3 col=mix(day,haze,smoothstep(-.06,.22,h));
        col=mix(col,night,smoothstep(.09,.56,h));
        vec2 uv=d.xz/(.06+h);
        float mist=sin(uv.x*.9+sin(uv.y*1.6))*sin(uv.y*.76+uv.x*.28);
        col+=day*.09*mist*(1.-smoothstep(.07,.45,h));
        vec2 stars=d.xz/max(.07,d.y)*170.;
        col+=step(.996,hash(floor(stars)))*(1.-smoothstep(0.,.26,length(fract(stars)-.5)))*smoothstep(.17,.5,h);
        vec3 sun=normalize(vec3(.92,.30,-.43));
        vec3 axis=normalize(cross(sun,vec3(.3,1.,0.)));
        vec2 p=vec2(dot(d,axis),dot(d,cross(axis,sun)));
        float l=length(p);
        if(dot(d,sun)>0.){
          col+=day*.28*exp(-8.*l);
          vec2 ring=mat2(.96,.28,-.28,.96)*p;
          float dist=length(ring*vec2(1.,5.));
          if(l<.19){
            vec3 n=normalize(vec3(p,sqrt(.19*.19-l*l)));
            float lambert=max(0.,dot(n,normalize(vec3(-.7,.63,.15))));
            float band=sin(ring.y*119.+sin(ring.y*84.)+p.x*3.);
            col=mix(haze*.52,day*1.55,lambert*(.92+.08*band))+.51*day*pow(1.-n.z,3.);
          }
          if((l>.19||ring.y<0.) && dist>.249 && dist<.418 && abs(dist-.31)>.009){
            col=mix(col,vec3(1.,.76,.51),(.35+.19*sin(dist*420.))*(1.-smoothstep(.37,.419,dist)));
          }
        }
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
    }),
  )
  scene.add(sky)
  return sky
}

function city(scene, scheme, track, rand) {
  const facade = texture(256, 512, (g, w, h) => {
    g.fillStyle = '#13152d'
    g.fillRect(0, 0, w, h)
    for (let x = 0; x < w; x += 16) {
      g.fillStyle = rand() < 0.5 ? '#232844' : '#191e3c'
      g.fillRect(x, 0, 14, h)
      for (let y = 0; y < h; y += 10) {
        if (rand() > 0.52) continue
        g.globalAlpha = 0.14 + rand() * 0.71
        g.fillStyle = rand() < 0.7 ? '#a5bfef' : scheme[rand() < 0.6 ? 2 : 3]
        g.fillRect(x + 2, y, rand() < 0.6 ? 5 : 12, 4)
      }
    }
    g.globalAlpha = 0.86
    g.fillStyle = scheme[4]
    g.fillRect(1, 0, 2, h)
    for (let i = 0; i < 3; i++) g.fillRect(0, Math.floor(rand() * 50) * 10, w, 2)
  })
  const mat = new T.MeshBasicMaterial({ map: facade })
  const blocks = [],
    lights = []
  const dummy = new T.Object3D()
  const box = (group, x, y, z, w, h, d) => {
    dummy.position.set(x, y, z)
    dummy.scale.set(w, h, d)
    dummy.updateMatrix()
    group.push(dummy.matrix.clone())
  }
  for (let i = 0; i < 1800; i++) {
    const x = rand() * 1900 - 950,
      z = rand() * 1900 - 950,
      w = 13 + rand() * 45
    const near = track.points.some((p, j) => j % 5 === 0 && Math.hypot(p.x - x, p.z - z) < 49 + w * 0.75)
    const y = near ? -75 - rand() * 74 : -55 + rand() ** 2 * 213
    const h = y + 250
    box(blocks, x, y - h / 2, z, w, h, w * 0.8)
    if (rand() < 0.55) {
      box(blocks, x, y + 8, z, w * 0.69, 16, w * 0.6)
      box(lights, x, y + 16, z, w * 0.72, 1.4, w * 0.62)
      if (rand() < 0.42) box(lights, x, y + 26, z, 0.72, 21, 0.72)
    }
    if (rand() < 0.32) box(lights, x - w * 0.5, y - 32, z - w * 0.37, 0.74, 60, 1.55)
  }
  for (const [data, m] of [
    [blocks, mat],
    [lights, paint(scheme[4])],
  ]) {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(), m, data.length)
    data.forEach((mx, i) => mesh.setMatrixAt(i, mx))
    scene.add(mesh)
  }
}
function runway(scheme, rand) {
  return texture(1024, 1024, (g, w, h) => {
    g.fillStyle = '#25293e'
    g.fillRect(0, 0, w, h)
    for (let k = 0; k < 32; k++) {
      const x = (k % 8) * 128,
        y = Math.floor(k / 8) * 256
      g.fillStyle = ['#343954', '#30344e', '#393f5b'][Math.floor(rand() * 3)]
      g.fillRect(x + 2, y + 2, 125, 252)
      g.fillStyle = '#161c32'
      g.fillRect(x + 7, y + 5, 2, 247)
      g.fillRect(x + 75, y + 12, 32, 3)
      g.fillStyle = '#878ca6'
      g.fillRect(x + 12, y + 6, 89, 1)
    }
    for (let i = 0; i < 18000; i++) {
      g.fillStyle = rand() < 0.5 ? '#ffffff0d' : '#0807181f'
      g.fillRect(rand() * w, rand() * h, 1 + rand() * 2, rand() * 58)
    }
    for (let i = 0; i < 2; i++) {
      g.save()
      if (i) {
        g.translate(w, 0)
        g.scale(-1, 1)
      }
      const tint = scheme[i + 3],
        light = g.createLinearGradient(0, 0, 257, 0)
      light.addColorStop(0, tint + '99')
      light.addColorStop(0.38, tint + '2c')
      light.addColorStop(1, tint + '00')
      g.fillStyle = light
      g.fillRect(0, 0, 257, h)
      g.fillStyle = '#0a0f20'
      g.fillRect(42, 0, 28, h)
      g.fillStyle = tint
      for (let y = 0; y < h; y += 64) g.fillRect(48, y, 16, 41)
      g.fillRect(85, 0, 4, h)
      g.fillStyle = '#d8e9ff77'
      for (let y = 0; y < h; y += 512) g.fillRect(358, y, 5, 241)
      for (let y = 0; y < h; y += 256) {
        g.fillStyle = '#bcc5de77'
        g.fillRect(105, y + 8, 58, 5)
        for (let j = 0; j < 5; j++) g.fillRect(105 + j * 9, y + 17, 5, 17)
      }
      g.restore()
    }
  })
}

export function world(scene, track, index) {
  const scheme = schemes[index],
    rand = randomSequence(68 + index)
  const sky = atmosphere(scene, scheme)
  scene.fog = new T.FogExp2(scheme[1], 0.00247)
  city(scene, scheme, track, rand)
  scene.add(new T.HemisphereLight(0xecf4ff, 0x8773ff, 2.0))
  const key = new T.DirectionalLight(0xffeee4, 2.05)
  key.position.set(120, 180, 100)
  scene.add(key)
  const rim = new T.DirectionalLight(scheme[3], 2.1)
  rim.position.set(-55, 43, -113)
  scene.add(rim)
  const { points, step, length, wrap } = track,
    n = points.length
  const centers = points.map((p) => new V(p.x, p.y, p.z))
  const frames = centers.map((p, i) => {
    const forward = centers[(i + 1) % n]
      .clone()
      .sub(centers[(i + n - 1) % n])
      .normalize()
    const side = new V().crossVectors(forward, up).normalize()
    side.applyAxisAngle(forward, T.MathUtils.clamp(points[i].bend * 56, -0.56, 0.56))
    const normal = new V().crossVectors(side, forward)
    const rot = new T.Quaternion().setFromRotationMatrix(
      new T.Matrix4().makeBasis(side, normal, forward.clone().negate()),
    )
    return { forward, side, normal, rot }
  })
  function pose(d, x = 0, y = 0) {
    const t = wrap(d) / step,
      i = Math.floor(t) % n,
      j = (i + 1) % n,
      f = t - Math.floor(t)
    const a = frames[i],
      b = frames[j]
    const rot = a.rot.clone().slerp(b.rot, f)
    const pos = centers[i]
      .clone()
      .lerp(centers[j], f)
      .add(new V(x, y, 0).applyQuaternion(rot))
    return { pos, rot, normal: new V(0, 1, 0).applyQuaternion(rot) }
  }
  function ribbon(left, right, h1, h2, mat, repeats = 1) {
    const verts = [],
      uv = [],
      indices = []
    for (let i = 0; i <= n; i++) {
      const j = i % n,
        { side, normal } = frames[j]
      for (const [x, h] of [
        [left, h1],
        [right, h2],
      ]) {
        const v = centers[j].clone().addScaledVector(side, x).addScaledVector(normal, h)
        verts.push(v.x, v.y, v.z)
      }
      uv.push(0, (i / n) * repeats, 1, (i / n) * repeats)
      const a = i * 2
      if (i < n) indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.setIndex(indices)
    scene.add(new T.Mesh(geo, mat))
  }
  const frame = paint('#13142c'),
    white = paint('#f5faff')
  ribbon(
    -12.7,
    12.7,
    0,
    0,
    new T.MeshBasicMaterial({ map: runway(scheme, rand), side: T.DoubleSide }),
    Math.round(length / 25),
  )
  ribbon(-12.7, 12.7, -1.3, -1.3, frame)
  for (const sign of [-1, 1]) {
    const neon = paint(scheme[sign === 1 ? 4 : 3])
    ribbon(sign * 12.65, sign * 12.65, -1.32, 1.43, frame)
    ribbon(sign * 12.57, sign * 12.57, 0.16, 0.73, neon)
    ribbon(sign * 12.57, sign * 12.57, 1.13, 1.27, white)
    ribbon(sign * 12.56, sign * 13.07, 1.42, 1.42, neon)
  }
  const pad = texture(256, 512, (g, w, h) => {
    const glow = g.createLinearGradient(0, 0, 0, h)
    glow.addColorStop(0, '#00ffdc00')
    glow.addColorStop(0.5, '#00e4eca8')
    glow.addColorStop(1, '#00ffdc00')
    g.fillStyle = glow
    g.fillRect(0, 0, w, h)
    g.shadowBlur = 24
    g.shadowColor = '#00fff0'
    g.fillStyle = '#baffff'
    for (let y = 0; y < 450; y += 151) {
      g.beginPath()
      g.moveTo(5, y + 93)
      g.lineTo(128, y)
      g.lineTo(251, y + 93)
      g.lineTo(251, y + 148)
      g.lineTo(128, y + 63)
      g.lineTo(5, y + 148)
      g.fill()
    }
  })
  const strip = new T.MeshBasicMaterial({
    map: pad,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const core = new T.OctahedronGeometry(1.68),
    cache = paint('#ff479b')
  const cage = new T.MeshBasicMaterial({ color: '#fff7d2', wireframe: true })
  const pickups = []
  for (const { d, lane, kind } of track.gates) {
    const { pos, rot } = pose(d, lane, kind ? 2.4 : 0.17)
    const obj = kind ? new T.Mesh(core, cache) : new T.Mesh(new T.PlaneGeometry(6.5, 14), strip)
    obj.position.copy(pos)
    obj.quaternion.copy(rot)
    if (!kind) obj.rotateX(-Math.PI / 2)
    else {
      const wire = new T.Mesh(core, cage)
      wire.scale.setScalar(1.4)
      obj.add(wire)
      pickups.push(obj)
    }
    scene.add(obj)
  }
  const grid = texture(1024, 128, (g, w, h) => {
    g.fillStyle = '#14162b'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#fffffa'
    for (let x = 0; x < w; x += 32)
      for (let y = 0; y < h; y += 32) if ((x + y) % 64) g.fillRect(x, y, 32, 32)
  })
  const line = new T.Mesh(new T.PlaneGeometry(25, 3.1), new T.MeshBasicMaterial({ map: grid }))
  line.position.copy(centers[0]).addScaledVector(frames[0].normal, 0.06)
  line.quaternion.copy(frames[0].rot)
  line.rotateX(-Math.PI / 2)
  scene.add(line)
  // Gantries frame the start and mark each sector. All share one instance buffer.
  const beams = [],
    bulbs = [],
    dummy = new T.Object3D()
  function beam(data, d, x, y, w, h, z, angle = 0) {
    const { pos, rot } = pose(d, x, y)
    dummy.position.copy(pos)
    dummy.quaternion.copy(rot)
    dummy.rotateZ(angle)
    dummy.scale.set(w, h, z)
    dummy.updateMatrix()
    data.push(dummy.matrix.clone())
  }
  for (let j = 0; j < 8; j++)
    for (let k = 0; k < 3; k++) {
      const d = (j * length) / 8 + k * 17
      for (const s of [-1, 1]) {
        beam(beams, d, s * 13.4, 3.9, 1.6, 9.2, 2.2)
        beam(beams, d, s * 10.95, 10, 7.7, 1.52, 2.2, -s * 0.8)
        beam(bulbs, d, s * 12.57, 4.1, 0.24, 7.8, 1.5)
        beam(bulbs, d, s * 10.28, 9.48, 7.1, 0.29, 1.59, -s * 0.8)
      }
      beam(beams, d, 0, 12.66, 17.3, 1.38, 2.2)
      beam(bulbs, d, 0, 11.9, 16.2, 0.25, 1.46)
    }
  for (let i = 0; i < n; i += 6) {
    for (const s of [-1, 1]) beam(beams, i * step, s * 12.96, 0.58, 0.92, 2.55, 0.98)
    const curve = points[i].bend
    if (Math.abs(curve) < 0.0034) continue
    const s = Math.sign(curve)
    beam(beams, i * step, -s * 13.5, 3.37, 1, 4, 4.65)
    for (const k of [-1, 1])
      beam(bulbs, i * step, -s * 12.85, 3.35 + k * 0.63, 1.93, 0.43, 0.32, -k * s * 0.76)
  }
  for (const [data, mat] of [
    [beams, frame],
    [bulbs, paint(scheme[3])],
  ]) {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(), mat, data.length)
    data.forEach((mx, i) => mesh.setMatrixAt(i, mx))
    scene.add(mesh)
  }
  return {
    pose,
    update(camera, t, preview) {
      sky.position.copy(camera.position)
      for (const obj of pickups) {
        obj.visible = !preview
        obj.rotation.y = t * 2.1
      }
    },
  }
}

import { superbike } from './bike.mjs'
import { trackEffects, vehicleEffects } from './effects.mjs'
import { spray } from './spray.mjs'
import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { mesh, vec, disposeScene } from './mesh.mjs'
import { buildCoast } from './world.mjs'
import { vehicle } from './car.mjs'
import { road, wrap, length } from '@deshi/game/afterglow/circuit.mjs'
import skyUrl from './sunset.hdr?url'
import asphalt from './asphalt.jpg'
import normal from './normal.jpg'
import rock from './rock.jpg'

const sunAngle = -0.238
const sun = vec(Math.sin(sunAngle), 0.108, -Math.cos(sunAngle)).normalize()
const highSun = vec(-0.64, 0.83, -0.46).normalize()
function atmosphere(scene, skyBytes) {
  const { data, width, height, type } = new HDRLoader().parse(skyBytes)
  for (let i = 0; i < data.length; i++) if (data[i] > 0x4b00) data[i] = 0x4b00
  const map = new T.DataTexture(data, width, height, T.RGBAFormat, type)
  map.flipY = true
  map.minFilter = map.magFilter = T.LinearFilter
  map.wrapS = T.RepeatWrapping
  map.mapping = T.EquirectangularReflectionMapping
  map.colorSpace = T.LinearSRGBColorSpace
  map.needsUpdate = true
  scene.environment = map
  scene.environmentRotation.y = 2.195 - sunAngle
  scene.environmentIntensity = 0.48
  scene.fog = new T.FogExp2(0xe6a985, 0.00091)
  const sky = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: { pano: { value: map }, climate: { value: 0 }, sun: { value: sun } },
    vertexShader: `
      varying vec3 dir;
      void main(){
        dir=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader: `
      varying vec3 dir;
      uniform sampler2D pano;
      uniform float climate;
      uniform vec3 sun;
      void main(){
        vec3 d=normalize(dir);
        vec2 coord=vec2(.59961+(atan(d.x,-d.z)+.238)/6.283185,.5+asin(d.y)/3.14159265);
        vec3 hdr=texture2D(pano,coord).rgb;
        float r=length(d-sun);
        vec3 zenith=vec3(.19,.28,.45);
        vec3 horizon=vec3(.58,.207,.12);
        vec3 color=hdr*mix(horizon,zenith,smoothstep(.05,.45,d.y));
        color+=vec3(1.,.425,.085)*(.011/(.013+r)+.085*exp(-3.*r));
        color+=vec3(9.,5.,2.)*(1.-smoothstep(.014,.017,r));
        color=mix(color,vec3(.73,.31,.19),.38*(1.-smoothstep(-.012,.05,d.y)));
        if(climate>.5) {
          float lum = dot(hdr,vec3(.21,.72,.07));
          vec3 day=mix(vec3(.69,.89,1.2),vec3(.12,.36,.78),smoothstep(.0,.61,d.y));
          vec3 dusk=mix(vec3(.29,.032,.24),vec3(.014,.011,.07),smoothstep(.0,.24,d.y));
          color=climate<1.5?day*(.75+.54*min(lum,2.)):dusk*(.64+min(lum,.9));
          if(climate>2.5) {
            vec3 tropics=mix(vec3(.62,.97,1.12),vec3(.048,.35,.73),smoothstep(.0,.52,d.y));
            color=tropics*(.92+.48*min(lum,1.8))+vec3(1.,.8,.5)*.065/(.035+r);
          }
          color+=vec3(.58,.81,1.0)*(.008/(.019+r)+1.4*(1.-smoothstep(.019,.021,r)));
        }
        gl_FragColor=vec4(min(vec3(13.),color),1.);
      }`,
  })
  mesh(scene, new T.SphereGeometry(1, 48, 24), sky).frustumCulled = false
  const water = new T.ShaderMaterial({
    uniforms: { t: { value: 0 }, climate: sky.uniforms.climate, sun: { value: sun } },
    vertexShader: `
      varying vec3 world;
      void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader: `
      varying vec3 world;
      uniform float t;
      uniform float climate;
      uniform vec3 sun;
      float noise(vec2 p){
        vec2 q=fract(p);q=q*q*(3.-2.*q);
        vec2 s=mod(floor(p),137.);
        vec4 h=fract(sin(dot(s,vec2(48.47,37.29))+vec4(0.,48.47,37.29,85.76))*5181.);
        return mix(mix(h.x,h.y,q.x),mix(h.z,h.w,q.x),q.y);
      }
      void main(){
        vec3 v=normalize(cameraPosition-world);
        vec2 p=world.xz*vec2(.65,2.95);
        float f=noise(p+t*.41)+.45*noise(p*2.-t*.74)+.3*noise(p*4.+t*.55);
        vec3 n=normalize(vec3(.06*noise(p*.45)-.03,1.,(f-.87)*.19));
        vec3 refl=reflect(-v,n);
        float glitter=pow(max(0.,dot(sun,refl)),630.);
        vec3 c=mix(vec3(.013,.059,.084),vec3(.225,.153,.135),pow(1.-v.y,5.));
        c=c*(.6+.59*f)+vec3(5.,2.1,.5)*glitter;
        vec3 horizon=vec3(.68,.32,.2);
        if(climate>2.5){
          c=mix(vec3(.015,.22,.24),vec3(.12,.7,.59),f*.56)+glitter;
          horizon=vec3(.46,.77,.77);
        } else if(climate>1.5) {
          float stripe=pow(abs(sin(61.*atan(v.x,v.z)+.28*f)),18.);
          vec3 neon=mix(vec3(.01,.54,1.),vec3(.91,.01,.42),.5+.5*sin(13.*atan(v.x,v.z)));
          c=vec3(.012,.014,.064)*(.7+f)+neon*stripe*max(0.,f-.62)*.36+vec3(.37,.56,1.)*glitter;
          horizon=vec3(.081,.018,.14);
        }
        gl_FragColor=vec4(mix(c,horizon,smoothstep(350.,1700.,distance(cameraPosition,world))),1.);
      }`,
  })
  mesh(scene, new T.PlaneGeometry(5200, 5200), water).rotateX(-Math.PI / 2)
  return { map, water, sky }
}

function film(renderer) {
  const hdr = renderer.extensions.has('EXT_color_buffer_float')
  const target = new T.WebGLRenderTarget(1, 1, {
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
    generateMipmaps: true,
    minFilter: T.LinearMipMapLinearFilter,
    samples: 2,
  })
  const screen = new T.Scene(),
    cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const post = new T.ShaderMaterial({
    uniforms: { frame: { value: target.texture }, speed: { value: 0 }, impact: { value: 0 } },
    vertexShader: 'varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
      uniform sampler2D frame;
      uniform float speed,impact;
      varying vec2 st;
      vec3 glow(float l){
        vec3 sampleColor=textureLod(frame,st,l).rgb;
        return max(vec3(0.),sampleColor-vec3(.50,.46,.43));
      }
      void main(){
        vec2 off=st-vec2(.5,.52);
        float edge=dot(off,off);
        vec3 c=texture2D(frame,st).rgb;
        if(speed>.02){
          vec2 shift=off*speed*edge*.04;
          c=.55*c+.15*(texture2D(frame,st-shift).rgb+texture2D(frame,st-2.*shift).rgb+texture2D(frame,st-3.*shift).rgb);
        }
        c+=glow(2.)*.135+glow(4.)*.21+glow(6.)*.20;
        c*=1.09-.83*edge;
        c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
        float luma=dot(c,vec3(.213,.715,.072));
        c=mix(vec3(luma),c,1.09);
        c+=vec3(.001,.003,.009)*max(0.,1.-luma*4.);
        c+=vec3(.64,.061,.017)*edge*impact;
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  })
  mesh(screen, new T.PlaneGeometry(2, 2), post)
  return {
    target,
    screen,
    draw(scene, camera, s) {
      post.uniforms.speed.value = T.MathUtils.smoothstep(s[3], 31, 63)
      post.uniforms.impact.value = Math.min(1, s[14] * 0.086)
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      renderer.render(screen, cam)
    },
  }
}
export async function renderRace(canvas, cars) {
  const renderer = new T.WebGLRenderer({ canvas, powerPreference: 'high-performance' })
  const camera = new T.PerspectiveCamera(55, 1, 0.075, 2800)
  const scene = new T.Scene()
  const loader = new T.TextureLoader()
  const [asphaltTex, normalTex, rockTex, skyBytes] = await Promise.all([
    ...[asphalt, normal, rock].map((url) => loader.loadAsync(url)),
    fetch(skyUrl).then((response) => response.arrayBuffer()),
  ])
  for (const tex of [asphaltTex, normalTex, rockTex]) {
    tex.wrapS = tex.wrapT = T.RepeatWrapping
    tex.anisotropy = 8
    if (tex !== normalTex) tex.colorSpace = T.SRGBColorSpace
  }
  const { map, water, sky } = atmosphere(scene, skyBytes)
  const terrain = new T.Group()
  scene.add(terrain)
  const effects = trackEffects(scene, cars)
  const colors = cars.map((c) => c.color)
  const ambient = new T.HemisphereLight(0xa9cbff, 0x975037, 0.63)
  scene.add(ambient)
  let models = [],
    animateTerrain,
    currentCourse,
    currentVehicle,
    detailSeat
  function configure(course, vehicleId, localSeat) {
    if (currentCourse !== course) {
      disposeScene(terrain, [asphaltTex, normalTex, rockTex])
      terrain.clear()
      animateTerrain = buildCoast(
        terrain,
        { asphalt: asphaltTex, normal: normalTex, rock: rockTex },
        course,
      )
      const alpine = course === 'summit',
        city = course === 'harbor'
      sky.uniforms.climate.value = alpine ? 1 : city ? 2 : 0
      scene.fog.color.setHex(city ? 0x472264 : alpine ? 0xcadaea : 0xe6a985)
      scene.fog.density = city ? 0.0019 : alpine ? 0.00115 : 0.00091
      scene.environmentIntensity = city ? 0.14 : alpine ? 0.63 : 0.48
      key.color.setHex(city ? 0x989bff : alpine ? 0xfff3e4 : 0xffac60)
      key.intensity = city ? 1.25 : alpine ? 2.28 : 3.45
      ambient.color.setHex(city ? 0x7ac7ff : 0xa9cbff)
      ambient.groundColor.setHex(city ? 0x9f3984 : alpine ? 0x9baecb : 0x975037)
      ambient.intensity = city ? 0.68 : alpine ? 1.23 : 0.63
      const forest = course === 'jungle'
      sky.uniforms.sun.value = water.uniforms.sun.value = forest ? highSun : sun
      if (forest) {
        sky.uniforms.climate.value = 3
        scene.fog.color.setHex(0xb1dfdd)
        scene.fog.density = 0.0051
        scene.environmentIntensity = 0.53
        key.color.setHex(0xffebba)
        key.intensity = 2.65
        ambient.color.setHex(0xc7efff)
        ambient.groundColor.setHex(0x72955b)
        ambient.intensity = 1.25
      }
      currentCourse = course
    }
    if (currentVehicle !== vehicleId || (vehicleId === 'bike' && localSeat !== detailSeat)) {
      detailSeat = localSeat
      for (const m of models) {
        scene.remove(m.root)
        disposeScene(m.root)
      }
      const bike = vehicleId === 'bike'
      models = colors.map((color, i) => {
        const m = bike ? superbike(color, i === localSeat, i + 1) : vehicle(color, i === 0)
        m.effects = vehicleEffects(m, bike)
        scene.add(m.root)
        return m
      })
      currentVehicle = vehicleId
    }
  }
  const key = new T.DirectionalLight(0xffac60, 3.45)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -43, right: 43, bottom: -34, top: 34, near: 2, far: 320 })
  key.shadow.bias = -0.00018
  key.shadow.normalBias = 0.021
  key.shadow.camera.updateProjectionMatrix()
  scene.add(key, key.target)
  const fill = new T.PointLight(0xd7eaff, 0, 9)
  scene.add(fill)
  const fx = film(renderer)
  const trail = spray(scene)
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const scale = Math.min(devicePixelRatio, 1.7, Math.sqrt(2400000 / (w * h)))
    renderer.setDrawingBufferSize(w, h, scale)
    fx.target.setSize(canvas.width, canvas.height)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const watcher = new ResizeObserver(resize)
  watcher.observe(canvas)
  resize()
  let cameraDirection = null,
    rush = 0
  function draw(mode, now, dt, seat = 0) {
    const s = cars[seat].state
    const f = road(s[0])
    const air = cars[seat].air
    const lift = air[0]
    const flight = air[3] ? Math.sin((Math.PI * air[2]) / air[3]) : 0
    const landing = Math.max(0, (air[6] - 0.91) / 0.34)
    const impact = landing * Math.sin(landing * Math.PI * 2)
    const position = f.point(s[1], 0.038 + lift)
    animateTerrain?.(s[0], now)
    const forward = f.forward.clone().applyAxisAngle(f.up, -s[2])
    for (const [index, m] of models.entries()) {
      // Put the high-detail mesh on the local car while keeping the canonical grid order.
      const i = currentVehicle === 'bike' ? index : index === 0 ? seat : index === seat ? 0 : index
      if (!cars[i]) {
        m.root.visible = false
        continue
      }
      m.body.color.setHex(cars[i].color)
      const state = cars[i].state
      const distance = wrap(state[0] - s[0] + length / 2) - length / 2
      m.root.visible = distance > -40 && distance < 450 && !(mode === 'hood' && i === seat)
      if (!m.root.visible) continue
      const axis = i === seat ? f : road(state[0])
      const jump = cars[i].air
      m.root.position.copy(axis.point(state[1], 0.038 + jump[0]))
      m.root.quaternion.setFromRotationMatrix(
        new T.Matrix4().makeBasis(axis.right, axis.up, axis.forward.clone().negate()),
      )
      m.root.rotateY(-state[2])
      m.root.rotateX(jump[1])
      if (jump[3] && jump[4]) {
        // Rotate around the centre of mass, with the wheels level at both ends.
        const phase = T.MathUtils.smoothstep(jump[2] / jump[3], 0.04, 0.94)
        const pivot = cars[i].bike ? 0.87 : 0.67
        m.root.translateY(pivot)
        m.root.rotateZ(-phase * Math.PI * 2)
        m.root.translateY(-pivot)
      }
      m.update(state, cars[i].power, jump)
      m.effects(cars[i].power, now)
    }
    const around = mode === 'intro' || mode === 'finish'
    const speed = Math.min(1, s[3] / 64)
    const vertical = camera.aspect < 1.05
    const up = f.up
      .clone()
      .lerp(vec(0, 1, 0), 0.64)
      .normalize()
    camera.up.copy(up)
    if (!cameraDirection || around || !dt) cameraDirection = forward.clone()
    cameraDirection.lerp(forward, 1 - Math.exp(-dt * 6.8)).normalize()
    const bike = currentVehicle === 'bike'
    if (around) {
      const angle =
        mode === 'finish'
          ? now * 0.38
          : bike
            ? 0.84 + Math.sin(now * 0.27) * 0.22
            : 0.36 + Math.sin(now * 0.29) * 0.157
      camera.position
        .copy(position)
        .addScaledVector(f.forward, -Math.cos(angle) * (vertical ? 9.45 : 6.56) * (bike ? 0.67 : 1))
        .addScaledVector(f.right, Math.sin(angle) * (vertical ? 9.45 : 6.56) * (bike ? 0.67 : 1))
        .addScaledVector(
          up,
          bike ? 1.03 + 0.115 * Math.sin(now * 0.29) : 1.27 + 0.26 * Math.sin(now * 0.29),
        )
      const target = position
        .clone()
        .addScaledVector(up, vertical ? (bike ? 1.31 : 1.47) : bike ? 0.716 : 0.91)
      if (mode === 'intro') {
        if (bike)
          target
            .addScaledVector(f.right, -Math.cos(angle) * (vertical ? 0 : 0.84))
            .addScaledVector(f.forward, -Math.sin(angle) * (vertical ? 0 : 0.84))
        else target.addScaledVector(f.right, vertical ? -0.38 : -1.19)
      }
      camera.lookAt(target)
      camera.fov = vertical ? 51 : 36
    } else if (mode === 'hood') {
      camera.position
        .copy(position)
        .addScaledVector(forward, 0.61)
        .addScaledVector(up, bike ? 1.52 : 1.17)
      camera.lookAt(
        camera.position
          .clone()
          .addScaledVector(forward, 20)
          .addScaledVector(up, -1.8 + air[1] * 10 - flight * 2),
      )
      camera.fov = 71 + speed * 9
    } else {
      const far = mode === 'far'
      camera.position
        .copy(position)
        .addScaledVector(cameraDirection, far ? -9 : (bike ? -5.13 : -6.08) - speed * 0.52)
        .addScaledVector(up, far ? 4.61 : (bike ? 1.83 : 2.21) + speed * 0.24)
        .addScaledVector(cameraDirection, -1.7 * flight)
        .addScaledVector(up, impact * 0.25 + flight * 0.55)
      const aim = road(s[0] + 13).point(s[1], 0.88 + lift * 0.55 + air[1] * 5)
      const target = position.clone().addScaledVector(forward, 13).lerp(aim, 0.52)
      if (vertical) target.lerp(position.clone().addScaledVector(cameraDirection, 13), 0.48)
      target.addScaledVector(up, far ? -4.9 : -1.07)
      if (air[3] && air[4] && !far && !bike) {
        // Arc around the rolling coupe without rotating the horizon.
        const arc = flight ** 3
        camera.position
          .addScaledVector(up, 3.96 * arc)
          .addScaledVector(cameraDirection, 2.54 * arc)
          .addScaledVector(f.right, -1.9 * Math.sin((2 * Math.PI * air[2]) / air[3]) * flight)
        target.lerp(position.clone().addScaledVector(up, 1.58), arc)
      }
      camera.lookAt(target)
      camera.rotateZ(-s[8] * 0.0018)
      camera.fov = (far ? 53 : 56) + speed * 10 + (vertical ? 13 : 0)
    }
    rush = around ? 0 : rush + ((cars[seat].power.burn ? 1 : 0) - rush) * (1 - Math.exp(-dt * 8))
    camera.fov += rush * 10 + flight * 7 + landing * 3
    camera.updateProjectionMatrix()
    effects(cars[seat], now, !around, camera)
    fill.visible = bike
    if (bike) {
      fill.position
        .copy(position)
        .addScaledVector(f.right, 1.85)
        .addScaledVector(f.forward, -1.6)
        .addScaledVector(up, 3.4)
      fill.intensity = currentCourse === 'harbor' ? 21 : 10
    }
    const focus = position.clone().addScaledVector(f.forward, 19)
    key.target.position.copy(focus)
    key.position.copy(focus).addScaledVector(sky.uniforms.sun.value, 136)
    water.uniforms.t.value = now
    trail(models[bike ? seat : 0].root, s, dt, air)
    fx.draw(scene, camera, s)
  }
  return {
    draw,
    configure,
    dispose() {
      watcher.disconnect()
      disposeScene(scene)
      disposeScene(fx.screen)
      map.dispose()
      fx.target.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

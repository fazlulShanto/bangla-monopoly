import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { vec, mesh, grid, label, paint, light } from './mesh.mjs'
import { road, length, wrap, ramps, rampRun, deckHeight } from '@deshi/game/afterglow/circuit.mjs'

function jumpDecks(scene) {
  const map = label(1024, 1024, (c, w, h) => {
    for (const [lane, color] of ['#23ffe0', '#ff8014'].entries()) {
      c.save()
      c.translate((lane * w) / 2, 0)
      const wash = c.createLinearGradient(0, 0, 0, h)
      wash.addColorStop(0, color)
      wash.addColorStop(0.14, lane ? '#682310' : '#084747')
      wash.addColorStop(1, '#0c1723')
      c.fillStyle = wash
      c.fillRect(0, 0, 512, h)
      c.fillStyle = '#03091788'
      for (let y = 0; y < h; y += 20) c.fillRect(0, y, 512, 4)
      c.fillStyle = c.strokeStyle = color
      for (const x of [8, 486]) c.fillRect(x, 0, 18, h)
      c.lineWidth = 47
      for (let i = 0; i < 4; i++) {
        c.beginPath()
        c.moveTo(62, 285 + 184 * i)
        c.lineTo(256, 187 + 184 * i)
        c.lineTo(450, 285 + 184 * i)
        c.stroke()
      }
      c.fillStyle = '#fffce0'
      c.font = 'italic 900 86px sans-serif'
      c.textAlign = 'center'
      c.fillText(lane ? 'ROLL' : 'JUMP', 256, 988)
      c.restore()
    }
  })
  const surface = new T.MeshBasicMaterial({
    map,
    color: new T.Color(1.65, 1.65, 1.65),
  })
  const metal = paint(0x172230)
  metal.side = T.DoubleSide
  for (const lip of ramps) {
    const path = (t) => road(lip - rampRun * (1 - t))
    const deck = grid(1, 20, (x, t) =>
      path(t)
        .point((x - 0.5) * 15.9, deckHeight(t) + 0.025)
        .toArray(),
    )
    mesh(scene, deck, surface)
    for (const side of [-1, 1]) {
      const edge = grid(1, 20, (y, t) =>
        path(t)
          .point(side * 7.95, y * deckHeight(t))
          .toArray(),
      )
      mesh(scene, edge, metal)
    }
    mesh(
      scene,
      grid(1, 1, (x, y) =>
        path(1)
          .point((x - 0.5) * 15.9, y * deckHeight(1))
          .toArray(),
      ),
      metal,
    )
  }
}

// A single arched crown is shared by the palms and the smaller plants.
// Individual leaflets live in a cutout texture instead of separate meshes.
function fronds(rand, palm) {
  const map = label(256, 512, (c, w, h) => {
    c.translate(w / 2, h)
    c.fillStyle = '#b7cc60'
    c.fillRect(-3, -h, 6, h)
    const count = palm ? 51 : 26
    for (let i = 0; i < count; i++) {
      const t = i / count
      const y = -h * (0.09 + t * 0.88)
      const span = (0.84 + rand() * 0.16) * Math.sin(Math.PI * (0.06 + t * 0.94)) ** 0.58
      for (const side of [-1, 1]) {
        const x = side * span * 126
        const drop = palm ? 20 - 93 * t : -50
        const width = palm ? 13 + rand() * 6 : 30
        c.fillStyle = `hsl(${77 + rand() * 22} 54% ${25 + t * 24 + rand() * 10}%)`
        c.beginPath()
        c.moveTo(0, y)
        c.quadraticCurveTo(x * 0.7, y - 50, x, y + drop)
        c.quadraticCurveTo(x * 0.65, y - 50 + width, 0, y + width)
        c.fill()
      }
    }
  })
  map.anisotropy = 2
  const blades = Array.from({ length: palm ? 12 : 8 }, (_, i) => {
    const tilt = (i % 3) * 0.29 + rand() * 0.18
    const size = 0.82 + rand() * 0.25
    return grid(1, 5, (x, t) => [
      (x - 0.5) * (palm ? 0.43 : 0.54),
      size * t * ((palm ? 0.74 : 1.39) + tilt - t * (palm ? 1.12 : 1.01)),
      -size * t,
    ]).rotateY(i * 2.4)
  })
  return {
    geometry: mergeGeometries(blades),
    material: new T.MeshLambertMaterial({
      map,
      side: T.DoubleSide,
      alphaTest: 0.42,
      emissive: 0x071908,
    }),
  }
}

// All waterfalls and plunge pools use one noise map and one clock.
function fallingWater(clock, rand) {
  const random = new Uint8Array(256 * 256)
  for (let i = 0; i < random.length; i++) random[i] = Math.floor(rand() * 256)
  const flow = new T.DataTexture(random, 256, 256, T.RedFormat)
  flow.wrapS = flow.wrapT = T.RepeatWrapping
  flow.magFilter = T.LinearFilter
  flow.minFilter = T.LinearMipmapLinearFilter
  flow.generateMipmaps = flow.needsUpdate = true
  const material = new T.ShaderMaterial({
    uniforms: { clock, flow: { value: flow } },
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 st;
      uniform float clock;
      uniform sampler2D flow;
      void main(){
        float fog=smoothstep(100.,310.,gl_FragCoord.z/gl_FragCoord.w);
        // A second UV tile marks the pools. Rings spread out from the impact.
        if(st.x>1.5){
          vec2 p=st-vec2(2.5,.5);
          float n=texture2D(flow,p*.22+clock*.016).r;
          float r=length(p)+n*.035;
          if(r>.48)discard;
          float rings=sin(r*102.-clock*9.)*.5+.5;
          vec3 pool=mix(vec3(.006,.14,.15),vec3(.016,.52,.41),n*.63+.37*rings);
          pool+=vec3(.8,1.,.96)*(1.-smoothstep(.15,.37,r))*(n+.3);
          gl_FragColor=vec4(mix(pool,vec3(.46,.77,.77),fog),1.);
          return;
        }
        float fall=st.y+clock*.36;
        float drift=texture2D(flow,vec2(st.x*.09,fall*.06)).r;
        float x=st.x+.007*drift;
        float channel=texture2D(flow,vec2(x*.064,.1)).r;
        float spray=texture2D(flow,vec2(x*1.4,fall*.26)).r;
        float stream=texture2D(flow,vec2(x*.53,fall*.032)).r;
        float edge=min(st.x,1.-st.x);
        if(edge<.062*(.9-channel+drift*.25)||channel+.2*spray<.14)discard;
        float foam=(1.-smoothstep(.21,.48,st.y))*(.14+spray*.54);
        vec3 c=mix(vec3(.009,.125,.16),vec3(.71,1.08,1.22),.61*stream+.3*channel+.36*spray);
        c+=vec3(.69,.86,.92)*foam;
        gl_FragColor=vec4(mix(c,vec3(.46,.77,.77),fog),1.);
      }`,
  })
  material.addEventListener('dispose', () => flow.dispose())
  return material
}

// Three breaks in the canopy between the larger river crossings.
export const hills = [
  { d: 28, side: 1, height: 19, width: 9 },
  { d: 736, side: -1, height: 27, width: 7 },
  { d: 1852, side: 1, height: 16, width: 11 },
]

export function jungle(scene, maps, rand, rotation) {
  jumpDecks(scene)
  const clock = { value: 0 }
  const water = fallingWater(clock, rand)
  const palm = fronds(rand, true)
  const fern = fronds(rand, false)
  const bark = new T.CylinderGeometry(0.28, 0.55, 1, 7)
  const crown = new T.IcosahedronGeometry(1, 1)
  const canopy = label(256, 256, (c, w, h) => {
    c.fillStyle = '#749576'
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 3900; i++) {
      const value = Math.floor(90 + rand() * 165)
      c.fillStyle = 'rgb(' + value + ',' + value + ',' + value + ')'
      c.beginPath()
      c.ellipse(rand() * w, rand() * h, 2 + rand() * 6, 2.3, rand() * 3, 0, Math.PI * 2)
      c.fill()
    }
  })
  canopy.wrapT = canopy.wrapS = T.RepeatWrapping
  canopy.repeat.set(4, 3)
  canopy.anisotropy = 2
  const leaves = new T.MeshLambertMaterial({ map: canopy })
  const crag = new T.DodecahedronGeometry(1, 0)
  const stone = new T.BoxGeometry()
  const bracts = Array.from({ length: 7 }, (_, i) => {
    const petal = new T.OctahedronGeometry().scale(0.074, 0.28, 0.09)
    return petal.rotateZ(i % 2 ? 0.63 : -0.63).translate(i % 2 ? -0.08 : 0.08, i * 0.1, 0)
  })
  const bloom = mergeGeometries(bracts)
  const matte = new T.MeshLambertMaterial()
  const rock = new T.MeshLambertMaterial({ map: maps.rock })
  const inlay = light(0xffb33a, 2.6)
  const terrain = new T.MeshLambertMaterial({
    color: 0x60903d,
    map: maps.rock,
    side: T.DoubleSide,
  })
  const yAxis = vec(0, 1, 0)
  const temp = new T.Matrix4()
  const buckets = new Map()
  function plant(geo, mat, pos, w, h, depth, q, color) {
    let items = buckets.get(geo)
    if (!items) buckets.set(geo, (items = new Map()))
    if (!items.has(mat)) items.set(mat, [])
    temp.compose(pos, q, vec(w, h, depth))
    items.get(mat).push([temp.clone(), color])
  }
  function cascade(group, f, side, width, height) {
    const at = (u, x, y) => f.point(side * x, y).addScaledVector(f.forward, (u - 0.5) * width)
    const edge = (u) => 23 + Math.sin(u * 5) * 2
    const curtain = grid(40, 8, (u, v) => {
      const x = edge(u) + 5 * v ** 6 - 4 * (1 - v) ** 4
      return at(u, x, height * v - 22).toArray()
    })
    mesh(group, curtain, water)
    // Join the water to the cliff and break up the edge at the river.
    const q = rotation(f)
    for (let i = 0; i <= 8; i++) {
      const t = i / 8
      const x = edge(t)
      plant(crag, rock, at(t, x + 9, -4), 10, height * 0.78, 9, q, 0x628274)
      plant(crag, rock, at(t, x - 1, -f.p.y - 2), 4, 3.1, 5, q, 0x52726c)
    }
    const froth = grid(
      16,
      1,
      (u, v) =>
        at(u, edge(u) - 3.5 + 13 * (v - 0.5), 0)
          .setY(0.12)
          .toArray(),
      (u, v) => [u + 2, v],
    )
    mesh(group, froth, water)
  }

  // Align the falls with gravity even where the track banks or climbs.
  function hillside(group, { d, side, width, height }) {
    const f = road(d)
    const front = f.right.clone().multiplyScalar(-side).addScaledVector(f.forward, -0.52)
    front.setY(0).normalize()
    const across = yAxis.clone().cross(front)
    const q = new T.Quaternion().setFromRotationMatrix(
      new T.Matrix4().makeBasis(across, yAxis, front),
    )
    const centre = f.point(side * 18.6, -0.25)
    const at = (x, y, z) =>
      centre.clone().addScaledVector(across, x).addScaledVector(yAxis, y).addScaledVector(front, z)
    plant(crag, rock, at(0, height * 0.32, -9), width * 1.6, height, 9, q, 0x748373)
    plant(crag, rock, at(0, height - 2.3, -6), width, 3.2, 6.7, q, 0x859487)
    for (const dir of [-1, 1]) {
      plant(crag, rock, at(dir * width * 0.95, 3, -3), width * 0.55, height * 0.72, 5, q, 0x677c61)
      plant(crown, leaves, at(dir * width * 0.86, height * 0.93, -4), 6, 3, 5, q, 0x679e40)
      plant(
        fern.geometry,
        fern.material,
        at(dir * width * 0.53, height, -0.8),
        4,
        3,
        4,
        q,
        0xb3ff80,
      )
    }
    const stream = grid(18, 12, (u, v) => {
      const z = 1.1 + 2.3 * (1 - v) ** 3 - 4.6 * v ** 11 + 0.45 * Math.sin(14 * u)
      return at((u - 0.5) * width * (1.2 - v * 0.4), v * height - 0.2, z).toArray()
    })
    mesh(group, stream, water)
    const basin = grid(
      1,
      1,
      (u, v) => at((u - 0.5) * 17, 0, (v - 0.5) * 13 + 2).toArray(),
      (u, v) => [u + 2, v],
    )
    mesh(group, basin, water)
    for (let i = 0; i < 22; i++) {
      const angle = (i * Math.PI * 2) / 22
      const p = at(Math.cos(angle) * 7.7, -0.4, 2 + Math.sin(angle) * 5.7)
      const r = 0.8 + rand() * 1.3
      plant(crag, rock, p, r, r * 0.9, r, q, 0x627567)
      if (i % 4 === 0) plant(fern.geometry, fern.material, p, 2.8, 2.6, 2.8, q, 0xbfff9d)
    }
  }

  // Split plants into short stretches. Hidden stretches cost no draw calls,
  // even in the shadow pass. Share geometry and materials around the loop.
  const sectors = []
  const count = Math.ceil(length / 130)
  const span = length / count
  const pool = (s) => ramps.some((lip) => s > lip - 19 && s < lip + 117)
  const treeColors = [0x196345, 0x51852e, 0x258455, 0x174c37, 0x76a137]
  const leafColors = [0xd4fbaa, 0x8cead0, 0xf1ff8c, 0xb2ffba]
  for (let k = 0; k < count; k++) {
    const group = new T.Group()
    const start = k * span
    const end = start + span
    sectors.push({ group, start })
    scene.add(group)
    for (const hill of hills) if (hill.d >= start && hill.d < end) hillside(group, hill)
    for (const side of [-1, 1]) {
      const nearbyHill = hills.find(
        (hill) => hill.side === side && hill.d > start - 20 && hill.d < end + 20,
      )
      const ground = grid(
        6,
        36,
        (u, t, i) => {
          const d = start + t * span
          const f = road(d)
          const valley = pool(d)
          const basin = nearbyHill && Math.abs(d - nearbyHill.d) < 12 && i > 0 && i < 3
          const y = basin
            ? -3
            : valley
              ? -64 * Math.min(1, u * 6)
              : u * (17 + 8 * Math.sin(d * 0.05) + 4 * Math.sin(d * 0.29 + i))
          return f.point(side * (8.32 + u * 48), y - 0.21).toArray()
        },
        (u, t) => [u * 5, t * 14],
      )
      mesh(group, ground, terrain).receiveShadow = true
      for (let d = start; d < end; d += 3 + rand() * 2) {
        const f = road(d)
        const spin = new T.Quaternion().setFromAxisAngle(yAxis, rand() * Math.PI * 2)
        const valley = pool(d)
        if (nearbyHill && Math.abs(d - nearbyHill.d) < 10) continue
        if (!valley) {
          const size = 1.6 + rand() * 2.9
          plant(
            fern.geometry,
            fern.material,
            f.point(side * (10 + rand() * 3), -0.29),
            size,
            size,
            size,
            spin,
            leafColors[Math.floor(rand() * 4)],
          )
          if (rand() < 0.38) {
            for (let n = 0; n < 4; n++) {
              const h = 0.72 + rand() * 0.87
              const p = f
                .point(side * (9.5 + rand() * 1.5), h)
                .addScaledVector(f.forward, rand() * 2)
              const angle = new T.Quaternion().setFromAxisAngle(yAxis, rand() * 3)
              plant(bloom, matte, p, 1, 1, 1, angle, n % 2 ? 0xff4611 : 0xffa309)
              plant(
                bark,
                matte,
                p.addScaledVector(yAxis, -h / 2),
                0.094,
                h + 0.35,
                0.094,
                spin,
                0x72aa23,
              )
            }
          }
          // Low ferns grow along the verge, including under the flowering shrubs.
          const w = 1.1 + rand() * 1.5
          plant(
            fern.geometry,
            fern.material,
            f.point(side * 9.71, 0.17),
            w,
            w * 0.74,
            w,
            spin,
            0x80dbaa,
          )
          if (rand() < 0.54) {
            const h = 8.5 + rand() * 10
            const w = 4.7 + rand() * 4.8
            const foot = f.point(side * (11 + rand() * 7), -2)
            const head = foot
              .clone()
              .add(vec(0, h, 0))
              .addScaledVector(f.right, -side * rand() * 5)
            const dir = head.clone().sub(foot)
            const lean = new T.Quaternion().setFromUnitVectors(yAxis, dir.clone().normalize())
            plant(bark, matte, foot.lerp(head, 0.5), 1, dir.length(), 1, lean, 0x775336)
            plant(
              palm.geometry,
              palm.material,
              head,
              w,
              w,
              w,
              spin,
              leafColors[Math.floor(rand() * 4)],
            )
          }
        }
        if (rand() < 0.72) {
          const gorge = valley && Math.abs(d - ramps[1]) < 128
          const x = gorge ? 69 + rand() * 58 : valley ? 39 : 23 + rand() * 20
          const h = gorge ? 32 + rand() * 80 : 12 + rand() * 16 + (valley ? 36 : 0)
          const w = gorge ? 19 + rand() * 12 : 7 + rand() * 6
          plant(
            crag,
            rock,
            f.point(side * x, valley ? -6 : -1),
            w,
            h,
            w,
            spin,
            valley ? 0x759285 : 0x687e53,
          )
          for (let n = 0; n < 3; n++) {
            const p = f.point(
              side * (x + rand() * 10 - 6),
              h * (0.62 + rand() * 0.39) - (valley ? 6 : 0),
            )
            plant(
              crown,
              leaves,
              p,
              w * 1.1,
              3 + rand() * 6,
              w,
              spin,
              treeColors[Math.floor(rand() * 5)],
            )
          }
        }
      }
    }
    for (const lip of ramps) {
      if (lip < start || lip >= end) continue
      if (lip === ramps[1]) {
        // Broken piers mark the high viaduct across the open gorge.
        for (const side of [-1, 1]) {
          for (let i = 0; i < 6; i++) {
            const f = road(lip + i * 20)
            const x = side * 14
            const q = rotation(f)
            const h = 6 + Math.sin(i * 2.3 + side) * 6
            plant(stone, rock, f.point(x, h - 34), 5, 68, 5, q, 0x899277)
            plant(stone, rock, f.point(x, h), 6, 2, 6, q, 0x99a189)
            plant(stone, inlay, f.point(x, h - 2), 5.2, 0.23, 5.2, q, 0xffffff)
            plant(fern.geometry, fern.material, f.point(x, h + 1), 5, 3, 5, q, 0xdbfbad)
          }
        }
      } else if (lip === ramps[0]) {
        cascade(group, road(lip + 65), -1, 54, 65)
        cascade(group, road(lip + 94), 1, 32, 56)
      } else {
        cascade(group, road(lip + 46), 1, 24, 62)
        cascade(group, road(lip + 90), -1, 23, 51)
      }
    }
    // Stepped stone gates frame each approach, with gold inlays and hanging vines.
    for (const d of [61, 360, 940, 1320, 1810, 2140, 2395, 2550, 2590, 2750, length - 76]) {
      if (d < start || d >= end) continue
      const f = road(d)
      // Leave headroom even for an inverted rider at maximum jump height.
      if (pool(d)) f.p.y += 6
      const q = rotation(f)
      const block = (x, y, w, h, depth, gold = false) =>
        plant(stone, gold ? inlay : rock, f.point(x, y), w, h, depth, q, gold ? 0xffffff : 0x9da284)
      for (const side of [-1, 1]) {
        block(10.7 * side, -25, 4, 73, 4)
        for (const y of [2, 8, 10]) {
          block(10.7 * side, y, 4.6, 1.1, 4.6)
          block(10.7 * side, y + 0.35, 4.68, 0.13, 4.68, true)
        }
        block(9.7 * side, 10.9, 6.6, 1.6, 4)
      }
      block(0, 12.8, 26, 2.3, 4)
      block(0, 14.1, 26.5, 0.48, 4.5)
      block(0, 11.8, 22, 0.16, 4.1, true)
      const diamond = q
        .clone()
        .multiply(new T.Quaternion().setFromAxisAngle(vec(0, 0, 1), Math.PI / 4))
      plant(stone, rock, f.point(0, 13), 4.8, 4.8, 5, diamond, 0xb99a5f)
      plant(stone, inlay, f.point(0, 13), 2.5, 2.5, 5.1, diamond, 0xffffff)
      plant(stone, rock, f.point(0, 13), 1.6, 1.6, 5.2, diamond, 0x5d7560)
      for (let i = 0; i < 36; i++) {
        const x = (rand() > 0.5 ? 1 : -1) * (3 + rand() * 10)
        const h = 1 + rand() * 3.8
        plant(
          bark,
          matte,
          f.point(x, 14.4 - h / 2).addScaledVector(f.forward, -2.38),
          0.23,
          h,
          0.23,
          q,
          0x477628,
        )
        if (i % 3 === 0) plant(fern.geometry, fern.material, f.point(x, 14.2), 3, 2, 3, q, 0xbdff88)
      }
    }
    for (const [geo, materials] of buckets)
      for (const [mat, items] of materials) {
        const batch = new T.InstancedMesh(geo, mat, items.length)
        items.forEach(([matrix, color], i) => {
          batch.setMatrixAt(i, matrix)
          batch.setColorAt(i, new T.Color(color))
        })
        batch.castShadow = geo !== fern.geometry && geo !== bloom
        batch.computeBoundingSphere()
        group.add(batch)
      }
    buckets.clear()
  }
  return (distance, now) => {
    clock.value = now
    for (const { start, group } of sectors) {
      const ahead = wrap(start - distance + length / 2) - length / 2
      group.visible = ahead > -span - 60 && ahead < 390
    }
  }
}

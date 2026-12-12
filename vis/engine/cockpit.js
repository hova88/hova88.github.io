// Tight interior insert. All dimensions and pivots are in the same local frame
// as the coupe. The standard sectional cabin is reserved for the exterior cuts.
import * as T from '../../assets/vendor/three.js'
import { grain } from './paving.js'
import { canopyProfile } from './coachwork.js'
const { roof, sideLight } = canopyProfile('brake')
import {
  bar,
  batchMeshes,
  box,
  cells,
  cyl,
  group,
  ink,
  mesh,
  paint,
  pipe,
  random,
  sphere,
  surface,
  tau,
  lerp
} from './geometry.js'

function finish(col, metal = 0.08, rough = 0.61, scale = 1, env = 0.33) {
  const m = paint(col, metal, rough, { side: T.DoubleSide, envMapIntensity: env })
  m.onBeforeCompile = (program) => {
    program.uniforms.fibre = { value: grain() }
    program.vertexShader =
      'varying vec3 skin; \n' +
      program.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n skin=position;')
    program.fragmentShader =
      'varying vec3 skin;\nuniform sampler2D fibre;\n' +
      program.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        vec2 coord=skin.xy+skin.zz*vec2(.41,.885);
        vec3 fibreMix=texture2D(fibre,coord*${scale.toFixed(3)}).rgb;
        float fleck=(fibreMix.r+fibreMix.g+fibreMix.b-1.5);
        diffuseColor.rgb *= 1.0+fleck*.256;
      `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\n roughnessFactor+=fleck*.053;'
        )
  }
  m.customProgramCacheKey = () => 'fibre' + scale
  return m
}

function carInterior(car) {
  const g = group(car)
  const leather = finish(0x161616, 0.114, 0.61, 3.74, 0.34)
  const trim = finish(0x292725, 0.084, 0.71, 2.571, 0.32)
  const matt = finish(0x090809, 0.023, 0.776, 1.72, 0.24)
  const titanium = finish(0x615e55, 0.84, 0.358, 1.3, 0.31)
  const black = paint(0x0a0b0d, 0.677, 0.212, { side: T.DoubleSide, envMapIntensity: 0.223 })
  const brass = finish(0x897966, 0.9, 0.346, 3.41, 0.67)
  const light = ink(0xefbd85, 0.89)
  // The shoulder turns through the windscreen base and disappears
  // behind a continuous silk-metal reveal at the door.
  const sample = (n, fn) => Array.from({ length: n + 1 }, (_, k) => fn(k / n))
  const offset = (x) => Math.pow(Math.abs(x) / 0.81, 2)
  function path(profile, u, v) {
    const x = (u - 0.5) * 1.629
    const [y, z] = profile[Math.round(v * (profile.length - 1))]
    return [x, y + 0.016 * Math.sin(Math.PI * u) + 0.007 * offset(x), z + 0.078 * offset(x)]
  }
  function span(profile, paint) {
    surface(g, 64, profile.length - 1, (u, v) => path(profile, u, v), paint)
  }
  span(
    [
      [0.61, -0.913],
      [0.65, -1.17],
      [0.766, -1.274],
      [0.84, -1.247],
      [0.853, -1.189],
      [0.867, -1.06],
      [0.884, -0.924],
      [0.884, -0.895],
      [0.881, -0.875],
      [0.876, -0.859],
      [0.867, -0.851],
      [0.858, -0.848],
      [0.819, -0.855],
      [0.811, -0.913],
      [0.759, -0.917],
      [0.657, -0.937]
    ],
    leather
  )
  span(
    [
      [0.858, -0.853],
      [0.853, -0.817],
      [0.849, -0.812],
      [0.841, -0.81],
      [0.823, -0.824]
    ],
    matt
  )
  span(
    [
      [0.843, -0.814],
      [0.838, -0.81],
      [0.835, -0.793],
      [0.831, -0.788],
      [0.829, -0.789],
      [0.823, -0.811]
    ],
    titanium
  )
  span(
    [
      [0.816, -0.831],
      [0.811, -0.832],
      [0.802, -0.834],
      [0.787, -0.801],
      [0.777, -0.739],
      [0.772, -0.733],
      [0.765, -0.73],
      [0.732, -0.734],
      [0.715, -0.739],
      [0.703, -0.747],
      [0.682, -0.758],
      [0.664, -0.81],
      [0.603, -0.823]
    ],
    leather
  )
  span(
    [
      [0.818, -0.831],
      [0.813, -0.827],
      [0.806, -0.826],
      [0.802, -0.828],
      [0.793, -0.817]
    ],
    black
  )
  for (const [y, z, r, metal] of [
    [0.827, -0.794, 0.0015, brass],
    [0.82, -0.822, 0.00074, light],
    [0.783, -0.785, 0.0016, brass],
    [0.875, -0.859, 0.00115, trim],
    [0.877, -0.864, 0.00068, matt]
  ]) {
    pipe(
      g,
      sample(52, (u) => path([[y, z]], u, 0)),
      r,
      metal,
      68,
      6
    )
  }
  for (const s of [-1, 1]) {
    const door = [
      [0.88, 0.652],
      [0.88, 0.863],
      [0.866, 0.878],
      [0.848, 0.886],
      [0.796, 0.888],
      [0.782, 0.885],
      [0.765, 0.876],
      [0.734, 0.859],
      [0.724, 0.851],
      [0.722, 0.84],
      [0.722, 0.833],
      [0.735, 0.823],
      [0.762, 0.818],
      [0.749, 0.799],
      [0.727, 0.794],
      [0.72, 0.791],
      [0.718, 0.785],
      [0.724, 0.764],
      [0.728, 0.713],
      [0.769, 0.609],
      [0.82, 0.581]
    ]
    const d = (u, v, up = 0) => {
      const z = u * 1.426 - 1.183
      const [x, y] = door[v]
      const roll = -0.018 + 0.005 * Math.sin(2.3 * u)
      return [s * (x - 0.036 * (1 - u) ** 4 + 0.011 * u), y - roll + up, z]
    }
    for (const [lo, hi, mat] of [
      [0, 10, leather],
      [10, 14, matt],
      [14, 17, brass],
      [17, 20, trim]
    ]) {
      surface(g, 32, hi - lo, (u, v) => d(u, Math.round(lerp(lo, hi, v))), mat)
    }
    for (const [v, mat, r] of [
      [6, trim, 0.00135],
      [9, trim, 0.00125],
      [10, brass, 0.0016],
      [11, light, 0.00069],
      [14, black, 0.0023],
      [15, titanium, 0.0024]
    ]) {
      pipe(
        g,
        sample(42, (u) => d(u, v)),
        r,
        mat,
        46,
        6
      )
    }
    // Wrap the steel rail between the windscreen seam and the side light.
    const front = (u, v) => {
      const z = -0.931 + 1.299 * u
      const lower = sideLight(s, z, 0.748),
        upper = roof(s, z, 0.958)
      const weight = 0.5 - 0.5 * Math.cos(v * Math.PI)
      const bevel = 0.013 + 0.035 * Math.sin(Math.PI * v)
      return [
        lerp(lower[0], upper[0], weight) - s * bevel,
        lerp(lower[1], upper[1], weight) - 0.013 - bevel * 0.371,
        lerp(lower[2], upper[2], weight) + 0.017 * Math.sin(Math.PI * v)
      ]
    }
    for (const [lo, hi, mat] of [
      [0, 0.161, matt],
      [0.161, 0.884, leather],
      [0.884, 1, matt]
    ]) {
      surface(g, 64, 9, (u, v) => front(u, lerp(lo, hi, v)), mat)
    }
    for (const at of [0.161, 0.21, 0.864, 0.884])
      pipe(
        g,
        sample(64, (u) => front(u, at)),
        at === 0.161 ? 0.00195 : 0.00082,
        at === 0.21 ? trim : matt,
        71,
        6
      )
    for (const w of [0, 1]) {
      surface(
        g,
        64,
        2,
        (u, v) => {
          const a = front(u, w),
            z = -0.931 + 1.299 * u
          const b = w ? roof(s, z, 0.957) : sideLight(s, z, 0.731)
          return a.map((x, i) => lerp(x, b[i], v))
        },
        matt
      )
    }
    // Padded lining at the upper edge of the windscreen.
    surface(
      g,
      32,
      12,
      (u, v) => {
        const [x, y, z] = roof(s, -0.314 + v * 0.156, u)
        return [x, y - 0.021 - 0.023 * Math.sin(v * 3.14), z]
      },
      leather
    )
    surface(
      g,
      28,
      3,
      (u, v) => {
        const [x, y, z] = roof(s, -0.319, u)
        return [x, y - 0.022 * v, z]
      },
      matt
    )
    // A fabric-covered sail panel and brushed housing around the wing mirror.
    const sail = [
      [0.798, 0.878, -1.03],
      [0.771, 0.967, -0.747],
      [0.785, 0.909, -0.553],
      [0.783, 0.89, -0.471]
    ]
    const curve = new T.CatmullRomCurve3(sail.map((p) => new T.Vector3(...p)))
    surface(
      g,
      17,
      5,
      (u, v) => {
        const a = curve.getPoint(u)
        return [s * (a.x - 0.019 * Math.sin(v * Math.PI)), lerp(0.831, a.y, v), a.z]
      },
      matt
    )
    pipe(
      g,
      sail.map(([x, y, z]) => [s * x, y, z]),
      0.003,
      black,
      28,
      9
    )
  }

  // Wheel, concealed stalks, stitched leather on the inner radius.
  const pivot = group(g, [-0.414, 0.796, -0.592])
  pivot.rotation.x = -0.308
  const arc = (u, r = 0, z = 0) => {
    const a = u * tau
    return [(r + 0.166) * Math.sin(a), (0.161 + r) * Math.cos(a), z]
  }
  surface(
    pivot,
    150,
    28,
    (u, v) => {
      const [x, y, z] = arc(u, 0.0165 * Math.cos(tau * v), 0.0199 * Math.sin(tau * v))
      return [x, y, z]
    },
    leather
  )
  for (const [r, z, mat] of [
    [-0.014, 0.011, matt],
    [-0.013, 0.0125, trim],
    [-0.015, 0.008, matt]
  ]) {
    pipe(
      pivot,
      sample(112, (u) => arc(u, r, z)),
      0.00133,
      mat,
      142,
      6
    )
  }
  for (let i = 0; i < 172; i++) {
    bar(pivot, arc((i + 0.06) / 172, -0.015, 0.0093), arc((i + 0.52) / 172, -0.013, 0.012), 0.00049, brass, 5)
  }
  box(pivot, [0, 0, 0.007], [0.152, 0.106, 0.086], leather, 0.037)
  box(pivot, [0, 0.006, 0.055], [0.019, 0.019, 0.006], black, 0.002)
  bar(pivot, [0, 0, 0], [0, 0, -0.271], 0.051, black, 24)
  for (const sign of [-1, 1]) {
    box(pivot, [sign * 0.123, 0.006, 0.009], [0.087, 0.062, 0.044], black, 0.017)
    box(pivot, [sign * 0.114, 0.009, 0.032], [0.046, 0.029, 0.008], matt, 0.006)
    box(pivot, [sign * 0.123, -0.016, 0.032], [0.079, 0.004, 0.004], titanium, 0.002)
    bar(pivot, [sign * 0.026, 0.004, -0.092], [sign * 0.181, 0.034, -0.058], 0.009, leather)
    bar(pivot, [sign * 0.149, 0.029, -0.068], [sign * 0.212, 0.041, -0.048], 0.015, trim, 24)
    bar(pivot, [sign * 0.179, 0.035, -0.058], [sign * 0.182, 0.035, -0.057], 0.016, titanium, 24)
    bar(pivot, [sign * 0.061, -0.019, 0], [sign * 0.024, -0.16, 0], 0.009, brass)
  }
  const screen = group(g, [0.004, 0.847, -0.769])
  screen.rotation.x = -0.16
  box(screen, [0, 0, 0], [0.318, 0.145, 0.027], titanium, 0.013)
  box(screen, [0, 0.001, 0.004], [0.315, 0.141, 0.025], black, 0.011)
  return batchMeshes(g)
}
export function cockpit(car) {
  const skin = car.children[0].children.find((o) => o.material?.name === 'deck')
  const geo = skin.geometry
  const ids = Array.from(geo.index.array)
  const front = geo.clone()
  const use = []
  for (let k = 0; k < ids.length; k += 3) {
    if (geo.attributes.position.getZ(ids[k]) < -0.958) use.push(ids[k], ids[k + 1], ids[k + 2])
  }
  front.setIndex(use)
  const bonnet = skin.material.clone()
  bonnet.color.set(0x484e52)
  bonnet.envMapIntensity = 0.17
  bonnet.clearcoat = 0.061
  bonnet.roughness = 0.358
  mesh(car, front, bonnet)
  carInterior(car)
  const wind = laminated(true),
    side = laminated(false)
  for (const s of [-1, 1]) {
    surface(car, 57, 41, (u, v) => roof(s, lerp(-0.947, -0.317, u), v), wind)
    surface(car, 64, 22, (u, v) => sideLight(s, lerp(-0.942, 0.213, u), 0.753 * v), side)
    // Camera pod. Its surround, cover glass and actual lens are separate
    // surfaces. The dark aperture is visible in the side window.
    const frame = group(car, [s * 1.019, 0.995, -0.563])
    frame.rotation.y = -s * 0.461
    const edge = paint(0x111212, 0.36, 0.159)
    const rim = paint(0x665f53, 0.88, 0.248)
    const lens = paint(0x080c11, 0.92, 0.137, { envMapIntensity: 0.123 })
    const cap = sphere(frame, [0, 0, -0.016], 1, edge)
    cap.scale.set(0.092, 0.034, 0.032)
    const surround = sphere(frame, [0, 0, 0.005], 1, rim)
    surround.scale.set(0.079, 0.027, 0.014)
    const optic = sphere(frame, [0, 0, 0.011], 1, lens)
    optic.scale.set(0.076, 0.024, 0.014)
    const pick = group(frame, [s * 0.039, 0, 0.024])
    const trim = sphere(pick, [0, 0, 0], 0.0139, rim)
    trim.scale.z = 0.27
    sphere(pick, [0, 0, 0.002], 0.0115, edge).scale.z = 0.39
    sphere(pick, [0, 0, 0.005], 0.009, paint(0x203645, 0.792, 0.132)).scale.z = 0.437
    sphere(pick, [s * 0.003, 0.004, 0.008], 0.0014, ink(0xd7ebea))
    box(frame, [-s * 0.031, 0, 0.025], [0.024, 0.0018, 0.002], ink(0xf9b66e))
  }
  return driverDisplay(car)
}
export function horizon(g) {
  const geo = []
  const walls = []
  const rnd = random(84)
  for (let col = 0; col < 4; col++) {
    const l = 15 + rnd() * 5
    const x = -27.5 - l * 0.5 - col * 20
    const z = -36 + rnd() * 3.5
    const height = col === 0 ? 7 : 9 + rnd() * 14
    const c = [0x685e53, 0x514a44, 0x96867c, 0x343737][col]
    geo.push([[x, height / 2, z], [l, height, 14], c])
    geo.push([[x, 1.85, z + 7.7], [l - 0.36, 3.74, 1.418], 0x24211d])
    geo.push([[x, 3.842, z + 8.137], [l, 0.353, 2.73], c])
    for (let i = 0; i < 13; i++) {
      const dx = ((i - 6) * (l - 0.42)) / 13
      geo.push([[x + dx, 2, z + 8.321], [0.064, 3.93, 0.23], c])
      geo.push([[x + dx, height * 0.5 + 2, z + 7], [0.172, height - 4, 0.809], c])
    }
    for (let h = 5.773; h < height - 1; h += 3.448)
      walls.push([[x, h, z + 7], [l - 0.432, 2.11, 0.251], 0x272320])
  }
  gallery(geo, walls)
  // Balustrades, service road and sheltered stop at the far edge of the view.
  const beams = group(g)
  const finish = paint(0x4c4740, 0.682, 0.378)
  const tile = paint(0x9b8776, 0.26, 0.349)
  const plants = paint(0x7e6345, 0.012, 0.7)
  for (const x of [-62, -48, -32, -24.7, -15.38, -12.62]) {
    const at = -22.01
    const h = x > -23 ? 1.14 : 5.77
    cyl(beams, [x, h * 0.5 + 0.15, at], 0.048, h, finish, 14, 0.061)
    cyl(beams, [x, 0.377, at], 0.086, 0.501, finish, 18)
    if (h > 2) {
      bar(beams, [x, h + 0.125, at], [x, h + 0.125, at + 1.486], 0.043, finish)
      box(beams, [x, h + 0.122, at + 1.228], [0.184, 0.113, 0.716], tile, 0.033)
    } else cyl(beams, [x, h + 0.038, at], 0.05, 0.061, tile)
  }
  for (const x of [-21, -38, -16.81, -32.5]) {
    const z = x === -16.81 || x === -32.5 ? -11.558 : -23.244
    box(beams, [x, 0.411, z], [4.26, 0.53, 1.004], tile)
    for (let i = 0; i < 181; i++) {
      const pos = [x + 4 * (rnd() - 0.5), 0.669, z + 0.768 * (rnd() - 0.5)]
      const h = 0.21 + rnd() * 0.488
      const v = [pos[0] + rnd() * 0.527, pos[1] + h, pos[2] + rnd() * 0.135]
      bar(beams, pos, v, 0.011 + rnd() * 0.011, plants, 4)
    }
  }
  for (let j = 0; j < 2; j++) {
    const z = -3.31 + j * 3.123
    const x = -8.951
    box(beams, [x, 0.328, z], [1.232, 0.397, 3.076], tile, 0.026)
    box(beams, [x, 0.538, z], [1.13, 0.029, 2.98], finish)
    for (let i = 0; i < 410; i++) {
      const pos = [x + 0.86 * (rnd() - 0.5), 0.535, z + (rnd() - 0.5) * 2.912]
      const h = 0.174 + rnd() * 0.648
      const v = [pos[0] + rnd() * 0.31, pos[1] + h, pos[2] + rnd() * 0.23]
      bar(beams, pos, v, 0.009 + rnd() * 0.007, plants, 3)
    }
  }
  for (let j = 0; j < 4; j++) {
    const x = -25.42 - j * 1.835
    geo.push([[x, 1.535, -25.587], [0.075, 2.81, 0.123], 0x201e1b])
    if (j < 3) walls.push([[x - 0.917, 1.562, -25.586], [1.839, 2.191, 0.04], 0x463f34])
  }
  geo.push([[-28.17, 2.856, -24.683], [6.136, 0.149, 2.145], 0x3a3430])
  geo.push([[-28.17, 0.581, -24.729], [3.415, 0.091, 0.525], 0x583c26])
  for (const s of [-1, 1]) geo.push([[-28.17 + s * 1.299, 0.328, -24.729], [0.094, 0.466, 0.482], 0x252424])
  bar(beams, [-31, 2.749, -23.796], [-25.34, 2.749, -23.796], 0.018, ink(0xffdda3))
  batchMeshes(beams)
  for (const mesh of beams.children) {
    mesh.castShadow = true
    mesh.receiveShadow = true
  }
  const lit = cells(g, geo, 1, { lit: true })
  lit.receiveShadow = true
  const glass = cells(g, walls, 1, { lit: true })
  glass.material.metalness = 0.882
  glass.material.roughness = 0.147
}

function laminated(front) {
  const mat = new T.ShaderMaterial({
    defines: front ? { FRONT: 1 } : {},
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: { fibre: { value: grain() } },
    vertexShader: `
      varying vec3 n,eye,p;
      varying vec2 at;
      void main(){
        p=position;
        n=mat3(modelMatrix)*normal;
        at=uv;
        vec4 world=modelMatrix*vec4(p,1.);
        eye=world.xyz-cameraPosition;
        gl_Position=projectionMatrix*viewMatrix*world;
      }
    `,
    fragmentShader: `
      varying vec3 n,eye,p;
      varying vec2 at;
      uniform sampler2D fibre;
      void main() {
        vec3 view=normalize(eye);
        vec3 N=normalize(n);
        float glancing=1.-abs(dot(view,N));
        vec3 reflected=reflect(view,N);
        vec3 noise=texture2D(fibre,at*vec2(1.8,3.4)).rgb;
        float fresnel=.029+.378*pow(glancing,4.);
        vec3 shine=vec3(.119,.151,.173);
        float alpha=.041+fresnel;
        float rim=0.;
        #ifdef FRONT
          float dist=min(min(.83*at.x,(1.-at.x)*.78),1.-at.y);
          float dots=length(fract(at*vec2(81.,96.))-.5);
          float seal=1.-smoothstep(.009,.013,dist);
          float frit=(1.-smoothstep(.009,.039,dist))*(1.-smoothstep(.225,.402,dots));
          rim=max(seal,frit);
          // Estimate the reflection of the dash rail in the near glass.
          vec3 dash=p+reflected*max(0.,(p.y-.863)/max(.001,-reflected.y));
          float trim=abs(dash.z+.789-.085*dash.x*dash.x);
          float cord=(1.-smoothstep(.001,.034,trim))*(1.-smoothstep(.66,.8,abs(dash.x)));
          shine+=vec3(.206,.17,.145)*cord;
          alpha+=cord*.072;
          shine*=.77+.23*smoothstep(.12,.43,at.x);
        #else
          float dist=min(at.y,1.-at.y);
          rim=1.-smoothstep(.011,.042,dist);
          shine*=.57+.16*smoothstep(.02,.31,dist);
          alpha+=.021;
        #endif
        float sheen=pow(max(0.,dot(view,normalize(vec3(-.93,.28,-.65)))),11.);
        shine+=sheen*vec3(.332,.199,.113);
        alpha+=.021*noise.r+.061*sheen;
        gl_FragColor=vec4(mix(shine,vec3(.008,.008,.009),rim),mix(alpha,.998,rim));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  return mat
}

function driverDisplay(car) {
  if (typeof document === 'undefined') return () => {}
  const display = document.createElement('canvas')
  display.width = 576
  display.height = 232
  const ctx = display.getContext('2d')
  const face = new T.CanvasTexture(display)
  face.colorSpace = T.SRGBColorSpace
  const screen = group(car, [0.004, 0.847, -0.769])
  screen.rotation.x = -0.16
  mesh(screen, new T.PlaneGeometry(0.294, 0.118), ink(0xffffff, 1, { map: face }), [0, 0, 0.0173])
  let prior = -1
  return (speed) => {
    const kph = Math.round(speed * 3.6)
    if (prior === kph) return
    prior = kph
    ctx.fillStyle = '#10161a'
    ctx.fillRect(0, 0, 576, 232)
    ctx.fillStyle = '#121719'
    ctx.fillRect(1, 1, 223, 231)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#d9ddd8'
    ctx.font = '340 108px "DM Sans",sans-serif'
    ctx.fillText(String(kph), 112, 129)
    ctx.font = '400 21px "DM Sans",sans-serif'
    ctx.fillStyle = '#adb0ae'
    ctx.fillText('km/h', 112, 178)
    ctx.lineWidth = 3
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(409 + s * 18, 56)
      ctx.lineTo(409 + s * 123, 232)
      ctx.strokeStyle = '#7d8685'
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.moveTo(409, 54)
    ctx.lineTo(409, 196)
    ctx.strokeStyle = '#7dc9c2'
    ctx.lineWidth = 7
    ctx.stroke()
    ctx.fillStyle = '#c8cbc9'
    ctx.beginPath()
    ctx.roundRect(385, 143, 48, 67, 11)
    ctx.fill()
    ctx.fillStyle = '#283338'
    ctx.fillRect(389, 159, 40, 37)
    face.needsUpdate = true
  }
}

// Low arcades face the long side street. The near corner is cut away
// to preserve a clear sightline across the stripes as the driver turns.
function gallery(stone, glass) {
  const travertine = 0x8e8171
  const bronze = 0x38332f
  const rnd = random(42)
  for (let i = 0; i < 5; i++) {
    const width = i ? 14.68 : 15.98
    const x = i ? -36.23 - (i - 1) * 16.63 : -18.556
    const z = i ? -9.3 - rnd() * 0.78 : -6.04
    const roof = i ? 6.8 + rnd() * 9.27 : 6.535
    const cap = i % 2 ? 0x655d52 : travertine
    const room = width - 3
    stone.push([[x, roof * 0.5, z + 6.471], [room, roof, 10.16], cap])
    // A blade wall overhangs the lower glass by more than a metre.
    stone.push([[x, roof - 1.578, z + 0.777], [width, 3.148, 3.313], cap])
    stone.push([[x, roof - 3.163, z + 0.641], [width, 0.036, 2.814], bronze])
    stone.push([[x, roof - 3.245, z + 0.691], [width - 0.398, 0.153, 2.594], 0x5d4835])
    for (let j = 0; j <= 9; j++) {
      const dx = (j / 9 - 0.5) * (width - 0.052)
      stone.push([[x + dx, roof - 1.579, z - 0.881], [0.013, 3.121, 0.008], 0x524739])
    }
    glass.push([[x, 1.855, z + 1.389], [room - 0.258, 2.93, 0.043], 0x333333])
    for (let j = -4; j <= 4; j++) {
      const dx = (room / 9) * j
      stone.push([[x + dx, 1.839, z + 1.34], [0.072, 2.962, 0.203], bronze])
      if (i === 0 && j > 0)
        for (let k = 0; k < 5; k++)
          stone.push([[x + dx + k * 0.254, 1.84, z + 0.624], [0.082, 2.974, 0.327], 0x715745])
    }
    for (const s of [-1, 1]) {
      stone.push([[x + s * (room * 0.5 + 0.51), 1.791, z + 0.424], [0.321, 3.18, 1.399], cap])
    }
    if (!i) {
      const face = x + room * 0.5
      // Timber sun screens turn the corner into the near arcade.
      glass.push([[face + 0.033, 1.824, z + 6.34], [0.083, 2.996, 9.218], 0x373431])
      for (let j = 0; j < 36; j++) {
        const at = z + 1.806 + j * 0.265
        const height = j % 6 === 0 ? 6.388 : 2.933
        stone.push([[face + 0.091, 0.31 + height / 2, at], [0.271, height, 0.046], j % 6 ? 0x645343 : bronze])
      }
      for (const h of [0.255, 3.257, 3.324])
        stone.push([[face + 0.069, h, z + 6.791], [0.46, 0.063, 10.148], bronze])
      stone.push([[face + 0.144, 3.171, z + 6.41], [0.116, 0.018, 8.91], 0xe7c6a1])
      stone.push([[face + 0.186, 0.21, z + 5.91], [1.232, 0.173, 11.44], cap])
    }
    if (i)
      for (let k = 4.7; k < roof - 3.768; k += 3.125)
        glass.push([[x, k, z + 1.403], [room - 0.6, 2.04, 0.089], 0x332f2b])
    for (let j = 0; j < 3; j++)
      stone.push([[x, 0.215 + j * 0.067, z - 0.351 + j * 0.372], [width, 0.15 + j * 0.081, 1.787], cap])
  }
}

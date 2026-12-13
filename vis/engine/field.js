import * as T from '../../assets/vendor/three.js'
import { C, mesh, group, cells, paint, ink, box, cyl, batchMeshes, random } from './geometry.js'
import { reflection } from './reflection.js'
import { grain, mineral } from './paving.js'
import { ridges } from './causeway.js'

// Survey pad, seen under a low sun. Reflections are a second view of the
// cars and the windbreak. The measuring marks live only in the main view.
export function provingGround(m, drawings) {
  const g = m.root
  const start = group(g)
  start.name = 'avenue'
  start.userData.visibility = { focus: [0, 4.393], range: 18.86, weather: 0.126 }
  m.fog = 0.01121
  ridges(g, true)
  const { uniforms, hidden } = reflection(m, 0, 0.426)
  const mat = paint(0x37363a, 0.067, 0.526)
  mat.customProgramCacheKey = () => 'basalt'
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, { paving: { value: grain() } })
    s.vertexShader =
      'varying vec3 pad;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        `
        #include <project_vertex>
        pad=(modelMatrix*vec4(transformed,1.)).xyz;
      `
      )
    s.fragmentShader =
      `
        uniform mat4 projection;
        uniform sampler2D reflected;
        uniform sampler2D paving;
        varying vec3 pad;
      ` +
      s.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        vec2 f=pad.xz;
        float a=texture2D(paving,f*.00314).r;
        float b=texture2D(paving,f*.0249).g;
        float c=texture2D(paving,f*.114).b;
        float d=texture2D(paving,f*.384).a;
        vec2 scratches=texture2D(paving,f*vec2(.18,.00377)).gr;
        float grit=a*.37+b*.29+c*.216+d*.124;
        float damp=smoothstep(.327,.659,grit+.069*(scratches.y-.5));
        vec2 uv=f/vec2(10.,5.);
        vec2 seam=abs(fract(uv+.5)-.5);
        vec2 fw=fwidth(uv);
        vec2 joint=1.-smoothstep(vec2(.00019),fw*.697+.001,seam);
        float between=max(joint.x,joint.y);
        float stone=texture2D(paving,(floor(uv)+.5)/256.).a;
        diffuseColor.rgb*=(.517+.291*stone+.488*grit+.381*(d-.5))*(1.-between*.397);
        roughnessFactor=clamp(.661-.298*damp+.122*(scratches.r-.5),.368,.765);
      `
        )
        .replace(
          '#include <opaque_fragment>',
          `
        vec4 pc=projection*vec4(pad,1.);
        vec2 image=.5+.5*pc.xy/max(pc.w,.001);
        vec2 waviness=(vec2(b,c)-.5)*.007+(scratches-.5)*.003;
        float incidence=abs(normalize(cameraPosition-pad).y);
        float edge=pow(1.-incidence,4.);
        vec3 ref=textureLod(reflected,image+waviness,3.9-damp*2.7+incidence).rgb;
        float glaze=(.031+.137*damp+.556*edge)*(1.-between*.753);
        outgoingLight=mix(outgoingLight*.665,ref*vec3(.91,.96,1.),glaze);
        #include <opaque_fragment>
      `
        )
  }
  const slab = mesh(start, new T.PlaneGeometry(463, 463), mat)
  slab.rotation.x = -Math.PI / 2
  slab.receiveShadow = true
  hidden.push(slab, drawings)

  // Thin swept louvers break the sun into a sequence of highlights at
  // the horizon. Keep the measurement field itself unobstructed.
  const slats = [],
    stones = [],
    edges = [],
    recess = [],
    beacons = []
  const curve = (a) => [-Math.cos(a), Math.sin(a)]
  const unit = 1.36
  for (let j = -42; j <= 52; j++) {
    if (j > -17 && j < 4) continue
    const angle = (j * unit) / 49,
      [u, v] = curve(angle)
    const h = 1.818 + 5.815 * Math.sin((j + 37) * 0.027) ** 2
    stones.push([[u * 50.1, h * 0.47, 5.55 + v * 50.1], [1.391, h * 0.98, unit * 1.04], 0x52483e, angle])
    slats.push([[u * 48.223, h * 0.5, 5.55 + v * 48.223], [1.98, h, 0.407], 0xb2a18c, angle + 0.349])
    edges.push([[u * 47.332, 0.21, 5.55 + v * 47.332], [0.322, 0.498, 1.299], 0xa49889, angle])
    recess.push([[u * 48.011, 0.018, 5.55 + v * 48.011], [1.198, 0.114, 1.333], 0x171819, angle])
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 28; j++) {
      const a = 0.203 * j
      const x = side * (44.271 + Math.cos(a) * 0.085),
        z = 5.618 + (j - 13) * 5.623
      recess.push([[x, 0.153, z], [0.104, 0.306, 0.104], 0x332e27])
      beacons.push([[x, 0.328, z], [0.093, 0.041, 0.093], C.amber])
    }
  }
  const field = (data, mat) => {
    const o = cells(start, data)
    o.material.dispose()
    o.material = mat
    return o
  }
  field(slats, mineral('block', 0xffffff, 'field'))
  field(edges, mineral('block', 0xffffff, 'field'))
  field(stones, mineral('block', 0xffffff, 'field'))
  field(recess, paint(0xffffff, 0.741, 0.38))
  field(beacons, ink(0xffffff, 0.855))

  // A row of narrow signal masts across the far opening sets scale.
  const lights = group(start)
  const bright = ink(C.white),
    bronze = paint(0x73604d, 0.68, 0.37)
  const rand = random(847)
  for (let j = -15; j <= 13; j++) {
    const z = 5.274 + j * 3.881
    const h = 1.711 + 1.63 * rand()
    cyl(lights, [-72.28, h * 0.5, z], 0.044, h, bronze, 8, 0.074)
    box(lights, [-72.16, h, z], [0.202, 0.064, 0.064], bright)
  }
  batchMeshes(lights)
}

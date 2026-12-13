import * as T from '../../assets/vendor/three.js'
import { add, paint, group, box, surface, batchMeshes, ink, clamp } from './geometry.js'
import { reflection } from './reflection.js'
import { mineral, grain } from './paving.js'

// A road-sized set. The analytical centreline is sampled in metres by
// the lesson. Its tangent determines the banking profile, edge lines and
// the local orientation of every post; extend only beyond the measured arc.
function roadFrame(path) {
  const points = path.map(([x, , z]) => new T.Vector3(x, 0, z))
  const spine = new T.CatmullRomCurve3(points)
  const length = spine.getLength()
  const low = spine.getTangentAt(0),
    high = spine.getTangentAt(1)
  const frame = (d) => {
    const t = clamp(d / length)
    const p = spine.getPointAt(t)
    const tangent = d < 0 ? low : d > length ? high : spine.getTangentAt(t)
    if (d < 0 || d > length) p.addScaledVector(tangent, d < 0 ? d : d - length)
    return {
      at: (r = 0, h = 0) => [p.x + r * tangent.z, h, p.z - r * tangent.x],
      yaw: Math.atan2(-tangent.x, -tangent.z)
    }
  }
  return { frame, length }
}

function tide(scene, g, desert, haze) {
  const water = desert ? null : reflection(scene, -6.8, 0.31)
  const mat = paint(desert ? 0x645449 : 0x1e3438, 0.11, 0.47, { side: T.DoubleSide })
  mat.customProgramCacheKey = () => (haze ? 'basin' : desert ? 'salt' : 'tide')
  mat.transparent = haze
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRipple = { value: grain() }
    if (water) Object.assign(shader.uniforms, water.uniforms)
    shader.vertexShader =
      'varying vec3 vHorizon;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      vHorizon=(modelMatrix*vec4(transformed,1.)).xyz;
    `
      )
    shader.fragmentShader =
      'uniform sampler2D reflected;uniform mat4 projection;varying vec3 vHorizon;\nuniform sampler2D uRipple;\n' +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `
      #include <normal_fragment_maps>
      vec2 q=vHorizon.xz;
      vec3 wind=normalize(vec3(.891,.0,-.472));
      vec2 b=vec2(dot(q,wind.xz),dot(q,wind.zx*vec2(-1.,1.)));
      float openWater=texture2D(uRipple,b*.000251).r;
      float crest=texture2D(uRipple,b*vec2(.0049,.00097)).g;
      vec2 m=texture2D(uRipple,b*vec2(.0154,.0033)).ra-.5;
      vec2 l=texture2D(uRipple,b*vec2(.046,.013)).bg-.5;
      vec2 v=texture2D(uRipple,b*.132).rg-.5;
      float basin=.48*openWater+.27*crest+.25*(m.x+.5);
      float dist=distance(cameraPosition,vHorizon);
      ${
        desert
          ? `
        diffuseColor.rgb*=.54+.56*basin+.32*(l.x+.5)+.27*v.y;
        float crust=smoothstep(.56,.83,basin+.13*l.x);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.222,.196,.173),crust*.67);
        normal=normalize(normal+mat3(viewMatrix)*vec3(.212*l.x,0.,.26*l.y));
      `
          : `
        vec2 wave=(m*.278+l*.186+v*.204)*(.24+.89*basin);
        vec3 local=normalize(vec3(wave.x,.99,wave.y));
        normal=normalize(mat3(viewMatrix)*local);
        vec3 eye=normalize(cameraPosition-vHorizon);
        vec3 ray=reflect(-eye,local);
        float shimmer=pow(max(.0,dot(ray,normalize(vec3(-1.,.278,.329)))),131.);
        float fresnel=pow(1.-max(.0,dot(eye,local)),2.);
        vec3 sky=mix(vec3(.68,.536,.38),vec3(.058,.086,.109),smoothstep(.013,.615,ray.y));
        diffuseColor.rgb*=.314+.886*basin;
        vec4 uvR=projection*vec4(vHorizon,1.);
        vec2 uvS=uvR.xy/uvR.w*.5+.5+vec2(.018,.045)*wave;
        vec3 reflectedScene=texture2D(reflected,clamp(uvS,.001,.999),1.17).rgb;
        float weight=clamp(1.-1.5*length(reflectedScene),.026,1.);
        diffuseColor.rgb*=1.-.47*weight;
        diffuseColor.rgb+=(reflectedScene*.68+sky*.088)*(fresnel*.71+.043)+vec3(1.,.658,.384)*shimmer*1.63*(1.-.98*weight);
      `
      }
      diffuseColor.rgb*=.74+.26*smoothstep(0.,48.,dist);
      ${haze ? 'diffuseColor.a*=1.-smoothstep(52.,178.,dist);' : ''}
    `
      )
  }
  const field = add(g, new T.Mesh(new T.PlaneGeometry(430, 430), mat), [0, desert ? -3.26 : -6.8, 0])
  field.rotation.x = -Math.PI / 2
  field.receiveShadow = true
  if (haze) field.renderOrder = -8
  if (water) water.hidden.push(field)
}

// Project layered atmospheric ridges beyond the physical set. A silhouette
// is evaluated in ray space at each distance, so a low panning shot never
// exposes the tessellation of an enormous low-poly backdrop.
export function ridges(g, desert) {
  const dome = new T.Mesh(
    new T.SphereGeometry(1, 32, 20),
    new T.ShaderMaterial({
      depthWrite: false,
      side: T.BackSide,
      toneMapped: false,
      uniforms: { uRock: { value: grain() }, sand: { value: desert ? 1 : 0 } },
      vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w;
      }
    `,
      fragmentShader: `
      uniform sampler2D uRock;
      varying vec3 ray;
      uniform float sand;
      float ridge(vec2 p){
        float x=texture2D(uRock,p*.0068).x;
        float y=texture2D(uRock,p*.0246).g;
        float z=texture2D(uRock,p*.114).b;
        float w=texture2D(uRock,p*.427).a;
        float q=texture2D(uRock,p*.988).x;
        return .64*x+.23*y+.092*z+.03*w+.008*q;
      }
      void main(){
        vec3 v=normalize(ray);
        float e=max(v.y,.0);
        float f=max(.0,dot(v,normalize(vec3(-1.,.131,.32))));
        vec3 horizon=mix(vec3(.529,.381,.239),vec3(.703,.539,.367),.78*sand+.12);
        vec3 sky=mix(horizon,vec3(.184,.248,.316),smoothstep(.01,.588,e));
        sky+=vec3(.71,.42,.224)*pow(f,22.)+vec3(1.81,1.094,.52)*pow(f,156.);
        vec2 p=normalize(v.xz+vec2(.00004));
        for(int i=0;i<5;i++){
          float a=float(i)/4.;
          vec2 d=vec2(.183*float(i),.441*float(i));
          float hill=ridge(p*(1.53+.363*float(i))+d*122.);
          float elev=mix(.105,-.069,a)+(hill-.486)*(.196-.109*a);
          vec3 slope=mix(sky*.848,vec3(.065,.067,.068)+sand*vec3(.11,.038,.004),.19+.753*a);
          slope*=.917+.081*ridge(p*11.+v.y*5.);
          slope+=vec3(.071,.049,.036)*(1.-smoothstep(-.081,.032,elev-v.y));
          slope=mix(slope,horizon,.3*(1.-smoothstep(-.06,.042,v.y)));
          sky=mix(sky,slope,1.-smoothstep(elev-.002,elev+.001,v.y));
        }
        gl_FragColor=vec4(mix(sky,vec3(.431,.282,.17),.76*smoothstep(.006,.079,-v.y)),1.);
        #include <colorspace_fragment>
      }
    `
    })
  )
  dome.renderOrder = 50
  dome.frustumCulled = false
  add(g, dome)
}

export function causeway(
  m,
  path,
  { half = 1.85, desert = false, rail = true, beacons = true, focus, haze = false } = {}
) {
  const { frame, length } = roadFrame(path)
  const g = group(m.root)
  const mid = frame(length * 0.5).at()
  const centre = focus ?? [mid[0], mid[2]]
  g.name = 'avenue'
  g.userData.visibility = {
    focus: centre,
    range: m.eye[1] > 15 ? 24 : 15,
    details: false,
    z: mid[2],
    weather: desert ? 0.14 : 0.26
  }
  m.fog = desert ? 0.0136 : 0.0122
  tide(m, g, desert, haze)
  ridges(g, desert)
  const edge = half + (rail ? 1.275 : 1.825)
  const n = Math.ceil(length / 0.313)
  const stations = [
    -180,
    -92,
    -62,
    -42,
    -25,
    -14,
    -7,
    -4,
    -2,
    -1,
    ...Array.from({ length: n + 1 }, (_, j) => (j * length) / n),
    ...[1, 2, 4, 7, 14, 25, 42, 62, 92, 180].map((x) => x + length)
  ]
  const frames = stations.map(frame)
  const structure = group(g)
  const lathe = (material, cross) => {
    const span = surface(
      structure,
      frames.length - 1,
      cross.length - 1,
      (u, v) => {
        const fr = frames[Math.round(u * (frames.length - 1))]
        const [r, h] = cross[Math.round(v * (cross.length - 1))]
        return fr.at(r, h)
      },
      material
    )
    span.castShadow = span.receiveShadow = true
    return span
  }
  const road = lathe(mineral('road', 0x343332, 'bridge'), [
    [-edge, -0.008],
    [edge, -0.008]
  ])
  for (let i = 0; i < frames.length; i++) {
    road.geometry.attributes.uv.setY(2 * i, -edge)
    road.geometry.attributes.uv.setY(2 * i + 1, edge)
  }
  const stone = mineral('block', desert ? 0x776858 : 0x595951, 'bridge')
  const white = mineral('stripe', 0xddd6bf, 'bridge')
  const steel = paint(0x656568, 0.74, 0.337, { side: T.DoubleSide })
  const support = paint(0x484840, 0.52, 0.51)
  const glass = ink(0xe7af65)
  const inset = paint(0x1e2120, 0.41, 0.61)
  const hardware = group(g)
  for (const sign of [-1, 1]) {
    const side = (list) => (sign > 0 ? list : list.map(([a, b]) => [-a, b]).reverse())
    const stripe = (r, w, color, h = 0.0018) =>
      lathe(
        color,
        side([
          [r - w / 2, h],
          [r + w / 2, h]
        ])
      )
    stripe(half, 0.103, white)
    stripe(edge - 0.16, 0.053, inset)
    lathe(
      stone,
      side([
        [edge - 0.116, -0.012],
        [edge - 0.08, 0.139],
        [edge - 0.04, 0.161],
        [edge + 0.236, 0.161],
        [edge + 0.261, 0.094],
        [edge + 0.261, -0.66],
        [edge - 0.212, -0.997],
        [edge - 0.334, -1.329]
      ])
    )
    stripe(edge - 0.16, 0.108, ink(0x201f1c), -0.004)
    if (rail) {
      const r = edge - 0.157
      // W-beam profile, folded lip and reverse face.
      lathe(
        steel,
        side([
          [r + 0.086, 0.468],
          [r + 0.018, 0.473],
          [r, 0.501],
          [r, 0.563],
          [r + 0.078, 0.632],
          [r, 0.692],
          [r, 0.761],
          [r + 0.018, 0.789],
          [r + 0.061, 0.8]
        ])
      )
      lathe(
        steel,
        side([
          [r + 0.14, 0.438],
          [r + 0.14, 0.794],
          [r + 0.113, 0.817],
          [r + 0.088, 0.812]
        ])
      )
    }
    for (let i = -12; i < length / 2.35 + 14; i++) {
      const d = 2.35 * i
      const fr = frame(d)
      const r = sign * (edge - 0.009)
      const panel = (offs, h, dim, material) => {
        const b = box(hardware, fr.at(r + offs * sign, h), dim, material)
        b.rotation.y = fr.yaw
      }
      if (rail) {
        panel(0, 0.449, [0.081, 0.72, 0.092], support)
        panel(0, 0.18, [0.116, 0.04, 0.184], steel)
        panel(-0.042, 0.753, [0.115, 0.081, 0.126], inset)
        if (beacons && i % 2 === 0) {
          panel(-0.051, 0.837, [0.094, 0.137, 0.063], steel)
          panel(-0.054, 0.861, [0.081, 0.051, 0.068], glass)
        }
      }
      panel(0.092, 0.162, [0.272, 0.007, 0.021], inset)
      if (i % 3 === 0) {
        const stud = box(hardware, fr.at(sign * (half + 0.144), 0.013), [0.078, 0.023, 0.128], white)
        stud.rotation.y = fr.yaw
      }
    }
  }
  const piers = group(g)
  for (let d = -88; d < length + 96; d += 16) {
    const fr = frame(d)
    const foot = box(piers, fr.at(0, -4.86), [edge * 1.37, 8.48, 0.88], stone)
    foot.rotation.y = fr.yaw
    const brace = box(piers, fr.at(0, -0.933), [edge * 1.88, 0.748, 1.18], stone)
    brace.rotation.y = fr.yaw
  }
  for (const obj of [hardware, piers]) {
    batchMeshes(obj)
    obj.children.forEach((o) => {
      o.castShadow = o.receiveShadow = true
    })
  }
  return frame
}

// A bilinear surface is ruled in both directions. The two horizontal
// intersections and the final vertical interpolation are straight segments
// in [u, value, v] space even when the sheet as a whole is twisted.
import * as T from '../../assets/vendor/three.js'
import {
  C,
  marker,
  shadow,
  mesh,
  paint,
  cyl,
  ring,
  surface,
  stroke,
  ink,
  lines,
  box,
  V,
  group,
  ease,
  tau
} from './geometry.js'
import { bed } from './crystal.js'
import { sweep, typeOnPlane } from './diagram.js'
import { bilinear } from '../lessons/sensors.js'

const position = (values, u, v, raise = 0) => [
  4.4 * u - 2.2,
  3.21 * bilinear(values, u, v).value + raise,
  4.4 * v - 2.2
]
const vertexShader = `
  varying vec3 p, n, eye;
  varying vec2 xy;
  void main() {
    p=position;
    n=normal;
    eye=cameraPosition-position;
    xy=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`
const fragmentShader = `
  uniform vec2 at;
  varying vec3 p, n, eye;
  varying vec2 xy;
  float thread(float d, float w){
    float e=max(.00001,fwidth(d));
    return (1.-smoothstep(w,w+e,abs(d)))*min(1.,2.*w/e);
  }
  float grid(float x,float w){
    return thread(fract(x+.5)-.5,w);
  }
  void main(){
    vec3 incident=-normalize(eye);
    vec3 normal=normalize(n);
    vec3 r=reflect(incident,normal);
    float v=p.y/3.21;
    float fresnel=pow(1.-clamp(abs(dot(incident,normal)),0.,1.),3.);
    float light=r.x-.193*r.z+.507;
    float highlight=exp(-49.*abs(light));
    float narrow=exp(-310.*abs(light-.019));
    vec3 c=mix(vec3(.004,.011,.016),vec3(.075,.213,.252),v*v);
    float windowLight=exp(-18.*abs(r.y+.49*r.z-.047));
    c+=vec3(.161,.095,.046)*windowLight+vec3(.017,.012,.003);
    c+=vec3(.73,.94,1.)*(.136*highlight+.168*narrow+.096*fresnel);
    // Height isolines are uniformly spaced in scalar units. The spacing
    // within each horizontal row stays linear under perspective.
    float fine=max(grid(xy.x*10.,.0061),grid(xy.y*10.,.0061));
    float contour=grid(v*10.,.0071);
    float edge=thread(min(min(xy.x,1.-xy.x),min(xy.y,1.-xy.y)),.0028);
    float a=thread(xy.x-at.x,.0029);
    float b=thread(xy.y-at.y,.0028);
    float radius=length(xy-at);
    float pool=exp(-19.*radius);
    float aim=thread(radius-.036,.0023);
    c+=vec3(.064,.109,.122)*fine+vec3(.117,.222,.259)*contour;
    c+=vec3(.385,.54,.617)*edge;
    c+=vec3(1.,.566,.257)*(a*.95+pool*.11);
    c+=vec3(.313,.815,.713)*(b*.73+aim+pool*.16);
    gl_FragColor=vec4(c,clamp(.511+.329*highlight+.28*max(max(a,b),max(edge,aim)),0.,1.));
    #include <colorspace_fragment>
  }
`

function weightDial(root, x, z, h) {
  // Absolute radii are proportional to sqrt(weight). Doubling a weight
  // doubles the lit area. The reference ring is always a weight of one.
  const dial = group(root, [1.174 * x, 0.005, 1.174 * z])
  const aluminium = paint(0xbbb9b4, 0.907, 0.191)
  const black = paint(0x141512, 0.604, 0.281)
  cyl(dial, [0, 0.031, 0], 0.634, 0.061, aluminium, 68)
  cyl(dial, [0, 0.067, 0], 0.621, 0.014, black, 68)
  const ticks = []
  for (let i = 0; i < 48; i++) {
    const alpha = (tau * i) / 48
    const xy = (r) => [r * Math.sin(alpha), 0.077, r * Math.cos(alpha)]
    ticks.push([xy(0.607), xy(i % 12 === 0 ? 0.541 : 0.574)])
  }
  lines(dial, ticks, C.white, 0.585)
  ring(dial, [0, 0.077, 0], 0.519, 0.009, C.white, 0.497)
  const patch = mesh(
    dial,
    new T.CircleGeometry(0.517, 68),
    paint(0xe59844, 0.67, 0.304, { emissive: 0xbb691d, emissiveIntensity: 0.312 }),
    [0, 0.082, 0]
  )
  patch.rotation.x = -Math.PI / 2
  const pivot = group(root, [x, 0.005, z])
  const center = [0, h, 0]
  cyl(pivot, [0, h * 0.5, 0], 0.037, h, aluminium, 20)
  cyl(pivot, [0, h - 0.113, 0], 0.062, 0.173, aluminium, 26)
  cyl(pivot, [0, h - 0.041, 0], 0.085, 0.086, black, 28)
  marker(pivot, center, 0.084, C.ice)
  return patch
}

export function patch(m, values) {
  const g = m.root
  sweep(g, [0, -0.486, 0], 7.84, 0.771)
  shadow(g, [0, -0.36, 0], 9.79, 9.565, 0.935)
  bed(g, [0, 0, 0], 6.572, 6.572, 0.158)
  box(g, [0, 0.009, 0], [6.385, 0.012, 6.385], ink(0x151715))
  const ticks = []
  for (let i = 0; i <= 40; i++) {
    const a = (i * 4.4) / 40 - 2.2
    const s = i % 5 === 0 ? 0.116 : 0.042
    if (i > 2 && i < 38) {
      ticks.push(
        [
          [a, 0.021, 2.398],
          [a, 0.021, 2.398 + s]
        ],
        [
          [-2.398, 0.021, a],
          [-2.398 - s, 0.021, a]
        ]
      )
    }
  }
  lines(g, ticks, C.white, 0.76)
  stroke(
    g,
    [
      [-2.391, 0.019, -1.799],
      [-2.391, 0.019, 2.391],
      [1.799, 0.019, 2.391]
    ],
    C.ice,
    0.417
  )
  const mat = new T.ShaderMaterial({
    uniforms: { at: { value: new T.Vector2() } },
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    vertexShader,
    fragmentShader
  })
  const point = (u, v, h = 0) => position(values, u, v, h)
  const film = surface(g, 38, 38, point, mat, true)
  film.renderOrder = 2
  // The four boundaries are line segments. A finger that drifts beyond the
  // surface keeps tracking the nearest edge, including the exact corner.
  const corners = values.map((_, i) => V(point(i % 2, i >> 1)))
  const edges = [
    [0, 1],
    [2, 3],
    [0, 2],
    [1, 3]
  ]
  m.sheet = film
  m.closest = (ray) => {
    let distance = Infinity,
      best = null
    const p = new T.Vector3()
    for (const [i, j] of edges) {
      const d = ray.distanceSqToSegment(corners[i], corners[j], undefined, p)
      if (d >= distance) continue
      distance = d
      best = { x: 0.5 + p.x / 4.4, y: 0.5 + p.z / 4.4 }
    }
    return best
  }
  const dials = values.map((val, i) => {
    const u = i % 2,
      v = i >> 1
    const [x, h, z] = point(u, v)
    m.label([x, h + 0.109, z], val.toFixed(2), C.ice, [-17, -9])
    return weightDial(g, x, z, h)
  })
  typeOnPlane(g, 'u', [0, 0.026, 2.838], 1.29, C.ice, 0.88)
  typeOnPlane(g, 'v', [-2.821, 0.026, 0.011], 1.29, C.ice, 0.88)
  const riders = [marker(g, point(0.5, 0), 0.064, C.amber), marker(g, point(0.5, 1), 0.064, C.amber)]
  const focus = marker(g, [0, 0, 0], 0.097, C.mint)
  const projected = ring(g, [0, 0, 0], 0.124, 0.026, C.mint)
  const footU = box(g, [0, 0.024, 0], [0.016, 0.006, 1], ink(C.amber, 0.99))
  const footV = box(g, [0, 0.024, 0], [1, 0.006, 0.016], ink(C.mint, 0.99))
  const stalk = cyl(g, [0, 0, 0], 0.011, 1, ink(C.mint, 0.95), 12)
  const steps = values.map(() => marker(g, [0, 0, 0], 0.052, C.amber))
  const halfway = riders.map(() => marker(g, [0, 0, 0], 0.052, C.amber))
  let u, v
  m.animate((t) => {
    const phase = (t * 3) % 1
    for (const [i, o] of steps.entries()) {
      const from = i % 2
      const x = from + (u - from) * ease(phase / 0.447)
      o.position.copy(V(point(x, i >> 1, 0.016)))
      o.visible = phase < 0.447
    }
    for (const [i, o] of halfway.entries()) {
      const y = i + (v - i) * ease((phase - 0.447) / 0.377)
      o.visible = phase >= 0.447 && phase < 0.824
      o.position.copy(V(point(u, y, 0.016)))
    }
  })
  m.label(focus, '', C.mint, [12, -6])
  const result = m.labels.at(-1)
  return (horizontal, vertical, weights, value) => {
    u = horizontal
    v = vertical
    mat.uniforms.at.value.set(u, v)
    dials.forEach((disc, i) => {
      disc.visible = weights[i] > 0
      disc.scale.setScalar(Math.sqrt(weights[i]))
    })
    riders.forEach((ball, i) => ball.position.copy(V(point(u, i, 0.014))))
    const [x, h, z] = point(u, v)
    focus.position.set(x, h + 0.019, z)
    projected.position.set(x, 0.029, z)
    footU.position.set(x, 0.022, 0.5 * (z + 2.4))
    footU.scale.z = 2.4 - z
    footV.position.set(0.5 * (x - 2.4), 0.022, z)
    footV.scale.x = x + 2.4
    stalk.position.set(x, h * 0.5, z)
    stalk.scale.y = h
    result.caption = '采样 ' + value.toFixed(4)
  }
}

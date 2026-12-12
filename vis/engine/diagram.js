import * as T from '../../assets/vendor/three.js'
import { mesh, C, ink, box, paint, group, stroke, marker, ring, lines, tau } from './geometry.js'

// A recessed sweep of light, with no hard platform edge or visible grid.
// The etched lines and the projected images sit just above this surface.
export function sweep(g, center, radius, heat = 0.23) {
  const mat = new T.ShaderMaterial({
    uniforms: { heat: { value: heat } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 p;
      void main(){
        p=uv-.5;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      uniform float heat;
      varying vec2 p;
      void main(){
        float u=p.x*.516+p.y*.86;
        float a=length(p);
        vec3 c=vec3(.002,.0023,.0031);
        c+=vec3(.005,.006,.0068)*exp(-a*6.);
        c+=vec3(.0092,.0088,.0069)*(1.-smoothstep(.011,.29,abs(u-.027)));
        c+=vec3(.034,.023,.012)*exp(-length(p-vec2(-.01,.148))*10.)*heat;
        float d=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
        gl_FragColor=vec4(c*(.94+.12*d),1.-smoothstep(.235,.498,a));
        #include <colorspace_fragment>
      }
    `
  })
  const floor = mesh(g, new T.PlaneGeometry(radius * 4, radius * 4), mat, center)
  floor.rotation.x = -Math.PI / 2
  floor.renderOrder = -40
  return floor
}

// These markings belong to the model and remain attached under orbit.
const letters = new Map()
export function typeOnPlane(g, string, at, width, color = C.white, opacity = 0.84, angle = 0) {
  if (!letters.has(string)) {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 144
    const ctx = canvas.getContext('2d')
    ctx.font = '500 98px "DM Sans",Arial,sans-serif'
    ctx.fillStyle = '#fff'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.fillText(string, 192, 78, 369)
    const texture = new T.CanvasTexture(canvas)
    texture.anisotropy = 4
    texture.colorSpace = T.SRGBColorSpace
    texture.userData.cached = true
    letters.set(string, texture)
  }
  const p = mesh(
    g,
    new T.PlaneGeometry(width, 0.375 * width),
    ink(color, opacity, { map: letters.get(string), depthWrite: false }),
    at
  )
  p.rotation.set(-Math.PI / 2, angle, 0, 'YXZ')
  return p
}

export function compass(g, radius) {
  sweep(g, [0, -0.027, 0], radius * 1.27, 0.7)
  const polar = (i, r) => [r * Math.sin((tau * i) / 360), 0.026, -r * Math.cos((tau * i) / 360)]
  const major = [],
    minor = []
  for (let i = 0; i < 360; i += 2) {
    const big = i % 10 === 0
    const length = i % 90 === 0 ? 0.27 : big ? 0.14 : 0.058
    ;(big ? major : minor).push([polar(i, radius), polar(i, radius + length)])
  }
  lines(g, major, C.white, 0.74)
  lines(g, minor, C.white, 0.32)
  ring(g, [0, 0.025, 0], radius - 0.055, 0.009, C.white, 0.37)
  ring(g, [0, 0.023, 0], radius - 1.5, 0.009, C.ice, 0.19)
  for (const i of [0, 90, 180, 270]) {
    const p = polar(i, radius + 0.504)
    typeOnPlane(g, (i > 180 ? i - 360 : i) + '°', p, 1.074, C.white, 0.74, (tau * i) / 360 + Math.PI)
  }
}

export function plate(parent, at, width, depth, height = 0.104, radius = 0.024) {
  const g = group(parent, at)
  const metal = paint(0x62625e, 0.9, 0.28)
  const black = ink(0x101110)
  box(g, [0, -height / 2, 0], [width, height, depth], metal, radius)
  box(g, [0, -0.006, 0], [width - 0.047, 0.022, depth - 0.046], black, 0.01)
  return g
}
export function opticalTrace(m, path, color, active = true) {
  const curve = new T.CatmullRomCurve3(path.map((p) => new T.Vector3(...p)))
  const samples = curve.getPoints(54)
  stroke(m.root, samples, color, active ? 0.84 : 0.21)
  if (!active) return
  const point = marker(m.root, path[0], 0.035, color)
  m.animate((t) => curve.getPointAt((t * 3) % 1, point.position))
}

// A point on the sensor and its measured return have the same viewing
// ray. Only the distance along that ray changes. Leave a gap wherever
// the scanner measured nothing; never paint a surface between objects.
import * as T from '../../assets/vendor/three.js'
import { planeDepth, sensorSize, reconstruction } from '../lessons/reprojection.js'
import { C, add, ease, ink, lines, lerp, mesh, sphere, stroke, V, release } from './geometry.js'
import { typeOnPlane } from './diagram.js'

const [W, H] = sensorSize
// Start exactly at the calibrated pinhole, including the offset of the
// principal point. As the camera withdraws, solve the required distance
// in eye space so an off-centre selection stays in shot at every depth.
export function compose(lens, camera, p, t, w, h) {
  const [[fx, , cx], [, fy, cy]] = camera.cam2img
  const aspect = w / h
  const turn = ease(t / 0.72),
    travel = ease(t)
  const tall = ease((1.65 - aspect) / 1.03)
  const depth = lerp(planeDepth, 10.34, travel)
  const side = lerp(0.857, 0.403, tall) * turn
  const tilt = lerp(0.319, 0.682, tall) * turn
  const field = lerp(
    2 * Math.atan(Math.max(H / (0.932 * fy), W / (aspect * 0.935 * fx)) * 0.5),
    2 * Math.atan(0.314 * Math.max(1, 1.57 / aspect)),
    turn
  )
  const focus = new T.Vector3(-0.61 * travel, -0.706 * turn, -depth)
  const axis = new T.Vector3(Math.cos(tilt) * Math.sin(side), Math.sin(tilt), Math.cos(tilt) * Math.cos(side))
  const right = new T.Vector3(Math.cos(side), 0, -Math.sin(side))
  const top = new T.Vector3().crossVectors(axis, right)
  const eyeline = p.clone().sub(focus)
  const slope = Math.tan(field / 2)
  const pixelScale = (h / (2 * slope * fy)) * (1 - turn)
  const offsetX = (W * 0.5 - cx) * pixelScale,
    offsetY = (H * 0.5 - cy) * pixelScale
  const inset = lerp(0.959, 0.819, turn)
  const margin = (x, offset) => Math.abs(x) / (inset - Math.sign(x) * offset)
  const minR =
    eyeline.dot(axis) +
    Math.max(
      margin(eyeline.dot(right), (-2 * offsetX) / w) / aspect,
      margin(eyeline.dot(top), (2 * offsetY) / h)
    ) /
      slope
  const radius = Math.max(lerp(planeDepth, 23.68, turn), minR)
  lens.position.copy(axis).multiplyScalar(radius).add(focus)
  lens.lookAt(focus)
  lens.far = Math.max(224, radius + eyeline.length() + 20)
  lens.fov = (field * 180) / Math.PI
  lens.setViewOffset(w, h, offsetX, offsetY, w, h)
  lens.updateMatrixWorld()
  return turn
}
const samples = (scene, { camera, hits }, image) => {
  const xyz = new Float32Array(hits.length * 3)
  const uv = new Float32Array(hits.length * 2)
  hits.forEach((p, i) => {
    xyz.set(reconstruction(camera, p, 1), 3 * i)
    uv.set([p.u / W, 1 - p.v / H], 2 * i)
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(xyz, 3))
  g.setAttribute('uv', new T.BufferAttribute(uv, 2))
  const uniforms = {
    negative: { value: image },
    lift: { value: 0 },
    screen: { value: planeDepth },
    ratio: { value: 1 },
    depth: { value: 10 }
  }
  const m = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `
    varying vec2 coordinate;
    varying float beyond;
    uniform float screen,lift,ratio,depth;
    varying float hit;
    void main(){
      coordinate=uv;
      hit=1.-step(.300001,abs(-position.z-depth));
      vec3 p=position*mix(-screen/position.z,1.,lift);
      vec4 view=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*view;
      float diameter=clamp(82./max(1.,-view.z),2.,5.3)+hit*.7;
      gl_PointSize=mix(3.1,diameter,smoothstep(.0,.38,lift))*ratio*1.85;
      beyond=smoothstep(17.,59.,-position.z)*lift;
    }
    `,
    fragmentShader: `
    varying vec2 coordinate;
    varying float beyond;
    varying float hit;
    uniform sampler2D negative;
    uniform float lift;
    void main(){
      vec2 f=gl_PointCoord-.5;
      float d=length(f);
      if(d>.5)discard;
      vec3 p=texture2D(negative,coordinate).rgb;
      float luma=dot(p,vec3(.2126,.7152,.0722));
      vec3 silver=vec3(.067,.149,.182)+vec3(.86,1.,.98)*sqrt(luma);
      vec3 coat=mix(silver,p*1.69,.354)+vec3(.083,.121,.121);
      coat=mix(coat, vec3(1.,.513,.179),hit);
      vec3 tone=mix(vec3(.366,.841,.84),coat,max(hit,smoothstep(.08,.47,lift)));
      gl_FragColor=vec4(tone,(1.-smoothstep(.167,.292,d)+.139*(1.-smoothstep(.2,.5,d)))*.935*(1.-beyond*.544));
      #include <colorspace_fragment>
    }`
  })
  const points = add(scene, new T.Points(g, m))
  points.renderOrder = 4
  points.frustumCulled = false
  return uniforms
}

export function projectionScene(shot) {
  const { camera, hits } = shot,
    K = camera.cam2img
  const [[fx], [, fy]] = K
  const image = shot.image.clone()
  image.needsUpdate = true
  image.userData.cached = false
  const world = new T.Scene()
  const lens = new T.PerspectiveCamera(41, 1, 0.019, 224)
  const toWorld = (hit, t) => V(reconstruction(camera, hit, t))
  const layer = [(W * planeDepth) / fx, (H * planeDepth) / fy]
  const plate = mesh(
    world,
    new T.PlaneGeometry(...layer),
    ink(0xffffff, 0.97, { map: image }),
    toWorld({ u: W / 2, v: H / 2, d: planeDepth }, 0)
  )
  const frame = [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H]
  ].map(([u, v]) => toWorld({ u, v, d: planeDepth }, 0))
  const edge = stroke(world, [...frame, frame[0]], C.white, 0.54)
  const section = mesh(world, new T.PlaneGeometry(...layer), ink(C.amber, 0.033))
  const perimeter = stroke(
    world,
    [...frame, frame[0]].map((q) => [q.x, q.y, 0]),
    C.amber,
    0.385
  )
  const origin = new T.Vector3()
  const pyramid = lines(
    world,
    frame.map((p) => [p, origin]),
    C.white,
    0.236
  )
  const dots = samples(world, shot, image)
  const centre = sphere(world, origin, 0.055, ink(C.white, 0.845))
  const focusLine = stroke(world, [origin, [0, 0, -1]], C.amber, 0.93)
  focusLine.frustumCulled = false
  focusLine.renderOrder = 7
  const reticle = sphere(world, [0, 0, 0], 0.045, ink(C.amber, 0.935))
  reticle.renderOrder = 8
  const ruler = new T.Group()
  world.add(ruler)
  const ticks = [],
    major = []
  for (let i = 0; i <= 90; i++) {
    const wide = i % 5 === 0
    const base = [0, -2.66, -i]
    ;(wide ? major : ticks).push([base, [wide ? 0.34 : 0.14, -2.66, -i]])
    if (wide && i <= 65) typeOnPlane(ruler, i + ' m', [0.92, -2.646, -i], 1.48, C.white, 0.925, Math.PI / 2)
  }
  lines(ruler, ticks, C.white, 0.28)
  lines(ruler, major, C.white, 0.58)
  stroke(
    ruler,
    [
      [0, -2.66, 0],
      [0, -2.66, -90]
    ],
    C.white,
    0.35
  )
  const plumb = stroke(
    ruler,
    [
      [0, -2.66, 0],
      [0, 0, 0]
    ],
    C.white,
    0.48,
    0.1
  )
  const tip = stroke(
    ruler,
    [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0]
    ],
    C.amber,
    0.746,
    0.12
  )
  plumb.frustumCulled = tip.frustumCulled = false
  const tick = sphere(ruler, [0, 0, 0], 0.057, ink(C.amber))
  let width, height, t
  const normalized = (v) => {
    const point = v.clone().project(lens)
    return [((point.x + 1) * width) / 2, ((1 - point.y) * height) / 2, point.z]
  }
  function hitAt(x, y, padding) {
    let near = padding * padding,
      chosen
    for (const q of hits) {
      const [a, b, z] = normalized(toWorld(q, t))
      const r = (a - x) ** 2 + (b - y) ** 2
      if (z >= -1 && z < 1 && r < near) {
        chosen = q
        near = r
      }
    }
    return chosen
  }
  function adjacent(selected, dx, dy) {
    const [x, y] = normalized(toWorld(selected, t))
    let best = Infinity,
      choice = selected
    for (const q of hits) {
      const [a, b, z] = normalized(toWorld(q, t))
      if (a < 0 || b < 0 || a > width || b > height || Math.abs(z) > 1) continue
      const ahead = (a - x) * dx + (b - y) * dy
      if (ahead < 0.65) continue
      const distance = ahead + Math.abs((b - y) * dx - (a - x) * dy) * 2.3
      if (distance < best) {
        best = distance
        choice = q
      }
    }
    return choice
  }
  function draw(selected, amount, w, h, dpr) {
    width = w
    height = h
    t = amount
    const p = toWorld(selected, t)
    const pin = toWorld(selected, 0)
    const turn = compose(lens, camera, p, t, w, h)
    const sectionDepth = -p.z / planeDepth
    section.position.copy(plate.position).multiplyScalar(sectionDepth)
    section.scale.setScalar(sectionDepth)
    perimeter.position.z = p.z
    perimeter.scale.setScalar(sectionDepth)
    perimeter.material.opacity = 0.357 * ease(t / 0.692)
    section.material.opacity = 0.045 * ease(t / 0.734)
    plate.material.opacity = 1 - 0.451 * ease(t / 0.725)
    edge.material.opacity = 0.54 * turn
    pyramid.material.opacity = 0.216 * turn
    dots.depth.value = selected.d
    dots.lift.value = t
    dots.ratio.value = dpr * lerp(0.721, 1, ease((w - 400) / 840))
    focusLine.geometry.attributes.position.setXYZ(1, p.x, p.y, p.z)
    focusLine.geometry.attributes.position.needsUpdate = true
    focusLine.material.opacity = 0.969 * ease(t / 0.19)
    centre.visible = ruler.visible = reticle.visible = t > 0.074
    tick.position.set(0, -2.66, p.z)
    reticle.position.copy(pin)
    const v = tip.geometry.attributes.position
    v.setXYZ(0, p.x, p.y, p.z)
    v.setXYZ(1, p.x, -2.66, p.z)
    v.setXYZ(2, 0, -2.66, p.z)
    v.needsUpdate = true
    const len = Math.abs(p.y + 2.66)
    if (!tip.geometry.attributes.lineDistance) tip.computeLineDistances()
    const dist = tip.geometry.attributes.lineDistance
    dist.setX(1, len)
    dist.setX(2, len + Math.abs(p.x))
    dist.needsUpdate = true
    return normalized(p)
  }
  return { world, lens, hitAt, adjacent, draw, dispose: () => release(world) }
}

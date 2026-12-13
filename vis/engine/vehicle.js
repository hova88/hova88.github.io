import * as T from '../../assets/vendor/three.js'
import { add, batchMeshes, box, C, cyl, group, ink, paint, shadow, sphere, tau } from './geometry.js'
import { axle, wheelbase, tireRadius, wheelPose } from './kinematics.js'
import { coachwork } from './coachwork.js'
import { turbine } from './wheel.js'

// One prototype for every shot, including the catalogue and stills.
// Only the painted aluminium is varied for other traffic.
const silver = 0x929598
function finish() {
  const metal = (color, metalness, roughness, clearcoat = 0) =>
    new T.MeshPhysicalMaterial({
      color,
      metalness,
      roughness,
      clearcoat,
      clearcoatRoughness: 0.17,
      side: T.DoubleSide
    })
  const m = {
    body: metal(silver, 0.852, 0.224, 0.32),
    glass: metal(0x060809, 0.42, 0.105, 0.37),
    glassSide: metal(0x070908, 0.47, 0.128, 0.38),
    alloy: metal(0xbdbbb3, 0.94, 0.24),
    seal: metal(0x060607, 0.226, 0.33),
    rim: metal(0x373737, 0.84, 0.294),
    well: metal(0x060606, 0.05, 0.85),
    lower: metal(0x171717, 0.46, 0.364),
    disc: metal(0x514e49, 0.84, 0.51),
    caliper: metal(0x68331e, 0.52, 0.36),
    rubber: metal(0x131313, 0.015, 0.834),
    lens: metal(0x353637, 0.84, 0.126, 0.86),
    ruby: metal(0x880907, 0.38, 0.22, 0.64),
    stop: ink(0xff341b),
    redHot: ink(0xff9875),
    diode: ink(0xb6c6c4),
    day: ink(0xf4ffff)
  }
  for (const [name, material] of Object.entries(m)) material.name = name
  return m
}
const prototypes = new Map()
let wheelset
function build(variant) {
  const m = finish(),
    shell = new T.Group()
  // In the section viewer the normally concealed deck is separate so
  // that a transverse slice can show the passenger compartment.
  if (variant === 'section') {
    m.deck = m.body.clone()
    m.deck.name = 'deck'
  }
  coachwork(shell, m, variant)
  batchMeshes(shell, true)
  wheelset ??= batchMeshes(turbine(m), true)
  const wheel = wheelset
  wheel.name = 'wheel'
  for (const s of [-1, 1]) {
    for (const end of [-1, 1]) {
      const hub = add(shell, wheel.clone(), [(s * axle) / 2, tireRadius, (end * wheelbase) / 2])
      hub.scale.x = s
    }
  }
  shell.traverse((o) => {
    o.userData.cached = true
    o.userData.coach = true
  })
  return shell
}

const finishes = new Map()
export function vehicle(g, xyz = [0, 0, 0], color = silver, heading = 0, variant = 'brake') {
  if (!prototypes.has(variant)) prototypes.set(variant, build(variant))
  const prototype = prototypes.get(variant)
  const car = group(g, xyz)
  const body = add(car, prototype.clone())
  if (color !== silver) {
    const outer = body.children.find((c) => c.material?.name === 'body')
    if (!finishes.has(color)) {
      const layer = outer.material.clone()
      layer.color.set(color)
      if (layer.color.getHSL({}).s > 0.1) layer.metalness = 0.54
      finishes.set(color, layer)
    }
    outer.material = finishes.get(color)
  }
  const wheels = body.children.filter((w) => w.name === 'wheel')
  car.travel = (distance, curvature = 0, rollCurvature = curvature) => {
    for (const wheel of wheels) {
      const { x, z } = wheel.position
      const { yaw, ratio } = wheelPose(curvature, x, z < 0)
      const speed = curvature === rollCurvature ? ratio : wheelPose(rollCurvature, x, z < 0).ratio
      // A changing steering angle needs the path integral for this hub.
      const rolled = typeof distance === 'function' ? distance(x, z < 0) : distance * speed
      wheel.rotation.set(-rolled / tireRadius, yaw, 0, 'YXZ')
    }
  }
  shadow(car, [0, 0.014, 0], 3.52, 6.59, 0.72)
  shadow(car, [0, 0.018, 0], 2.585, 5.752, 0.937)
  shadow(car, [0, 0.019, 0], 2.147, 4.926, 0.932)
  for (const s of [-1, 1])
    for (const end of [-1, 1]) shadow(car, [(s * axle) / 2, 0.024, (end * wheelbase) / 2], 0.587, 0.78, 0.98)
  car.rotation.y = heading
  return car
}

export function sensorRack(car, { full = false } = {}) {
  const pod = group(car, [0, 1.462, 0.025])
  const silver = paint(0xc8d7df, 0.42, 0.32),
    dark = paint(0x09121e, 0.48, 0.18),
    lid = ink(C.mint)
  box(pod, [0, 0.037, 0], [0.62, 0.115, 0.485], dark, 0.056)
  cyl(pod, [0, 0.113, 0], 0.231, 0.094, silver, 48, 0.274)
  cyl(pod, [0, 0.233, 0], 0.183, 0.17, dark, 48)
  cyl(pod, [0, 0.261, 0], 0.184, 0.012, lid, 48)
  cyl(pod, [0, 0.348, 0], 0.184, 0.064, silver, 48, 0.19)
  if (full) {
    const graphite = paint(0x192736, 0.62, 0.24),
      iris = paint(0x0c385a, 0.82, 0.09)
    const glass = paint(0x338eb4, 0.45, 0.084),
      dot = ink(0xb9e7f5)
    const identity = new T.Vector3(0, 1, 0)
    const element = (dir, pos, r, h, mat) => {
      const lens = cyl(
        pod,
        dir
          .clone()
          .multiplyScalar(pos)
          .add(new T.Vector3(0, 0.117, 0)),
        r,
        h,
        mat,
        20
      )
      lens.quaternion.setFromUnitVectors(identity, dir)
    }
    // Thirteen optical apertures on an illustrative ring. Directions match
    // the horizontal fields drawn by the Waymo chapter, not a vehicle CAD scan.
    for (let i = 0; i < 13; i++) {
      const a = (i * tau) / 13
      const dir = new T.Vector3(Math.sin(a), 0, -Math.cos(a))
      element(dir, 0.239, 0.044, 0.116, dark)
      element(dir, 0.283, 0.046, 0.017, graphite)
      element(dir, 0.296, 0.036, 0.008, silver)
      element(dir, 0.301, 0.032, 0.007, dark)
      element(dir, 0.307, 0.024, 0.006, iris)
      element(dir, 0.311, 0.013, 0.004, glass)
      const glint = dir.clone().multiplyScalar(0.314)
      glint.y = 0.127
      sphere(pod, glint, 0.0038, dot)
    }
    for (const [y, r, h, mat] of [
      [0.177, 0.192, 0.015, graphite],
      [0.292, 0.186, 0.006, silver],
      [0.381, 0.185, 0.014, graphite],
      [0.396, 0.161, 0.016, silver]
    ]) {
      cyl(pod, [0, y, 0], r, h, mat, 56)
    }
    for (let j = 0; j < 32; j++) {
      const a = (tau * j) / 32
      const slot = box(pod, [0.183 * Math.sin(a), 0.221, 0.183 * Math.cos(a)], [0.018, 0.049, 0.006], iris)
      slot.rotation.y = a
    }
    batchMeshes(pod)
    for (const s of [-1, 1]) {
      const side = group(car, [s * 0.918, 0.776, -1.14])
      box(side, [s * 0.032, 0.094, 0.017], [0.21, 0.288, 0.26], silver, 0.068)
      cyl(side, [s * 0.044, 0.06, 0.01], 0.119, 0.089, dark)
      cyl(side, [s * 0.044, 0.06, 0.01], 0.12, 0.009, lid)
    }
    box(car, [0, 1.063, 2.229], [0.44, 0.2, 0.33], silver, 0.063)
    cyl(car, [0, 1.077, 2.313], 0.183, 0.099, dark)
    cyl(car, [0, 1.077, 2.313], 0.185, 0.009, lid)
    for (const end of [-1, 1])
      for (const side of [-1, 0, 1]) {
        const tile = group(car, [
          side * 0.765,
          side ? 0.497 : end < 0 ? 0.58 : 0.49,
          side ? end * 2.246 : end < 0 ? -2.439 : 2.391
        ])
        tile.rotation.y = (end < 0 ? Math.PI : 0) + side * end * 0.899
        box(tile, [0, 0, 0], [0.151, 0.117, 0.074], graphite, 0.018)
        box(tile, [0, 0, 0.034], [0.122, 0.094, 0.015], dark, 0.009)
        for (let j = -1; j <= 1; j++) box(tile, [j * 0.031, 0.006, 0.043], [0.006, 0.059, 0.004], glass)
        batchMeshes(tile)
      }
  }
  return pod
}
// Render a second exposure of the same body. A shallow light edge marks
// the earlier silhouette without hiding the live vehicle behind it.
const traces = new Map()
export function ghost(g, color = C.ice) {
  return radiograph(vehicle(g), color, true)
}

// The lorry uses a separate mesh layout. Apply the same two-pass depth
// test to its photographed silhouette, omitting the ground shadows.
export function radiograph(car, color = C.ice, coach = false) {
  if (!traces.has(color)) {
    const mat = new T.ShaderMaterial({
      transparent: true,
      side: T.DoubleSide,
      forceSinglePass: true,
      depthWrite: false,
      toneMapped: false,
      uniforms: { tint: { value: new T.Color(color) } },
      vertexShader: `
        varying vec3 n,ray;
        void main(){
          vec4 eye=modelViewMatrix*vec4(position,1.);
          n=normalMatrix*normal;
          ray=-eye.xyz;
          gl_Position=projectionMatrix*eye;
        }
      `,
      fragmentShader: `
        varying vec3 n,ray;
        uniform vec3 tint;
        void main(){
          vec3 a=normalize(n);
          float rim=1.-abs(dot(a,normalize(ray)));
          float edge=pow(rim,2.45);
          float shade=.12+.237*max(.0,dot(a,normalize(vec3(-.32,.921,.313))));
          gl_FragColor=vec4(tint*(shade+.88*edge),.28+.71*edge);
          #include <colorspace_fragment>
        }
      `
    })
    // A colourless depth pass removes the far door, wheels and specular
    // seams. The second pass contributes the nearest surface once.
    const depth = mat.clone()
    depth.colorWrite = false
    depth.depthWrite = true
    const lamp = ink(color, 0.54, { depthWrite: false })
    traces.set(color, [mat, lamp, depth])
  }
  const [mat, lamp, depth] = traces.get(color)
  const under = []
  car.traverse((o) => {
    if (!o.isMesh) return
    if (coach ? !o.userData.coach : !o.userData.cached && o.material.isShaderMaterial) {
      o.visible = false
      return
    }
    const k = o.material.name
    o.userData.echo = true
    o.visible =
      !coach || ['body', 'glass', 'glassSide', 'rubber', 'rim', 'alloy', 'stop', 'day', 'lower'].includes(k)
    o.material = ['stop', 'day'].includes(k) ? lamp : mat
    o.renderOrder = 5
    if (o.visible) under.push(o)
  })
  for (const o of under) {
    const first = o.clone()
    first.material = depth
    first.renderOrder = 3
    o.parent.add(first)
  }
  return car
}

import { recording } from '../engine/contact.js'
import { wet, overcast } from '../engine/showers.js'
import * as T from '../../assets/vendor/three.js'
import {
  C,
  group,
  ink,
  box,
  paint,
  marker,
  ring,
  cells,
  clamp,
  shadow,
  bar,
  stroke,
  cloud,
  mesh
} from '../engine/geometry.js'
import { direct, exhibit } from '../engine/stage.js'
import { report, f, pct } from '../engine/illustrate.js'
import { vehicle, ghost } from '../engine/vehicle.js'
import { lorry, cyclist, junction } from '../engine/street.js'
import { sweep, typeOnPlane } from '../engine/diagram.js'
import { pinRow } from './callouts.js'
import {
  camera,
  door,
  exposures,
  intercept,
  visor,
  checks,
  scanner,
  stencil,
  scan,
  pixel,
  misalignment,
  densities,
  sights,
  transmission
} from './parallax.js'

const bright = 0xf3f1ea
function branch(a, point) {
  const m = exhibit([0.062, 22.16, 39.38], [0, 4.924, 0.621])
  const g = m.root
  sweep(g, [0, -0.373, 0], 33.461, 0.237)
  const { scene, screen, develop } = recording(m, [-1.128, -23.14])
  junction(scene, { z: -28.85, signals: true })
  lorry(scene, [0, 0, door.truck])
  cyclist(scene, [-6.952, 0, -29.08])
  vehicle(scene, [-3.75, 0, -38.675], 0x735039, Math.PI)
  for (const o of scene.children.filter((o) => o.travel)) {
    o.traverse((p) => {
      if (p.isMesh && p.userData.coach) p.castShadow = true
    })
  }
  const width = 16.5
  const views = [C.ice, C.amber].map((color, i) => {
    const frame = screen(g, [(i - 0.5) * (width + 0.62), 7.376, -3.4], width, color, camera.focal, -0.347)
    // The height bracket is drawn on the plate in image coordinates.
    const brace = group(frame.lamp)
    const steel = ink(color)
    const stay = box(brace, [0.012, 0, 0.024], [0.051, 1, 0.011], steel)
    const ticks = [-1, 1].map(() => box(brace, [-0.074, 0, 0.024], [0.213, 0.041, 0.011], steel))
    frame.setHeight = (observed) => {
      const s = width / camera.width
      const h = observed.height * s
      const px = (s * camera.focal) / observed.depth
      brace.position.set(px * 1.313 + 0.241, px * (door.centre - camera.level), 0.008)
      stay.scale.y = h
      ticks.forEach((o, i) => (o.position.y = (i - 0.5) * h))
    }
    m.label(group(frame.lamp, [0, 4.649, 0]), '', color)
    return frame
  })
  pinRow(m, [0, 1], 14)

  // The zero on each short post refers to the car origin. Metres and
  // seconds share a line only for the original constant-speed motion.
  const road = group(g, [0, 0, 5.157])
  const nickel = paint(0x68635b, 0.918, 0.235)
  const ground = paint(0x262525, 0.167, 0.625)
  const lacquer = ink(0x10100f)
  const n = 31.315
  box(road, [0, -0.236, 0], [n, 0.412, 6.61], nickel, 0.121)
  box(road, [0, -0.068, 0], [n - 0.13, 0.136, 6.456], ground, 0.061)
  box(road, [0, 0.009, 2.371], [n - 0.231, 0.016, 0.694], lacquer)
  for (const side of [-1, 1]) {
    box(road, [0, 0.024, side * 3.089], [n - 0.41, 0.013, 0.019], nickel)
  }
  const scale = []
  for (let k = 0; k <= 96; k++) {
    const major = k % 4 === 0
    const d = major ? 0.429 : 0.208
    const x = k / 4 - 12
    scale.push([
      [x, 0.036, 2.667 - d / 2],
      [major ? 0.038 : 0.021, 0.024, d],
      k % 32 === 0 ? bright : 0xa39987
    ])
  }
  cells(road, scale, 0.883)
  const nodes = []
  for (let index = 0; index < 4; index++) {
    const x = index * 8 - 12
    const object = marker(road, [x, 0.154, 2.354], 0.124, C.ice)
    nodes.push({ object, index })
    typeOnPlane(road, index + ' s', [x, 0.057, 2.868], 1.512, bright, 0.987)
    box(road, [x, 0.013, -0.063], [0.019, 0.009, 4.41], ink(C.ice, 0.281))
  }
  const source = group(road, [0, 0, 0.013])
  const white = vehicle(source, [0, 0, 0], undefined, -Math.PI / 2)
  const blue = ghost(source, C.ice)
  blue.rotation.y = -Math.PI / 2
  const reference = ring(road, [0, 0.227, 2.355], 0.303, 0.059, bright)
  const segment = box(road, [0, 0.073, 1.754], [1, 0.057, 0.124], ink(C.amber))
  const tips = [C.amber, C.ice].map((col) => box(road, [0, 0.079, 1.492], [0.096, 0.077, 0.714], ink(col)))
  shadow(g, [0, -0.366, 4.611], 46, 11.804, 0.878)
  let deceleration,
    chosen,
    manual = true
  function show(t) {
    const { recorded, action, delta } = exposures(t, deceleration)
    const d = action.d
    white.position.x = action.d - 12
    white.travel(d)
    blue.position.x = recorded.d - 12
    blue.travel(recorded.d)
    blue.visible = delta > 0.105
    reference.position.x = recorded.d - 12
    segment.position.x = white.position.x + delta / 2
    segment.scale.x = Math.max(delta, 0.001)
    tips[0].position.x = white.position.x
    tips[1].position.x = blue.position.x
    for (const [i, pos] of [recorded, action].entries()) {
      views[i].camera.position.set(0, camera.level, -pos.d - camera.forward)
      views[i].setHeight(pos)
      m.labels[i].caption = (i ? '新动作  ' : '原速  ') + f(pos.height, 1) + ' px'
    }
    develop(recorded.d + '/' + action.d)
  }
  function adjust(value, time = 3) {
    deceleration = value
    chosen = time
    const list = [0, 1, 2, 3].map((t) => exposures(t, value))
    const s = list[time]
    m.probe = {
      target: time,
      home: 3,
      value,
      count: 4,
      nodes,
      choices: ['分叉时', '第 1 秒', '第 2 秒', '第 3 秒'],
      description: '相同历史之后，比较哪个时刻'
    }
    m.trace = {
      title: '同一扇尾门在两路画面里有多高？',
      head: ['秒', '间距 m', '原速 px', '新动作 px'],
      rows: list.map(({ seconds, delta, recorded, action }) => [
        seconds,
        f(delta),
        f(recorded.height, 1),
        f(action.height, 1)
      ]),
      selected: time,
      note: '两台针孔相机从同一个位置出发，焦距都是 810 像素。卡车停在原地。相机到尾门的初始纵深为 33.19 米，门高 2.198 米。门的像高按焦距 × 门高 ÷ 当前纵深计算，单位为每幅 960 × 540 画面里的像素。'
    }
    show(time)
    report(
      m,
      [
        ['原速', f(s.recorded.d) + ' m'],
        ['新动作', f(s.action.d) + ' m'],
        ['车位间距', f(s.delta) + ' m']
      ],
      's(t) = 8t − ½at²  ·  速度降到 0 后保持静止',
      [
        ['原速', C.ice],
        ['新动作', C.amber]
      ]
    )
  }
  m.adjust = adjust
  adjust(a, point)
  m.print = (v) => {
    manual = v === null
  }
  m.animate((t) => show(manual ? chosen : 3 * clamp(t * 1.153)))
  direct(
    m,
    [0, [0.023, 13.129, 40.621], [0.01, 6.535, -0.2]],
    [0.346],
    [0.666, [-3.092, 23.153, 39.407], [0, 4.65, -0.14]],
    [1, [4.049, 17.892, 40.064], [0, 5.54, -0.176]]
  )
  return m
}

export function waymoworldmodel(index, v, { target } = {}) {
  if (index === 0) return branch(v[0], target)
  if (index === 1) return blocked(v[1], target)
  if (index === 2) return conditions(v[2], target)
  return register(v[3], target)
}
// Sight-line test. On the left, a metre-scale cut-out of the street.
// On the right, a live exposure from the fixed eye. The reticle points
// to the selected direction even when it terminates on the lorry.
function blocked(x, point) {
  const m = exhibit([0.341, 31.25, 29.16], [0, 1.124, 0.391])
  const g = m.root
  const { scene, screen, develop } = recording(m, [-3.947, -9.84])
  const road = junction(scene, { center: -2.533, z: -15, signals: true })
  road.scale.x = 1.372
  sweep(g, [-0.91, -0.46, 0.947], 32.8, 0.277)
  const source = lorry(scene, [x, 0, -7.1]),
    actor = cyclist(scene, [-6, 0, -15])
  const plate = screen(g, [6.66, 4.314, -1.781], 16.64, C.white, 1260, -0.732)
  const lens = plate.camera
  lens.position.copy(visor)
  lens.lookAt(-5.764, 1.057, -15)
  lens.updateMatrixWorld()
  m.label(group(plate.lamp, [0, 4.685, 0]), '', C.white)
  const recorder = group(plate.lamp)
  const focus = ink(C.amber)
  for (const s of [-1, 1]) {
    for (const j of [-1, 1]) {
      box(recorder, [s * 0.223, j * 0.324, 0.024], [0.224, 0.043, 0.026], focus)
      box(recorder, [s * 0.314, j * 0.241, 0.024], [0.047, 0.213, 0.026], focus)
    }
  }
  const key = paint(0x746f61, 0.884, 0.247)
  const metal = paint(0x625e59, 0.841, 0.319)
  const black = paint(0x242526, 0.1, 0.763)
  // Focus and vehicle coordinates are shared with the full street. The
  // positioning transform is a translation so that the handle moves 1:1.
  const slab = group(g, [-4.379, 0, 7.117])
  box(slab, [-3.742, -0.185, -7.196], [11.697, 0.322, 20.695], metal, 0.117)
  box(slab, [-3.742, -0.041, -7.196], [11.562, 0.082, 20.571], black, 0.052)
  shadow(slab, [-3.742, -0.414, -7.196], 19.269, 28.86, 0.83)
  for (const edge of [-9.23, 1.782])
    box(slab, [edge, 0.015, -7.196], [0.048, 0.019, 20.2], ink(0xc2b294, 0.621))
  const dashed = []
  for (let j = 0; j < 10; j++)
    dashed.push([[-2.506, 0.016, 1.968 - 1.435 * j], [0.048, 0.031, 0.698], bright])
  for (let j = 0; j < 9; j++)
    dashed.push([[-8.224 + j * 1.11, 0.014, -12.943], [0.472, 0.018, 1.156], 0x73716c])
  for (let j = -28; j <= -4; j++) {
    dashed.push([[j / 4, 0.027, -3.116], [j % 4 ? 0.013 : 0.041, 0.024, j % 4 ? 0.168 : 0.348], 0xb4aea5])
  }
  cells(slab, dashed, 0.75)
  vehicle(slab)
  const replica = lorry(slab, [x, 0, -7.1])
  cyclist(slab, [-6, 0, -15])
  const knob = group(replica, [0, 3.335, 0])
  marker(knob, [0, -0.054, 0], 0.282, 0x201e1c).scale.y = 0.375
  const dial = marker(knob, [0, 0.024, 0], 0.142, bright)
  ring(knob, [0, -0.063, 0], 0.394, 0.095, C.amber)
  box(slab, [-4, 3.237, -7.1], [6, 0.025, 0.036], ink(C.white, 0.823))
  marker(slab, visor.toArray(), 0.114, C.white)
  const line = bar(slab, [0, 0, 0], [0, 1, 0], 0.041, focus)
  const beyond = stroke(
    slab,
    [
      [0, 0, 0],
      [0, 1, 0]
    ],
    C.white,
    0.818,
    0.039
  )
  const up = new T.Vector3(0, 1, 0)
  const connect = (o, a, b) => {
    const direction = b.clone().sub(a)
    const size = direction.length()
    if (size < 1e-5) {
      o.visible = false
      return
    }
    o.visible = true
    if (o === line) o.position.lerpVectors(a, b, 0.5)
    else o.position.copy(a)
    o.quaternion.setFromUnitVectors(up, direction.normalize())
    o.scale.y = size
    if (o === beyond) {
      o.material.dashSize = 0.172 / size
      o.material.gapSize = 0.124 / size
    }
  }
  m.label(knob, '卡车位置', C.ice)
  pinRow(m, [0, 1], 21)
  const pin = marker(slab, [0, 0, 0], 0.135, C.white)
  const end = marker(slab, [0, 0, 0], 0.12, C.mint)
  const rack = group(g, [6.71, 0.137, 6.946])
  box(rack, [0, -0.201, -0.52], [16.8, 0.312, 3.933], key, 0.097)
  box(rack, [0, -0.068, -0.52], [16.74, 0.11, 3.837], black)
  const graduations = []
  for (let j = 0; j <= 80; j++) {
    const major = j % 5 === 0
    graduations.push([
      [-6.687 + j * 0.18, 0.021, -0.53],
      [major ? 0.034 : 0.019, 0.022, major ? 0.344 : 0.174],
      major ? 0xddd2bf : 0x8b887b
    ])
  }
  cells(rack, graduations, 0.881)
  const fixed = [C.ice, C.white].map((c, k) => {
    const bed = group(rack, [-6.687, 0.007, -1.411 + k * 1.757])
    typeOnPlane(bed, k ? 'MESH' : 'BOX', [-0.876, 0.022, 0], 1.34, c)
    box(bed, [7.2, 0.083, 0], [14.4, 0.18, 0.448], key, 0.032)
    box(bed, [7.2, 0.187, 0], [14.344, 0.056, 0.373], ink(0x121212))
    const rod = box(bed, [0, 0.239, 0], [1, 0.051, 0.22], ink(c))
    const needle = box(bed, [0, 0.268, 0], [0.074, 0.234, 0.576], ink(c))
    return (distance, color) => {
      rod.position.x = 0.45 * distance
      rod.scale.x = 0.9 * distance
      needle.position.x = 0.9 * distance
      for (const o of [needle, rod]) o.material.color.set(color ?? c)
    }
  })
  const adjust = (value, which = 0) => {
    source.position.x = replica.position.x = value
    const list = intercept(source, actor)
    const { name, point: target, hit, distance, foot } = list[which]
    const c = hit ? C.hot : C.mint
    const stop = hit?.point ?? target
    const point2 = target.clone().project(lens)
    recorder.position.set((16.64 / 2) * point2.x, ((16.64 * 9) / 32) * point2.y, 0.05)
    focus.color.set(c)
    connect(line, visor, stop)
    connect(beyond, stop, target)
    pin.position.copy(target)
    end.position.copy(stop)
    end.material.color.set(c)
    fixed[0](foot ?? distance)
    fixed[1](hit?.distance ?? distance, c)
    m.labels[0].caption = name + (hit ? ' · 被挡住' : ' · 未遮挡')
    m.labels[0].color = c
    m.labels[1].caption = '卡车 x = ' + f(value) + ' m'
    m.handle = { at: dial, axis: new T.Vector3(1, 0, 0), value }
    m.probe = {
      value,
      home: 0,
      target: which,
      count: 3,
      nodes: [],
      choices: checks.map(([name]) => name),
      description: '从同一个视点望向哪里'
    }
    develop(value)
    m.trace = {
      title: '外框和实际车身，判断相同吗？',
      head: ['方向', '外框 m', '车模 m', '目标 m'],
      rows: list.map(({ name, foot, hit, distance }) => [
        name,
        foot === null ? '无阻挡' : f(foot),
        hit ? f(hit.distance) : '无阻挡',
        f(distance)
      ]),
      selected: which,
      note: '从同一成像中心发出三条视线。BOX 只测 2.52 × 7 米的外接矩形。MESH 取三维车模上最近的交点。没有交点时，刻度延伸到目标。把卡车移到 −5.25 米，比较头盔和后轮轴。外框包括了车厢和车头附近的空隙。'
    }
    return report(
      m,
      [
        ['目标距离', f(distance) + ' m'],
        ['实际视线', f(hit?.distance ?? distance) + ' m'],
        ['车模', hit ? '遮挡' : '未挡']
      ],
      'P(u) = O + u (P − O)  ·  0 ≤ u ≤ 1',
      [
        ['外框 BOX', C.ice],
        ['车模 MESH', c]
      ]
    )
  }
  m.adjust = adjust
  adjust(x, point)
  direct(
    m,
    [0, [6.616, 24.468, 31.795], [0.244, 1.996, 0.213]],
    [0.468],
    [1, [-4.943, 31.971, 26.727], [-0.714, 0.951, 0.641]]
  )
  return m
}
function conditions(option, which = 2) {
  const m = exhibit([-0.504, 1.954, 0], [-0.504, 1.954, -16.671])
  const g = m.root
  const rho = densities[option]
  const road = junction(g, { signals: true, weather: option === 1 ? 1 : option === 2 ? 0.649 : 0 })
  if (road.rain) road.rain.visible = false
  vehicle(g, [0.647, 0, -7.447])
  cyclist(g, [-1.409, 0, -15])
  const truck = lorry(g, [-3.914, 0, -28.5], Math.PI)
  const nodes = sights.map(([, p], index) => ({ object: group(g, p), index }))
  const trans = (d) => transmission(rho, d)
  m.fog = rho
  if (option === 1) wet(m, road)
  if (option) overcast(m, road, truck, option === 1)
  m.levelView = true
  m.angle = 33.1
  direct(m, [0], [1])
  const [name, position] = sights[which]
  const distance = -position[2]
  const reference = nodes[which].object
  m.label(reference, name, C.white)
  pinRow(m, [0], 68)
  const direction = new T.Vector3()
  const place = m.layoutTags
  m.layoutTags = (stage, w, h) => {
    const z = -reference.getWorldPosition(direction).applyMatrix4(stage.camera.matrixWorldInverse).z
    m.labels[0].caption = name + '  ' + f(z, 1) + ' m · ' + pct(trans(z))
    place(stage, w, h)
  }
  m.probe = {
    value: option,
    home: 2,
    target: which,
    count: 3,
    nodes,
    choices: sights.map(([n]) => n),
    description: '测量哪一个距离处的透射率'
  }
  m.trace = {
    title: '雾对远处物体的影响',
    head: ['初始纵深 m', 'ρd', '透射率', '雾色占比'],
    rows: sights.map(([, p]) => {
      const d = -p[2]
      return [d, f(rho * d, 3), pct(trans(d)), pct(1 - trans(d))]
    }),
    selected: which,
    note: '初始相机沿道路水平向前，三个标记点的纵深分别是 5、15、25 米。旋转镜头时，浮标会按新的视轴深度重算。表中始终使用初始机位。透射率只控制雾的混合比例，降雨时还有湿路反射和雨丝。'
  }
  return report(
    m,
    [
      ['场景系数 ρ', f(rho, 3)],
      ['测点', name],
      [distance + ' m 透射率', pct(trans(distance))]
    ],
    'T(d) = exp[−(ρd)²]',
    [['视轴深度', C.ice]]
  )
}
// Two copies of the same mesh. The first sits in the camera's field,
// in metres, exactly where the rays were sampled. Rotate only the
// tabletop replica. It is independent of the camera's calibration.
let returns
function register(delta, which) {
  const m = exhibit([0.093, 8.826, 21.234], [-0.101, 1.843, -0.181])
  const g = m.root
  sweep(g, [-0.514, -0.245, 0], 15.941, 0.274)
  const { scene, screen, develop } = recording(m, [0, 0])
  junction(scene, { z: -9.86 })
  const truck = lorry(scene, [0, 0, 0])
  returns ??= scan(truck)
  const width = 9.42
  const s = width / scanner.width
  const display = screen(g, [4.367, 2.684, -1.624], width, C.mint, scanner.focal, -0.337)
  display.camera.position.set(0, scanner.y, scanner.z)
  develop('truck')
  const tray = display.lamp
  const floor = paint(0x272523, 0.247, 0.541)
  const nickel = paint(0x8f8677, 0.896, 0.253)
  const charcoal = ink(0x111212)
  const model = group(g, [-5.081, 0, -0.326])
  model.rotation.y = 0.962
  box(model, [0, -0.118, 0.802], [4.056, 0.192, 9.974], nickel, 0.067)
  box(model, [0, -0.023, 0.802], [3.996, 0.046, 9.889], floor)
  shadow(model, [0, -0.227, 0.812], 7.632, 12.31, 0.792)
  lorry(model, [0, 0, 0])
  const centre = 3.4835
  for (const side of [-1, 1]) {
    box(model, [side * 1.844, 0.014, -0.004], [0.024, 0.021, 8.117], nickel)
    box(model, [side * 1.663, 0.038, centre], [0.503, 0.026, 0.043], ink(C.amber))
  }
  const gauge = group(model, [-1.653, 0.019, centre])
  box(gauge, [0, 0.014, 0], [0.418, 0.027, 3.318], charcoal)
  cells(
    gauge,
    Array.from({ length: 61 }, (_, i) => [
      [0.083, 0.041, i * 0.05 - 1.5],
      [i % 5 ? 0.071 : 0.179, 0.01, i % 5 ? 0.008 : 0.017],
      i === 30 ? C.amber : bright
    ]),
    0.85
  )
  const handle = group(gauge)
  marker(handle, [0, 0.129, 0], 0.121, 0x171718)
  const tip = marker(handle, [0, 0.237, 0], 0.086, C.white)
  ring(handle, [0, 0.11, 0], 0.162, 0.035, C.mint)
  const slab = group(model)
  const echo = cloud(
    slab,
    returns.map((p) => p.toArray()),
    C.mint,
    0.065,
    0.924
  )
  const plane = group(slab, [0, 0, centre])
  const head = box(plane, [0, 3.229, 0], [2.52, 0.029, 0.022], ink(C.mint))
  const drop = []
  for (const sign of [-1, 1]) {
    drop.push(box(plane, [sign * 1.269, 1.62, 0], [0.019, 3.215, 0.019], ink(C.mint, 0.646)))
    box(plane, [sign * 1.5, 0.041, 0], [0.465, 0.031, 0.046], ink(C.mint))
    box(model, [sign * 1.294, 1.937, centre], [0.023, 2.388, 0.016], ink(C.amber))
  }
  const bases = box(model, [0, 3.162, centre], [2.531, 0.026, 0.021], ink(C.amber))
  const bridge = box(model, [0, 3.242, 0], [0.062, 0.033, 1], ink(C.white))
  const anchor = marker(model, [0, 0, 0], 0.087, C.amber)
  const sample = marker(slab, [0, 0, 0], 0.065, C.mint)
  // The negative-bias view uses an explicit x-ray layer. Suppress it at
  // positive offsets so the truck correctly occludes far-side points.
  function through(object, behind) {
    object.material.depthTest = !behind
    object.material.transparent = true
    object.material.depthWrite = false
    object.renderOrder = behind ? 5 : 1
  }
  const line = group(tray, [0, 0, 0.054])
  const image = cloud(
    line,
    returns.map((p) => {
      const { u, v } = pixel(p)
      return [(u - 480) * s, (270 - v) * s, 0]
    }),
    C.mint,
    0.112,
    0.917
  )
  const beads = image.geometry.getAttribute('position')
  const glass = loupe(tray, display, s)
  const spots = stencil.map(([, col, row], index) => {
    const p = pixel(returns[row * scanner.columns + col])
    const object = group(tray, [(p.u - 480) * s, (270 - p.v) * s, 0.047])
    ring(object, [0, 0, 0], 0.111, 0.029, C.amber).rotation.x = 0
    return { object, index }
  })
  m.label(head, '', C.mint)
  m.label(group(tray, [0, 2.742, 0]), '', C.amber)
  pinRow(m, [0, 1], 23)
  const adjust = (value, target = 2) => {
    const { image: projected, depthRMSE, pixelRMSE, selected } = misalignment(returns, value)
    const { actual, shifted, name, error, src } = selected[target]
    const behind = value < 0
    const xray = value <= 0.004
    handle.position.z = value
    slab.position.z = value
    bridge.position.z = centre + value / 2
    bridge.scale.z = Math.max(0.003, Math.abs(value))
    bridge.visible = value !== 0
    bases.visible = value !== 0
    echo.material.opacity = behind ? 0.627 : 0.965
    for (const o of [echo, head, ...drop, sample]) through(o, xray)
    anchor.position.copy(returns[src])
    sample.position.copy(returns[src])
    through(anchor, true)
    sample.renderOrder = 6
    projected.forEach(({ shifted: { u, v } }, i) => beads.setXYZ(i, (u - 480) * s, (270 - v) * s, 0))
    beads.needsUpdate = true
    image.frustumCulled = false
    glass(actual, shifted)
    spots.forEach(({ object }, i) => object.scale.setScalar(i === target ? 1.41 : 0.784))
    m.labels[0].caption = behind
      ? '透视回波  ' + f(value) + ' m'
      : value === 0
        ? '深度重合'
        : '回波  +' + f(value) + ' m'
    m.labels[1].caption = name + '  ' + f(error) + ' px'
    m.probe = {
      home: 2,
      target,
      value,
      count: 3,
      nodes: spots,
      choices: stencil.map(([n]) => n),
      description: '放大尾门上的哪一个回波'
    }
    m.handle = { at: tip, axis: new T.Vector3(0, 0, 1).applyQuaternion(model.quaternion), value }
    m.trace = {
      title: '同样的纵深误差，投影会错开多少？',
      head: ['测点', '表面深度 m', '回波深度 m', '偏差 px'],
      rows: selected.map(({ name, actual, shifted, error }) => [
        name,
        f(actual.d, 3),
        f(shifted.d, 3),
        f(error)
      ]),
      selected: target,
      note:
        '从相机光心投出 23 × 21 条射线，取卡车表面的首个交点。只沿道路平移回波，正值朝向相机。画幅 960 × 540，焦距 1024 像素。右侧圆镜放大两倍，误差按原图计。全部 483 个点的重投影误差均方根为 ' +
        f(pixelRMSE) +
        ' 像素。负值时左侧以透视方式显示车厢内的回波。'
    }
    return report(
      m,
      [
        ['表面样点', returns.length],
        ['深度 RMSE', f(depthRMSE) + ' m'],
        ['投影偏差', f(error) + ' px']
      ],
      'Δr = f · √(X² + Y²) · |1 / (Z − δ) − 1 / Z|',
      [
        ['表面', C.amber],
        ['回波', C.mint]
      ]
    )
  }
  m.adjust = adjust
  adjust(delta, which)
  direct(
    m,
    [0, [-1.447, 8.248, 21.258], [0.021, 2.152, -0.119]],
    [0.367],
    [0.773, [0.748, 11.422, 20.601], [0.118, 1.736, -0.428]],
    [1]
  )
  return m
}
// Sample a second portion of the same camera exposure. Trails and markers
// exist only on this measurement layer, outside the texture being enlarged.
function loupe(tray, display, s) {
  const radius = 106 * s
  const mount = group(tray, [351 * s, 0.162, 0.133])
  for (const [r, t, c, z] of [
    [121, 14, 0x121211, 0],
    [120, 1.71, 0xaea596, 0.01],
    [109, 1.45, 0xb7ac97, 0.013]
  ]) {
    ring(mount, [0, 0, z], r * s, t * s, c).rotation.x = 0
  }
  const face = mesh(mount, new T.CircleGeometry(radius, 96), display.film, [0, 0, 0.016])
  const pos = face.geometry.getAttribute('position')
  const uv = face.geometry.getAttribute('uv')
  const guide = ring(mount, [0, 0, 0.023], 0.147, 0.052, C.amber)
  guide.rotation.x = 0
  ring(mount, [0, 0, 0.018], radius, 0.008, C.white, 0.79).rotation.x = 0
  const pin = mesh(mount, new T.CircleGeometry(0.078, 33), ink(C.mint), [0, 0, 0.036])
  const thread = box(mount, [0, 0, 0.022], [1, 0.023, 0.013], ink(C.white))
  return (actual, shifted) => {
    const x = (actual.u + shifted.u) * 0.5
    const y = (actual.v + shifted.v) * 0.5
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (x + pos.getX(i) / (2 * s)) / 960, 1 - (y - pos.getY(i) / (2 * s)) / 540)
    }
    uv.needsUpdate = true
    const dx = 2 * (shifted.u - x) * s,
      dy = 2 * (y - shifted.v) * s
    pin.position.set(dx, dy, 0.036)
    guide.position.set(-dx, -dy, 0.023)
    const length = Math.hypot(dx, dy)
    thread.visible = length > 0.121
    thread.scale.x = Math.max(0.001, 2 * length - 0.204)
    thread.rotation.z = Math.atan2(dy, dx)
  }
}

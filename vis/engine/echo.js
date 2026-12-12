// A soft point spread changes with range and bearing. Positions, intensities,
// beam indices and the selected return stay attached to the original packet.
import * as T from '../../assets/vendor/three.js'
import { C, add, ring, marker, stroke, ease } from './geometry.js'
import { lidarWorld, PROBE } from '../lessons/sensors.js'
import { sweepIndex } from '../lessons/sweep.js'

const catalogue = new WeakMap()
function lookUp(packet, box) {
  if (!catalogue.has(packet)) catalogue.set(packet, sweepIndex(packet.points, box))
  return catalogue.get(packet)
}

function field(root, points, index) {
  const g = new T.BufferGeometry()
  const positions = new Float32Array(points.length * 3)
  const survey = new Float32Array(points.length * 4)
  for (const { id, distance, heading, truck } of index.samples) {
    const sample = points[id]
    positions.set(lidarWorld(sample), 3 * id)
    survey.set([heading, distance, +truck, sample[3] / 255], 4 * id)
  }
  g.setAttribute('position', new T.BufferAttribute(positions, 3))
  g.setAttribute('survey', new T.BufferAttribute(survey, 4))
  const bearing = { value: 0 },
    range = { value: 0 },
    scale = { value: 0 },
    density = { value: 1 }
  const mat = new T.ShaderMaterial({
    uniforms: { bearing, range, scale, density },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float bearing,range,scale;
      attribute vec4 survey;
      varying vec3 pigment;
      varying float light,alpha;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        if (survey.y>range) {
          gl_Position=vec4(3.,3.,3.,1.);
          gl_PointSize=0.;
          return;
        }
        float age=mod(bearing-survey.x,6.28318531);
        light=exp(-9.*age)+.82*exp(-92.*(6.28318531-age));
        float glint=pow(survey.w,.61);
        float h=smoothstep(-.32,2.93,position.y);
        vec3 cool=mix(vec3(.246,.412,.507),vec3(.562,.72,.77),h);
        cool+=glint*vec3(.48,.39,.33);
        vec3 amber=mix(vec3(.949,.574,.261),vec3(1.,.906,.643),glint);
        pigment=mix(cool,amber,survey.z);
        pigment=mix(pigment,vec3(1.,.984,.892),light*(.86-.35*survey.z));
        float field=clamp(1.-.0091*survey.y,.569,1.);
        float nearBody=smoothstep(.91,2.76,survey.y);
        alpha=mix(.044,1.,nearBody)*field*(.74+.26*h+.16*glint)+.41*survey.z;
        float diameter=clamp(scale/max(.1,-p.z),1.73,3.72);
        gl_PointSize=diameter*(1.+.6*survey.z+.31*light)*2.07;
      }`,
    fragmentShader: `
      uniform float density;
      varying vec3 pigment;
      varying float light,alpha;
      void main(){
        float r=length(gl_PointCoord-.5);
        if(r>.5)discard;
        float core=1.-smoothstep(.073,.262,r);
        float halo=(.096+light*.175)*exp(-11.*r*r);
        gl_FragColor=vec4(pigment,density*clamp(core*alpha+halo*min(alpha,1.),0.,1.));
      }`
  })
  const cloud = add(root, new T.Points(g, mat))
  cloud.renderOrder = 3
  const size = new T.Vector2()
  cloud.onBeforeRender = (renderer) => {
    scale.value = renderer.getDrawingBufferSize(size).y * 0.067
  }
  return { bearing, range, density, cloud }
}
// Select one real endpoint per beam within a narrow azimuth interval.
// Missing channels are gaps. Never send a line through a car to a ground plane.
function chords(root, points) {
  const g = new T.BufferGeometry()
  const vertices = new T.BufferAttribute(new Float32Array(32 * 2 * 3), 3)
  vertices.setUsage(T.DynamicDrawUsage)
  g.setAttribute('position', vertices)
  const colors = new T.BufferAttribute(new Float32Array(32 * 2 * 3), 3)
  g.setAttribute('color', colors)
  const m = new T.LineBasicMaterial({
    vertexColors: true,
    opacity: 0.216,
    transparent: true,
    depthWrite: false,
    toneMapped: false
  })
  const beams = add(root, new T.LineSegments(g, m))
  beams.renderOrder = 2
  beams.frustumCulled = false
  const source = [0, 1.84, 0]
  const warm = new T.Color(C.amber),
    ice = new T.Color(0x9bdeeb)
  return (selected, strength) => {
    let count = 0
    for (const hit of selected) {
      if (hit.distance < 0.88) continue
      const target = lidarWorld(points[hit.id])
      const tint = hit.truck ? warm : ice
      colors.setXYZ(count, tint.r * 0.39, tint.g * 0.39, tint.b * 0.39)
      vertices.setXYZ(count++, ...source)
      colors.setXYZ(count, tint.r, tint.g, tint.b)
      vertices.setXYZ(count++, ...target)
    }
    m.opacity = strength
    g.setDrawRange(0, count)
    vertices.needsUpdate = colors.needsUpdate = true
  }
}

export function echo(m, packet, box) {
  const { points } = packet,
    root = m.root
  const index = lookUp(packet, box)
  const { bearing, range } = field(root, points, index)
  const beam = chords(root, points)
  const rim = ring(root, [0, 0.025, 0], 1, 0.0022, C.ice, 0.677)
  const lens = lidarWorld(points[PROBE])
  const pin = marker(root, lens, 0.091, C.white)
  const guide = stroke(root, [lens, [lens[0], 0.02, lens[2]]], C.amber, 0.833, 0.068)
  const foot = ring(root, [lens[0], 0.023, lens[2]], 0.176, 0.019, C.amber, 0.872)
  m.label(() => (pin.visible ? lens : null), '#' + PROBE, C.amber, [-21, -32])
  const limit = index.samples[PROBE].distance
  m.animate((t) => {
    const angle = index.headingAt(t)
    bearing.value = angle
    beam(index.beamAt(angle, range.value), 0.217 * (1 - ease((t - 0.81) / 0.129)))
    const show = range.value >= limit && t > 0.52
    pin.visible = guide.visible = foot.visible = show
    pin.scale.setScalar(1 + ease((t - 0.496) / 0.27) * 0.62)
  })
  return {
    total: index.totals(Infinity)[1],
    measure(radius) {
      rim.scale.setScalar(radius)
      range.value = radius
      return index.totals(radius)
    }
  }
}

// Hold the last measured return briefly over the first grid. Reading
// the shot in reverse must always restore the same cloud and bearing.
export function descend(m, packet, box, radius) {
  const index = lookUp(packet, box)
  const root = m.root
  const look = field(root, packet.points, index)
  look.bearing.value = index.headingAt(1)
  look.range.value = radius
  const at = lidarWorld(packet.points[PROBE])
  const pin = marker(root, at, 0.14742, C.white)
  const guide = stroke(root, [at, [at[0], 0.02, at[2]]], C.amber, 0.833, 0.068)
  const foot = ring(root, [at[0], 0.023, at[2]], 0.176, 0.019, C.amber, 0.872)
  m.label(() => (pin.visible ? at : null), '#' + PROBE, C.amber, [-21, -32])
  m.animate((t) => {
    const f = 1 - ease((t - 0.034) / 0.165)
    look.cloud.visible = f > 0
    look.density.value = f
    pin.visible = guide.visible = foot.visible = t < 0.154
    pin.scale.setScalar(1 - ease((t - 0.061) / 0.092))
    guide.material.opacity = 0.833 * f
    foot.material.opacity = 0.872 * f
  })
}

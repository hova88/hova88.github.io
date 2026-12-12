import * as T from '../../assets/vendor/three.js'
import { mesh, clamp } from './geometry.js'
import { cabin } from './cabin.js'
import { powertrain } from './chassis.js'
import { wheelbase, tireRadius } from './kinematics.js'

import { planeAt } from '../section.js'

// Intersect a moving transverse plane with the actual body. Clean the
// sectional envelope with a 2D hull, excluding mirrors and road wheels.
// Index the edges by longitudinal interval once, off the pointer hot path.
export function sections(shell) {
  const intervals = Array.from({ length: 100 }, () => [])
  const slice = (z) => clamp(Math.floor((z + 2.5) * 20), 0, 99)
  for (const panel of shell.children) {
    if (
      !panel.isMesh ||
      !['body', 'glass', 'glassSide', 'deck', 'lower', 'well'].includes(panel.material.name)
    )
      continue
    const g = panel.geometry
    const v = g.attributes.position.array,
      idx = g.index.array
    const used = new Set()
    for (let i = 0; i < idx.length; i++) {
      const a = idx[i],
        b = idx[i % 3 === 2 ? i - 2 : i + 1]
      const key = Math.min(a, b) * g.attributes.position.count + Math.max(a, b)
      if (used.has(key)) continue
      used.add(key)
      const z1 = v[a * 3 + 2],
        z2 = v[b * 3 + 2]
      if (z1 === z2) continue
      const edge = [v[a * 3], v[a * 3 + 1], z1, v[b * 3], v[b * 3 + 1], z2]
      for (let j = slice(Math.min(z1, z2)); j <= slice(Math.max(z1, z2)); j++) intervals[j].push(edge)
    }
  }
  function boundary(points) {
    const path = []
    for (const c of points) {
      while (path.length >= 2) {
        const a = path.at(-2),
          b = path.at(-1)
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 1e-7) break
        path.pop()
      }
      path.push(c)
    }
    path.pop()
    return path
  }
  return (z) => {
    const points = []
    for (const [x, y, a, u, v, b] of intervals[slice(z)]) {
      const t = (z - a) / (b - a)
      if (t < 0 || t > 1) continue
      const X = x + t * (u - x)
      if (Math.abs(X) > 1.016) continue
      points.push([X, y + t * (v - y)])
    }
    if (points.length < 3) return []
    points.sort(([x, y], [u, v]) => x - u || y - v)
    return [...boundary(points), ...boundary(points.reverse())]
  }
}
function endplate(parent, shell) {
  const hull = sections(shell)
  const geom = new T.BufferGeometry()
  const max = 256
  const vertices = new T.BufferAttribute(new Float32Array(max * 3), 3)
  vertices.setUsage(T.DynamicDrawUsage)
  geom.setAttribute('position', vertices)
  const edge = new Float32Array(max).fill(1)
  edge[0] = 0
  geom.setAttribute('scaleFromCentre', new T.BufferAttribute(edge, 1))
  const index = []
  for (let i = 1; i < max - 1; i++) index.push(0, i, i + 1)
  geom.setIndex(index)
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { radius: { value: tireRadius }, wheel: { value: wheelbase / 2 } },
    vertexShader: `
      attribute float scaleFromCentre;
      varying float radial;
      varying vec3 p;
      void main(){
        p=position;
        radial=scaleFromCentre;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 p;
      varying float radial;
      uniform float radius;
      uniform float wheel;
      void main(){
        float arch=length(vec2(max(0.,p.y-radius),abs(p.z)-wheel));
        if(abs(p.x)>.647&&arch<.405)discard;
        if(p.z> -1.015&&p.z<1.367&&radial<.919&&p.y>.441&&abs(p.x)<.796)discard;
        float ramp=p.x*.73+p.y*.87;
        float brushed=sin(ramp*560.)*(1.-smoothstep(.001,.004,fwidth(ramp)));
        vec3 c=mix(vec3(.009,.011,.013),vec3(.082,.081,.074),smoothstep(-.74,1.54,ramp));
        c*=.934+.066*brushed;
        c=mix(c,vec3(.492,.292,.164),smoothstep(.978,.997,radial));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const plate = mesh(parent, geom, material)
  plate.frustumCulled = false
  return (z) => {
    const points = hull(z)
    const n = points.length
    plate.visible = n > 2 && n < max - 1
    if (!plate.visible) return
    let x = 0,
      y = 0
    for (let i = 0; i < n; i++) {
      const p = points[i]
      x += p[0]
      y += p[1]
      vertices.setXYZ(i + 1, p[0], p[1], z)
    }
    vertices.setXYZ(n + 1, ...points[0], z)
    vertices.setXYZ(0, x / n, y / n, z)
    geom.setDrawRange(0, n * 3)
    vertices.needsUpdate = true
  }
}

function sectionMaterial(mat, plane, side, inside = false) {
  const copy = mat.clone()
  const trim = mat.name === 'deck'
  copy.customProgramCacheKey = () => String(side) + String(trim) + String(inside)
  copy.onBeforeCompile = (shader) => {
    shader.uniforms.sliceZ = plane
    shader.vertexShader =
      'varying float along;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      along=transformed.z;
    `
      )
    shader.fragmentShader =
      'uniform float sliceZ;\nvarying float along;\n' +
      shader.fragmentShader
        .replace(
          '#include <clipping_planes_fragment>',
          `
       float clearance=${side}.0*(along-sliceZ);
       if(clearance<0.)discard;
       ${trim ? 'if(along>-.85 && along<1.526)discard;' : ''}
       float edge=1.-smoothstep(.001,.009+fwidth(clearance)*.667,clearance);
     `
        )
        .replace(
          '#include <opaque_fragment>',
          `
       ${inside ? 'outgoingLight*=.953-.473*smoothstep(.019,.895,clearance);' : ''}
       outgoingLight=mix(outgoingLight,vec3(1.86,.825,.319),edge*${inside ? '.413' : '.987'});
       #include <opaque_fragment>
     `
        )
  }
  return copy
}

export function sectioned(m) {
  const car = m.vehicle,
    shell = car.children[0]
  const plane = { value: -2.5 }
  const rig = powertrain(car)
  const cockpit = cabin(car)
  const plate = endplate(car, shell)
  const painted = []
  for (const panel of shell.children)
    if (panel.isMesh) {
      panel.material = sectionMaterial(panel.material, plane, 1)
      painted.push(panel.material)
    }
  for (const unit of [...rig.children, ...cockpit.children]) {
    const material = sectionMaterial(
      unit.material,
      plane,
      unit.parent === rig ? -1 : 1,
      unit.parent === cockpit
    )
    unit.material.dispose()
    unit.material = material
  }
  const release = m.cleanup
  m.cleanup = () => {
    release?.()
    painted.forEach((mat) => mat.dispose())
  }
  return (percent) => {
    const z = planeAt(percent)
    plane.value = z
    rig.visible = z > -1.79
    cockpit.visible = z > -1.25 && z < 1.505
    for (const panel of shell.children) if (panel.isMesh) panel.visible = z < 2.46
    plate(z)
  }
}

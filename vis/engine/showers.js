import * as T from '../../assets/vendor/three.js'
import { random } from './geometry.js'
import { reflection } from './reflection.js'
import { mineral } from './paving.js'

// Hold the camera still between takes. The contrast scale then changes
// with the weather only. Rough reflections sample a second, mirrored
// view, attenuated by high-frequency streaks in the wearing course.
export function wet(m, road) {
  const { uniforms, hidden } = reflection(m, 0, 0.603)
  const shader = mineral('road', 0xffffff, 'shower')
  const prior = shader.onBeforeCompile
  const floor = road.children.find((o) => o.material?.name === 'road')
  floor.material = shader
  hidden.push(floor)
  const release = m.cleanup
  m.cleanup = () => {
    release()
    shader.dispose()
  }
  const clock = { value: 0 }
  shader.onBeforeCompile = (s) => {
    prior(s)
    Object.assign(s.uniforms, uniforms, { moment: clock })
    s.vertexShader =
      'varying vec3 soaked;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        `
        #include <project_vertex>
        soaked=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
     `
      )
    s.fragmentShader =
      `
        uniform float moment;
        uniform mat4 projection;
        uniform sampler2D reflected;
        varying vec3 soaked;
     ` +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        vec4 h=projection*vec4(soaked,1.);
        vec2 uv=.5+.5*h.xy/max(.0001,h.w);
        vec2 p=soaked.xz;
        float ripple=texture2D(uStone,p*vec2(.0132,.00194)).g;
        float pool=texture2D(uStone,p*.0041).r;
        vec2 wind=texture2D(uStone,p*vec2(.0411,.0061)).ra;
        vec2 gust=texture2D(uStone,vec2(p.x,p.y*1.3)*.079+vec2(moment*.00514,-moment*.00361)).bg;
        float deposit=smoothstep(.227,.85,.507*ripple+.368*pool+.125*wind.x);
        vec2 shift=(gust-.5)*.009*(.291+abs(p.y)*.036)+(wind-.5)*.017;
        float inc=clamp(abs(normalize(cameraPosition-soaked).y),0.,1.);
        float glaze=.187+.719*pow(1.-inc,3.);
        vec3 mirrored=textureLod(reflected,clamp(uv+shift,vec2(.001),vec2(.999)),.636+inc*1.653+deposit*1.311).rgb;
        outgoingLight=mix(outgoingLight*.231,mirrored*vec3(.737,.854,.956),glaze*(.882-deposit*.483));
        #include <opaque_fragment>
     `
      )
  }
  // World-space rain. Let the ends wrap together above the buildings
  // and fade at both limits, independent of the animation frame rate.
  const rand = random(274)
  const count = 18764
  const positions = new Float32Array(count * 6)
  const exposure = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const x = rand() * 24 - 12,
      y = rand() * 10,
      z = rand() * 39 - 33
    const speed = 6.32 + rand() * 3.12
    for (let e = 0; e < 2; e++) {
      positions.set([x, y, z], i * 6 + e * 3)
      exposure.set([speed, e], i * 4 + e * 2)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(positions, 3))
  geo.setAttribute('weather', new T.BufferAttribute(exposure, 2))
  const streaks = new T.LineSegments(
    geo,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { moment: clock },
      vertexShader: `
      attribute vec2 weather;
      uniform float moment;
      varying float level;
      void main(){
        float s=weather.x;
        float t=mod(position.y+moment*s,10.);
        vec3 p=vec3(position.x+.11*t,10.-t,position.z+.041*t);
        p+=s*weather.y*vec3(.13,-1.,.041)*.017;
        vec4 d=modelViewMatrix*vec4(p,1.);
        level=.322*(1.-.79*weather.y)*smoothstep(.51,2.54,-d.z)
          *exp(-.075*max(0.,-d.z))*smoothstep(.0,.32,p.y)*(1.-smoothstep(9.,10.,p.y));
        gl_Position=projectionMatrix*d;
      }
    `,
      fragmentShader: `
      varying float level;
      void main(){
        gl_FragColor=vec4(.642,.724,.768,level);
        #include <colorspace_fragment>
      }
    `
    })
  )
  m.root.add(streaks)
  hidden.push(streaks)
  m.animate((t) => {
    clock.value = t * 12.951
  })
}
// Merge the skyline with the same radiance used by the exponential fog.
// A distant ridge otherwise stands out behind buildings already lost in it.
export function overcast(m, city, trailer, rain) {
  const sky = city.children.find((o) => o.renderOrder === -500)
  const tint = new T.Color(rain ? 0x656f75 : 0x999388)
  sky.material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: { tint: { value: tint } },
    vertexShader: sky.material.vertexShader,
    fragmentShader: `
     varying vec3 ray;
     uniform vec3 tint;
     void main(){
       vec3 d=normalize(ray);
       float h=smoothstep(.016,.861,d.y);
       float spot=pow(max(0.,dot(d,normalize(vec3(-.384,.529,-1.)))),26.);
       vec3 zenith=tint*vec3(.743,.819,.906);
       gl_FragColor=vec4(mix(tint,zenith,h)+(.326*spot*h+.058*h)*vec3(1.,.811,.642),1.);
       #include <colorspace_fragment>
     }
    `
  })
  // Contact occlusion belongs to the ground under the car. The same
  // attenuation must apply to this transparent pass or a black footprint
  // would remain even after the vehicle has vanished into the mist.
  m.root.traverse((o) => {
    const s = o.material
    if (!s?.uniforms?.alpha || o.geometry?.type !== 'PlaneGeometry' || o.userData.cached) return
    s.uniforms.density = { value: m.fog }
    s.fragmentShader =
      'uniform float density;\n' +
      s.fragmentShader.replace('alpha*(', 'alpha*exp(-pow(density/gl_FragCoord.w,2.))*(')
  })
  const lights = []
  // Leave the cached dry materials untouched. The dipped-beam strips
  // contribute to both the main exposure and the mirror camera.
  trailer.traverse((o) => {
    if (!o.isMesh || o.material?.color?.getHex() !== 0xa2c5d8) return
    const bulb = o.material.clone()
    o.material = bulb
    lights.push(bulb)
    bulb.color.set(0xffe9c7).multiplyScalar(rain ? 7.92 : 4.51)
  })
  const release = m.cleanup
  m.cleanup = () => {
    release?.()
    sky.material.dispose()
    for (const bulb of lights) bulb.dispose()
  }
  const expose = m.beforeLens
  let first = true
  m.beforeLens = (renderer, scene, eye) => {
    scene.fog.color.copy(tint)
    if (first && expose) renderer.shadowMap.needsUpdate = true
    first = false
    expose?.(renderer, scene, eye)
  }
}

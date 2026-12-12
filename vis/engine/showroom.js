import * as T from '../../assets/vendor/three.js'
import { reflection } from './reflection.js'
import { exhibit } from './stage.js'
import { vehicle } from './vehicle.js'
import { mesh } from './geometry.js'

const vertexShader = `
  varying vec3 world;
  void main(){
    world=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }
`
const material = (body, uniforms = {}) =>
  new T.ShaderMaterial({
    vertexShader,
    uniforms,
    side: T.DoubleSide,
    depthWrite: false,
    fragmentShader: `
  varying vec3 world;
  uniform mat4 projection;
  uniform sampler2D reflected;
  float hash(vec2 p){
    vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
  }
  float noise(vec2 p){
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
  }
  void main(){
    vec3 dir=normalize(world-cameraPosition);
    vec3 warm=vec3(.94,.661,.434);
    vec3 neutral=vec3(.654,.702,.775);
    float sun=dot(dir,normalize(vec3(-.69,.012,-.72)));
    float lobe=max(sun,0.);
    float streak=pow(lobe,19.);
    float sand=hash(gl_FragCoord.xy+411.)-.5;
    vec3 colour=neutral*.017;
    ${body}
    gl_FragColor=vec4(colour,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb+=sand*.019;
  }
  `
  })

const sky = `
  float height=abs(dir.y);
  colour+=neutral*.085*exp(-12.*height);
  colour+=warm*(.175+.49*streak)*exp(-18.*height);
  colour+=warm*pow(lobe,3.)*.087*exp(-3.*height);
  colour+=warm*pow(lobe,235.)*.25;
`

const surface = `
  vec2 p=world.xz;
  float dist=length(p);
  float wash=smoothstep(.6,25.,dist);
  float brushed=noise(p*vec2(12.,65.))-.5;
  float pits=noise(p*247.)-.5;
  float matt=(noise(p*4.)-.5)*.05+(noise(p*.7)-.5)*.07+pits*.11+brushed*.045;
  matt*=1.-wash;
  colour=vec3(.042,.043,.042)*(1.+matt);
  colour+=warm*(.003+.043*streak)*max(dir.x*-.5+.4,0.);
  float fall=exp(-dist*dist*.031);
  colour+=mix(neutral*.063,warm*.168,streak)*fall;
  colour*=1.-.7*exp(-dot(p*p,vec2(.38,.14)));
  vec4 q=projection*vec4(world,1.);
  vec2 uv=q.xy/q.w*.5+.5;
  vec2 warp=vec2(pits*.002,brushed*.004);
  float rough=smoothstep(.01,1.,abs(dir.y));
  vec4 r=texture2D(reflected,uv+warp,2.45+rough);
  colour=mix(colour,colour*.12+r.rgb/max(.03,r.a),clamp(r.a,0.,1.)*mix(.62,.215,rough));
  colour+=warm*.37*pow(lobe,7.)*exp(-dist*.033)*smoothstep(1.95,16.,dist);
  colour=mix(colour,neutral*.102+warm*(.175+.49*streak+.087*pow(lobe,3.)),smoothstep(16.,180.,dist));
`

// Planar reflection from the *current* camera. Downsample the mirror and
// sample its mip chain to give the floor a wider lobe than the clear coat.
export function cyclorama(m) {
  const skyDome = mesh(m.root, new T.SphereGeometry(224, 48, 16), material(sky))
  skyDome.renderOrder = -20
  const { uniforms, hidden } = reflection(m)
  const floor = mesh(m.root, new T.PlaneGeometry(400, 400), material(surface, uniforms))
  floor.rotation.x = -Math.PI / 2
  floor.renderOrder = -17
  hidden.push(floor, skyDome)
}

export const views = [
  [
    [8.676, 1.807, 6.913],
    [0, 0.811, 0.01]
  ],
  [
    [-6.88, 1.647, -7.861],
    [0, 0.74, -0.43]
  ],
  [
    [4.24, 1.086, -3.61],
    [0.782, 0.516, -1.513]
  ],
  [
    [3.49, 1.61, 5.629],
    [0.175, 0.851, 1.842]
  ],
  [
    [7.55, 4.417, -8.44],
    [0, 0.655, 0]
  ]
]
export function showroom() {
  const m = exhibit(...views[0])
  m.angle = 17.2
  m.vehicle = vehicle(m.root, undefined, undefined, 0, 'section')
  cyclorama(m)
  return m
}

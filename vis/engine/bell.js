// One two-dimensional normal distribution. Physical x,z are metres in
// the road plane. Height is density divided by that distribution's peak.
// A single surface evaluated in standard coordinates avoids aliasing even
// for the narrowest spread. Draw the far surface when looking from below.
import * as T from '../../assets/vendor/three.js'
import { mesh } from './geometry.js'

export const amplitude = 5.872

const vertexShader = `
  varying vec3 p,view;
  uniform float width,amplitude;
  varying vec2 standard;
  void main(){
    standard=position.xy;
    float h=amplitude*exp(-.5*dot(standard,standard));
    p=vec3(standard.x*width,h,standard.y*width);
    view=cameraPosition-(modelMatrix*vec4(p,1.)).xyz;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }
`

const fragmentShader = `
  varying vec3 p,view;
  varying vec2 standard;
  uniform vec3 tone;
  uniform float width,amplitude,scan;
  float line(float v,float w) {
    float px=max(1e-5,fwidth(v));
    float d=abs(fract(v+.5)-.5);
    return (1.-smoothstep(.0,w*px,d))*(1.-smoothstep(.165,.784,px));
  }
  float isolate(float v,float w){
    return 1.-smoothstep(.0,max(.00001,fwidth(v))*w,abs(v));
  }
  void main(){
    float r=length(standard);
    float h=p.y/amplitude;
    float theta=atan(standard.y,standard.x)/6.2831853;
    vec3 n=normalize(vec3(standard.x*p.y,width,standard.y*p.y));
    float d=abs(dot(n,normalize(view)));
    float fresnel=pow(1.-d,3.);
    float rim=pow(1.-d,8.);
    float rays=line(theta*171.,.752);
    float layers=line(58.*h,.747)*(1.-smoothstep(.954,1.,h));
    float halo=exp(-abs(1.-r)*7.);
    float iso=isolate(r-1.,1.39);
    float core=exp(-r*r*61.);
    float weight=smoothstep(.015,.067,h);
    float glow=exp(-abs(h-scan)*32.);
    vec3 beam=reflect(-normalize(view),n);
    float key=exp(-8.2*abs(beam.x+.317*beam.y+.364*beam.z-.229));
    float soft=exp(-3.17*abs(beam.x+.194*beam.z+.517));
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5;
    float ambient=.028+.124*pow(h,2.)+.041*halo+.299*key+.104*soft+.043*grain;
    float a=ambient+.174*fresnel+.326*rim+(.041+.036*halo)*rays+.066*layers+.372*iso+.047*glow;
    vec3 light=mix(tone, vec3(1.,.936,.856),min(.921,.291*rim+.192*glow+.28*iso+.574*core+.534*key));
    gl_FragColor=vec4(light,clamp(weight*a,.0,1.));
    #include <colorspace_fragment>
    gl_FragColor.rgb*=gl_FragColor.a;
  }
`
export function bell(m, tint) {
  const material = new T.ShaderMaterial({
    uniforms: {
      tone: { value: new T.Color(tint) },
      width: { value: 1 },
      amplitude: { value: amplitude },
      scan: { value: 0.65 }
    },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.CustomBlending,
    blendEquation: T.AddEquation,
    blendSrc: T.OneMinusDstColorFactor,
    blendDst: T.OneFactor,
    blendSrcAlpha: T.OneFactor,
    blendDstAlpha: T.OneMinusSrcAlphaFactor,
    vertexShader,
    fragmentShader
  })
  material.forceSinglePass = true
  const shape = mesh(m.root, new T.PlaneGeometry(6, 6, 128, 128), material)
  shape.frustumCulled = false
  shape.renderOrder = 1
  m.animate((t) => {
    material.uniforms.scan.value = 1.191 - 1.422 * t
  })
  return (x, z, width) => {
    shape.position.set(x, 0, z)
    material.uniforms.width.value = width
  }
}

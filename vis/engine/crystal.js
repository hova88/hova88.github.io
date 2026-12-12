// The teaching models are drawn in a small optical bench. Ray paths stay
// inside each bevelled block. No screen texture or second render is needed.
import * as T from '../../assets/vendor/three.js'
import { V, box, group, ink, paint, mesh, marker, ease, C } from './geometry.js'

// Trace the coloured edge, the far wall and the first internal reflection.
// A machined aluminium backing, a warm window and two long diffusion panels
// supply the radiance. All dimensions are in the local frame of each block.
const vertexShader = `
  varying vec3 p, norm, view;
  void main() {
    p=position;
    norm=normal;
    view=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz-p;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }
`
const fragmentShader = `
  varying vec3 p, norm, view;
  uniform vec3 radius,tint;
  uniform float gain, division, enamel;
  float ramp(float x,float a,float b,float f){
    return smoothstep(a-f,a,x)*(1.-smoothstep(b,b+f,x));
  }
  vec3 light(vec3 d,vec3 x){
    float u=d.x-.38*d.z+.042*x.y;
    float v=d.y-.26*d.x+.027*x.x-.102*x.z;
    vec3 a=vec3(.932,.963,1.);
    vec3 b=vec3(1.,.703,.488);
    vec3 c=a*(.016+.08*abs(u));
    c+=ramp(u,.16,.33,.041)*smoothstep(-.41,.62,d.y)*a*4.13;
    c+=ramp(u,-.852,-.256,.18)*smoothstep(-.12,.81,d.y)*a*1.34;
    c+=ramp(v,.072,.115,.022)*a*2.32;
    c+=ramp(v,-.39,-.119,.055)*smoothstep(-.64,.51,d.x)*a*.87;
    c+=ramp(v,.49,.846,.159)*smoothstep(.12,.94,d.z)*b*2.33;
    c+=ramp(u,-.68,-.613,.031)*smoothstep(.18,.91,-d.z)*b*2.71;
    return c;
  }
  // Intersection with a cuboid from its interior.
  vec3 bounce(inout vec3 pos, inout vec3 dir, out float path){
    vec3 d=(radius-pos*sign(dir))/max(abs(dir),vec3(.000001));
    path=max(.0,min(d.x,min(d.y,d.z)));
    pos+=dir*path;
    vec3 axis= d.y<=d.x&&d.y<=d.z?vec3(0.,1.,0.):d.x<=d.z?vec3(1.,0.,0.):vec3(0.,0.,1.);
    vec3 n=axis*sign(dir);
    dir=reflect(dir,n);
    return n;
  }
  float fresnel(float c) {
    return .042+.958*pow(clamp(1.-c,0.,1.),5.);
  }
  float band(float d, float w) {
    float e=max(.0001,fwidth(d));
    return (1.-smoothstep(w,w+e,abs(d)))*min(1.,w*2./e);
  }
  void main(){
    vec3 n=normalize(norm);
    vec3 i=-normalize(view);
    vec3 transmitted=refract(i,n,1./1.49);
    vec3 q=p;
    float a;
    vec3 far=bounce(q,transmitted,a);
    float c=abs(dot(far,transmitted));
    float k=1.-1.49*1.49*(1.-c*c);
    float reflectance=k<=0.?1.:fresnel(sqrt(max(k,.0)));
    vec3 reflected=light(reflect(i,n),p);
    vec3 back=light(reflect(transmitted,far),q);
    vec3 exitp=q;
    float b;
    vec3 second=bounce(q,transmitted,b);
    vec3 lo=radius-abs(exitp);
    float edge=min(max(lo.x,lo.y),min(max(lo.x,lo.z),max(lo.y,lo.z)));
    vec3 extinction=(1.182-tint)*1.518;
    vec3 body=tint*(.091+.185*(.5+.5*n.y));
    vec3 rim=vec3(1.,.94,.82)*(.5+.5*abs(n.x));
    float h=clamp((p.y/radius.y+1.)*.5,0.,1.);
    float pool=exp(-3.5*h)+.42*exp(-21.*(1.-h));
    vec3 bounceLight=light(transmitted,q)*.112+body;
    bounceLight+=max(-second.y,.0)*tint*.4;
    vec3 base=mix(back*.109+body,bounceLight*exp(-b*extinction),reflectance);
    base+=max(-far.y,.0)*(.489*tint+.02);
    base+=rim*(.073+.23*exp(-edge*13.));
    base*=exp(-a*extinction);
    base+=tint*(.023+.187*pool+.079*exp(-16.*edge));
    float edgeLight=exp(-16.*max(.0,edge));
    float polar=exp(-pow(abs(p.x/radius.x+.86)*3.75,2.))*.21;
    float sheen=abs(n.z)*(.074+.926*pow(1.-h,2.));
    vec3 colour=mix(gain*(base+polar*sheen*tint),reflected*.74,fresnel(-dot(i,n)));
    colour+=vec3(1.,.937,.875)*.082*edgeLight*gain;
    colour+=vec3(1.,.98,.961)*.069*(1.-max(abs(n.z),max(abs(n.x),abs(n.y))))*gain;
    // Very thin leaves have almost no absorption path. A pigment on the
    // face keeps their measured height legible even in full reflection.
    colour=mix(colour, (colour*.715+vec3(.091+.46*h))*tint,enamel);
    if(division>.0) {
      float y=p.y+radius.y;
      float u=(p.x/radius.x+1.)*.5;
      float d=abs(mod(y+division*.5,division)-division*.5);
      float tick=(1.-smoothstep(.156,.193,u))*smoothstep(.064,.099,u);
      colour+=smoothstep(.81,.988,n.z)*tick*band(d,.005)*vec3(.46,.43,.412);
    }
    colour+=.003*(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5);
    gl_FragColor=vec4(colour,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`
export function crystal(parent, at, [w, h, d], tint, gain = 1, division = 0, enamel = 0) {
  const mat = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      radius: { value: V([w / 2, h / 2, d / 2]) },
      tint: { value: new T.Color(tint) },
      gain: { value: gain },
      division: { value: division },
      enamel: { value: enamel }
    }
  })
  const r = Math.min(0.037, w * 0.071, d * 0.071, h * 0.19)
  return box(parent, at, [w, h, d], mat, r)
}

// A carbon inlay and small polished edge leave a position visible when
// that input is disconnected. Zero stays distinguishable from missing.
export function bed(g, at, w, d, h = 0.109, face = paint(0x191b1b, 0.558, 0.32)) {
  const plinth = group(g, at)
  const rim = paint(0x9b958d, 0.941, 0.157)
  const housing = paint(0x393834, 0.831, 0.26)
  box(plinth, [0, -0.526 * h, 0], [w, h, d], housing, 0.052)
  box(plinth, [0, -0.312 * h, 0], [w + 0.002, h * 0.52, d + 0.002], rim, 0.046)
  box(plinth, [0, -0.126 * h, 0], [w - 0.048, h * 0.252, d - 0.048], face, 0.016)
  return plinth
}

export function fibre(m, path, color, radius = 0.01, phase = 0, group = m.root) {
  const curve = new T.CatmullRomCurve3(path.map(V))
  const line = mesh(group, new T.TubeGeometry(curve, 54, radius, 7), ink(color, 0.84))
  const glow = marker(group, path[0], radius * 3.45, C.white)
  const halo = marker(group, path[0], radius * 5.23, color)
  halo.material.transparent = true
  halo.material.opacity = 0.197
  halo.material.depthWrite = false
  m.animate((t) => {
    const u = (3 * t + phase) % 1
    curve.getPointAt(u, glow.position)
    halo.position.copy(glow.position)
    glow.scale.setScalar(ease(u * 7) * ease((1 - u) * 7))
    halo.scale.copy(glow.scale)
  })
  return line
}

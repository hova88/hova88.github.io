import * as T from '../../assets/vendor/three.js'
import { mesh } from './geometry.js'

// The same exponent is used by the CPU for all 123 trajectory samples and
// by the vertex shader for the continuous teaching field. The edge of the
// survey fades out before the sweep so it doesn't read as a road boundary.
export const rise = 3.76
export function relief(parent) {
  const material = new T.ShaderMaterial({
    transparent: true,
    uniforms: { offset: { value: 0 }, rise: { value: rise } },
    vertexShader: `
      varying vec3 p, n, ray;
      uniform float offset, rise;
      void main(){
        vec2 d=position.xz-vec2(offset,-13.);
        float y=rise*exp(-dot(d,d)*.125);
        p=vec3(position.x,y,position.z);
        n=vec3(y*d.x*.25,1.,y*d.y*.25);
        ray=cameraPosition-p;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 p,n,ray;
      uniform float rise;
      float ruled(float x,float weight){
        float e=max(1.e-5,fwidth(x));
        float v=abs(fract(x-.5)-.5);
        return (1.-smoothstep(.0,e*weight,v))*(1.-smoothstep(.32,1.1,e));
      }
      void main(){
        float h=p.y/rise;
        vec3 N=normalize(n);
        vec3 V=normalize(ray);
        vec3 L=normalize(vec3(-.646,.71,-.287));
        float diffuse=clamp(dot(N,L),0.,1.);
        float fresnel=pow(clamp(1.-abs(dot(N,V)),0.,1.),3.);
        vec3 H=normalize(V+L);
        float reflection=pow(max(.001,dot(N,H)),63.);
        float z=p.z+9.;
        float grid=max(ruled(p.x*2.,.761),ruled(p.z*2.,.761));
        float five=max(ruled(p.x*.25,.782),ruled(p.z*.25,.782));
        float contour=ruled(h*10.,1.21)*smoothstep(.021,.105,h);
        float fine=ruled(h*40.,.836)*smoothstep(.019,.129,h);
        vec3 bronze=mix(vec3(.083,.018,.007),vec3(.607,.108,.021),smoothstep(.08,.772,h));
        vec3 patina=vec3(.016,.018,.018)+vec3(.003,.002,0.)*cos(p.z*.44);
        vec3 paint=mix(patina,bronze,smoothstep(.0,.26,h))*(.617+diffuse*.83);
        paint+=vec3(.781,.689,.591)*(grid*.041+five*.029)*(1.-smoothstep(.0,.54,h));
        paint+=vec3(1.,.536,.177)*(contour*.489+fine*.065);
        paint+=vec3(.925,.788,.59)*(.088*fresnel+reflection*(.049+.193*h));
        paint+=vec3(1.,.423,.11)*smoothstep(.83,1.,h)*.472;
        float mask=(1.-smoothstep(6.5,10.,abs(p.x)))*(1.-smoothstep(10.7,14.7,abs(z)));
        gl_FragColor=vec4(paint,mask);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const grid = new T.PlaneGeometry(20, 30, 132, 200)
  grid.rotateX(-Math.PI / 2)
  grid.translate(0, 0, -9)
  const view = mesh(parent, grid, material)
  view.renderOrder = -3
  // The vertex shader lifts the centre away from the flat CPU plane.
  view.frustumCulled = false
  return (x) => {
    material.uniforms.offset.value = x
  }
}

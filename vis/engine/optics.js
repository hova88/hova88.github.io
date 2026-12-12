// Linear-light lens pass for the exterior shots. The camera inset remains
// directly rendered; the overlay, type and instruments never enter the pass.
import * as T from '../../assets/vendor/three.js'

const quad = `
  varying vec2 p;
  void main(){
    p=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }
`
const diffusion = `
  varying vec2 p;
  uniform sampler2D source;
  uniform vec2 axis;
  uniform bool extract;
  vec3 light(vec2 uv){
    vec3 c=texture2D(source,uv).rgb;
    if(!extract) return c;
    float energy=max(max(c.r,c.g),c.b);
    return min(c,vec3(8.))*smoothstep(.19,1.13,energy);
  }
  void main(){
    vec3 result=.227027*light(p);
    vec2 a=axis*1.3846154;
    result+=.316216*(light(p+a)+light(p-a));
    vec2 b=axis*3.2307692;
    result+=.070270*(light(p+b)+light(p-b));
    gl_FragColor=vec4(result,1.);
  }
`
const optics = `
  varying vec2 p;
  uniform sampler2D picture;
  uniform sampler2D depth;
  uniform sampler2D veil;
  uniform vec2 pitch;
  uniform vec2 range;
  uniform float aperture;
  uniform float focusDistance;
  uniform bool pane;
  float distanceAt(vec2 v){
    float z=texture2D(depth,v).x;
    return range.x*range.y/(range.x+(1.-z)*(range.y-range.x));
  }
  // A small entrance pupil. A point in the foreground subtends a
  // radius f_px * pupilRadius * |1/d - 1/d_focus| in the image.
  vec3 foreground(vec3 centre,float d) {
    float radius=clamp(.00384*aperture*(1./d-1./focusDistance),0.,8.1);
    if(radius<.7) return centre;
    vec3 sum=centre;
    float total=1.;
    float a=6.2831853*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    vec2 stepUv=vec2(cos(a),sin(a));
    for(int i=0;i<18;i++){
      vec2 sampleAt=p+stepUv*pitch*sqrt((float(i)+.5)/18.)*radius;
      float w=1.-.84*smoothstep(.18,.78,distanceAt(sampleAt)-d);
      sum+=w*texture2D(picture,sampleAt).rgb;
      total+=w;
      stepUv=mat2(-.737369,.67549,-.67549,-.737369)*stepUv;
    }
    return mix(centre,sum/total,smoothstep(.7,1.442,radius));
  }
  // Estimate ambient occlusion in opposing directions, cancelling the
  // first-order depth slope of the road. Limit the radius in metres.
  float ambient(vec2 stepUv,float d){
    vec2 gap=vec2(d)-vec2(distanceAt(p+stepUv),distanceAt(p-stepUv));
    float weight=1.-smoothstep(.35,1.45,max(gap.x,gap.y));
    return weight*smoothstep(.014,.279,gap.x+gap.y);
  }
  float grain(vec2 uv) {
    return fract(52.982*fract(dot(uv,vec2(.06711056,.00583715))))-.5;
  }
  void main(){
    float d=distanceAt(p);
    vec3 c=texture2D(picture,p).rgb;
    if(focusDistance>0. && d<5.) c=foreground(c,d);
    vec2 delta=pitch*clamp(.247*aperture/d,1.15,24.);
    vec2 axis=vec2(.614,.788);
    float obscurity=ambient(delta*axis,d)+ambient(delta*vec2(-axis.y,axis.x),d);
    obscurity+=ambient(delta*vec2(1.516,.139),d)+ambient(delta*vec2(-.139,1.516),d);
    // On terrain near the horizon one depth pixel can span metres.
    // Keep contact shadows local, away from far silhouettes and sky.
    c*=1.-.118*obscurity*(1.-smoothstep(28.,56.,d));
    // Low-spatial-frequency scattering at bright transitions only.
    vec3 h=texture2D(veil,p).rgb;
    c+=h*vec3(.093,.082,.068);
    float radial=dot((p-.5)*vec2(1.28,1.),(p-.5)*vec2(1.28,1.));
    if(!pane)c*=1.-.417*smoothstep(.053,.69,radial);
    float Y=dot(c,vec3(.2126,.7152,.0722));
    vec3 tint=mix(vec3(.862,.953,1.039),vec3(1.079,1.005,.927),smoothstep(.019,.315,Y));
    c=mix(vec3(Y),c,.903)*tint;
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb=gl_FragColor.rgb*.984+vec3(.012,.013,.013);
    gl_FragColor.rgb+=grain(gl_FragCoord.xy)*.016;
  }
`

export class Lens {
  constructor(renderer) {
    this.renderer = renderer
    this.size = new T.Vector2()
    this.main = new T.WebGLRenderTarget(1, 1, {
      depthTexture: new T.DepthTexture(1, 1),
      samples: Math.min(4, renderer.capabilities.maxSamples),
      type: T.HalfFloatType
    })
    this.a = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false })
    this.b = this.a.clone()
    const pass = (fragmentShader, uniforms) =>
      new T.ShaderMaterial({
        vertexShader: quad,
        fragmentShader,
        uniforms,
        depthWrite: false,
        depthTest: false
      })
    this.blur = pass(diffusion, {
      source: { value: null },
      axis: { value: new T.Vector2() },
      extract: { value: true }
    })
    this.finish = pass(optics, {
      picture: { value: this.main.texture },
      depth: { value: this.main.depthTexture },
      veil: { value: this.b.texture },
      pitch: { value: new T.Vector2() },
      range: { value: new T.Vector2() },
      aperture: { value: 0 },
      focusDistance: { value: 0 },
      pane: { value: false }
    })
    this.ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.panel = new T.Mesh(new T.PlaneGeometry(2, 2), this.blur)
    this.panel.frustumCulled = false
  }
  render(scene, camera) {
    const r = this.renderer
    const { x: w, y: h } = r.getDrawingBufferSize(this.size)
    this.main.setSize(w, h)
    this.a.setSize(Math.ceil(w / 4), Math.ceil(h / 4))
    this.b.setSize(this.a.width, this.a.height)
    const pass = (material, output) => {
      this.panel.material = material
      r.setRenderTarget(output)
      r.render(this.panel, this.ortho)
    }
    r.setRenderTarget(this.main)
    r.render(scene, camera)
    const controls = this.blur.uniforms
    controls.source.value = this.main.texture
    controls.extract.value = true
    controls.axis.value.set(0.0061, 0)
    pass(this.blur, this.a)
    controls.source.value = this.a.texture
    controls.extract.value = false
    controls.axis.value.set(0, 0.0084)
    pass(this.blur, this.b)
    const cfg = this.finish.uniforms
    cfg.range.value.set(camera.near, camera.far)
    cfg.focusDistance.value = camera.userData.focusDistance || 0
    cfg.pane.value = !!camera.userData.pane
    cfg.pitch.value.set(1 / w, 1 / h)
    cfg.aperture.value = h * camera.projectionMatrix.elements[5] * 0.5
    pass(this.finish, null)
  }
  dispose() {
    for (const obj of [this.main, this.a, this.b, this.finish, this.blur, this.panel.geometry]) obj.dispose()
  }
}

import * as T from '../../assets/vendor/three.js'
import { add, paint, random } from './geometry.js'

// Tileable, filtered grain for the stone, road wear and swept metal.
// Reuse one small noise texture. Surface detail is in world units, so the
// perspective camera and the virtual overhead camera see the same features.
let atlas
export function grain() {
  if (!atlas) {
    const s = 256,
      rand = random(5390)
    const v = new Uint8Array(s * s * 4)
    for (let i = 0; i < v.length; i++) v[i] = Math.floor(rand() * 256)
    atlas = new T.DataTexture(v, s, s)
    atlas.wrapS = atlas.wrapT = T.RepeatWrapping
    atlas.magFilter = T.LinearFilter
    atlas.minFilter = T.LinearMipmapLinearFilter
    atlas.generateMipmaps = true
    atlas.needsUpdate = true
  }
  return atlas
}
const pieces = {
  road: `
    vec2 uvw=vSite.xz;
    float a=texture2D(uStone,uvw*.0021).r;
    float b=texture2D(uStone,uvw*.0137).g;
    float c=texture2D(uStone,uvw*.099).b;
    float s=texture2D(uStone,uvw*.301).a;
    float wear=.27*a+.27*b+.26*c+.2*s;
    float rut=min(abs(abs(vSite.x)-.82),abs(abs(vSite.x+3.7)-.82));
    float tracks=1.-smoothstep(.08,.67,rut);
    diffuseColor.rgb*=max(.23,.177+1.31*wear+.35*(s-.5)-.128*tracks);
    roughnessFactor=clamp(.548+.204*wear+.133*(b-.51)+.092*(a-.52)-.027*tracks,.51,.86);
  `,
  walk: `
    vec2 uvw=vSite.xz;
    vec2 slab=uvw/vec2(1.947,2.845);
    vec2 seam=abs(fract(slab+.5)-.5);
    vec2 edge=fwidth(slab)+.001;
    vec2 smoothSeam=1.-smoothstep(edge*.06,edge*.78+.0019,seam);
    float joint=max(smoothSeam.x,smoothSeam.y);
    float shade=texture2D(uStone,(floor(slab)+.5)/256.).r;
    float g=texture2D(uStone,uvw*.0143).g;
    float f=texture2D(uStone,uvw*.143).r;
    float p=texture2D(uStone,uvw*.286).b;
    float tint=.761+.126*shade+.142*g+.144*f+.078*p;
    diffuseColor.rgb*=tint*(1.-.363*joint);
    roughnessFactor=.63+.18*(g-.5)+.08*f;
  `,
  stripe: `
    vec2 uvw=vSite.xz;
    float fade=texture2D(uStone,uvw*.00827).b;
    float wear=texture2D(uStone,uvw*.116).g;
    float grain=texture2D(uStone,uvw*.284).r;
    diffuseColor.rgb*=.38+.468*fade+.17*wear+.23*grain;
    diffuseColor.rgb*=smoothstep(.132,.319,.56*wear+.44*grain);
    roughnessFactor=.62+.22*fade;
  `,
  block: `
    vec2 uvw=vec2(vSite.x+vSite.z,vSite.y);
    float ng=texture2D(uStone,uvw*.0243).r;
    float n=texture2D(uStone,uvw*vec2(.01,.002)).g;
    float pore=texture2D(uStone,uvw*.32).b;
    vec2 tile=uvw/vec2(1.75,3.4);
    vec2 joint=abs(fract(tile+.5)-.5);
    vec2 edge=fwidth(tile)+.001;
    vec2 seam=1.-smoothstep(vec2(0.),edge+.00126,joint);
    float shade=texture2D(uStone,(floor(tile)+.5)/256.).r;
    float tint=.609+.145*shade+.206*n+.15*ng+.261*pore;
    diffuseColor.rgb*=tint*(1.-.26*max(seam.x,seam.y));
    diffuseColor.rgb*=.544+.456*smoothstep(.0,2.71,vSite.y);
  `
}
export function mineral(kind, color, profile = 'street') {
  const mat = paint(color, kind === 'road' ? 0.053 : 0.01, 0.628)
  mat.name = kind
  mat.customProgramCacheKey = () => kind + '/' + profile
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uStone = { value: grain() }
    shader.vertexShader =
      'varying vec3 vSite;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      vec4 place=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        place=instanceMatrix*place;
      #endif
      vSite=mat3(modelMatrix)*place.xyz;
      ${profile === 'bridge' && kind === 'road' ? 'vSite.y=uv.y;' : ''}
    `
      )
    shader.fragmentShader =
      'varying vec3 vSite;\nuniform sampler2D uStone;\n' +
      shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `
      #include <roughnessmap_fragment>
      ${profile === 'bridge' && kind === 'road' ? pieces.road.replace('min(abs(abs(vSite.x)-.82),abs(abs(vSite.x+3.7)-.82))', 'abs(abs(vSite.y)-.82)') : pieces[kind]}
      ${
        profile === 'street' && kind !== 'block'
          ? `
        // A broad band of sunlight between the two distant facades.
        float u=vSite.z-.74*vSite.x-.376*vSite.y;
        float cut=smoothstep(-15.74,-14.66,u)*(1.-smoothstep(-6.351,-5.24,u));
        float narrow=smoothstep(-4.67,-4.28,u)*(1.-smoothstep(-4.03,-3.69,u));
        diffuseColor.rgb*=mix(.54,1.,smoothstep(-57.,-23.,vSite.z));
      `
          : ''
      }
    `
      )
    if (profile === 'street' && kind !== 'block') {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <aomap_fragment>',
        `
        #include <aomap_fragment>
        float spill=clamp(cut+.712*narrow,0.,1.);
        vec3 occlusion=mix(vec3(.016,.057,.149),vec3(1.,.87,.774),spill);
        reflectedLight.directDiffuse*=occlusion;
        reflectedLight.directSpecular*=occlusion*.482;
        reflectedLight.indirectSpecular*=vec3(.273,.304,.34);
        reflectedLight.indirectDiffuse*=vec3(.89,.94,.99);
      `
      )
    }
  }
  return mat
}

// Mountains on the horizon and the change of colour with solar elevation.
// Rendered at infinity so that they cannot clip the street geometry.
export function atmosphere(group, weather = 0) {
  const sky = new T.Mesh(
    new T.SphereGeometry(1, 40, 24),
    new T.ShaderMaterial({
      depthWrite: false,
      side: T.BackSide,
      toneMapped: false,
      uniforms: { uStone: { value: grain() }, weather: { value: weather } },
      vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w;
      }
    `,
      fragmentShader: `
      varying vec3 ray;
      uniform sampler2D uStone;
      uniform float weather;
      void main(){
        vec3 v=normalize(ray);
        float e=max(v.y,.0);
        float toward=max(dot(v,normalize(vec3(-.332,.106,-1.))),0.);
        vec3 sky=mix(vec3(.916,.739,.564),vec3(.301,.374,.44),pow(min(1.,e*1.196),.57));
        sky+=vec3(.24,.123,.043)*pow(toward,23.)+vec3(.37,.28,.18)*pow(toward,114.);
        float peak=.023+.014*sin(v.x*22.)+.007*texture2D(uStone,v.xz*.448).b;
        float haze=1.-smoothstep(peak-.0017,peak+.003,v.y);
        sky=mix(sky,vec3(.717,.619,.546),.771*haze);
        sky=mix(sky,vec3(.344,.38,.4),.75*weather);
        gl_FragColor=vec4(pow(sky,vec3(2.1)),1.);
        #include <colorspace_fragment>
      }
    `
    })
  )
  sky.frustumCulled = false
  sky.renderOrder = -500
  add(group, sky)
}

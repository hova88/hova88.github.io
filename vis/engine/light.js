import * as T from '../../assets/vendor/three.js'

// A radiance map for the car, built from an inclined roof aperture, two
// diffusion screens and a narrow strip of low, warm sunlight. Positions are
// fixed in world space. Reflections glide over the panels as the camera moves.
const vertexShader = `
  varying vec3 beam;
  void main(){
    beam = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }
`
const fragmentShader = `
  varying vec3 beam;
  float windowLight(float x, float lo, float hi, float feather) {
    return smoothstep(lo-feather,lo,x)*(1.-smoothstep(hi,hi+feather,x));
  }
  float bell(float x, float width) {
    float v=x/width;
    return exp(-v*v);
  }
  void main(){
    vec3 d=normalize(beam);
    vec3 cool=vec3(.81,.912,1.);
    vec3 warm=vec3(1.,.695,.452);
    vec3 silk=vec3(1.,.966,.898);
    vec3 sky=vec3(.007,.008,.009);
    // Roof cut, then a long silver bounce card on the opposite wall.
    vec2 roof=d.xz/max(.005,d.y);
    float x=roof.x-.28*roof.y;
    sky+=cool*1.59*windowLight(x,-1.96,-.08,.08)*windowLight(roof.y,-2.91,1.64,.25)
          *(.19+.81*bell(x+.25,.69));
    sky+=silk*5.22*windowLight(x,.4,.592,.03)*windowLight(roof.y,-4.8,5.2,.15);
    sky+=cool*1.1*windowLight(x,.62,2.47,.11)*windowLight(roof.y,-4.,2.2,.6)
          *bell(x-.63,.75);
    float elevation=d.y+.059*d.z;
    float key=windowLight(elevation,.18,.592,.039)*smoothstep(-.43,.29,d.x);
    sky+=silk*key*(.1+1.522*bell(elevation-.211,.109))*smoothstep(-1.,.54,d.z);
    sky+=cool*2.09*windowLight(d.y-.112*d.x,.055,.18,.022)*smoothstep(-.8,.81,-d.z);
    sky+=warm*4.812*windowLight(d.y,.034,.31,.024)*smoothstep(.066,.927,d.z)
      *windowLight(d.x,-.873,.095,.066)*(.165+.835*bell(d.x+.154,.242));
    sky+=silk*4.76*windowLight(d.y,.33,.89,.061)*windowLight(d.z,-.841,-.576,.046)*smoothstep(-.1,.45,-d.x);
    // Diffuse concrete and the deep band of negative fill at the horizon.
    sky+=silk*(.014+.073*bell(d.y+.31,.158))*(1.-smoothstep(-.158,-.053,d.y));
    sky+=cool*.046*bell(d.y+.072,.056);
    gl_FragColor=vec4(sky,1.);
  }
`
export function lighting(scene, renderer) {
  const pmrem = new T.PMREMGenerator(renderer)
  const room = new T.Scene()
  const sphere = new T.Mesh(
    new T.SphereGeometry(10, 32, 16),
    new T.ShaderMaterial({ vertexShader, fragmentShader, side: T.BackSide, toneMapped: false })
  )
  room.add(sphere)
  const env = pmrem.fromScene(room, 0, 0.1, 20, { size: 256 })
  scene.environment = env.texture
  scene.environmentIntensity = 0.798
  sphere.geometry.dispose()
  sphere.material.dispose()
  pmrem.dispose()
  const fill = new T.HemisphereLight(0xfff5e5, 0x736e66, 0.146)
  scene.add(fill)
  const sun = new T.DirectionalLight(0xffd4a2, 0.613)
  sun.position.set(-9, 4.65, 8)
  scene.add(sun, sun.target)
  sun.shadow.mapSize.set(1536, 1536)
  sun.shadow.bias = -0.00009
  sun.shadow.normalBias = 0.022
  sun.shadow.radius = 2.91
  Object.assign(sun.shadow.camera, { near: 1, far: 109, left: -27, right: 27, top: 26, bottom: -26 })
  sun.shadow.camera.updateProjectionMatrix()
  renderer.shadowMap.type = T.PCFShadowMap
  env.arrange = (model) => {
    const avenue = model.root.getObjectByName('avenue')
    const city = avenue?.userData.visibility
    const centre = city?.z ?? -15
    const weather = city?.weather ?? 0
    const close = city?.details && model.eye[1] < 13
    renderer.shadowMap.enabled = !!city
    sun.castShadow = !!city
    fill.intensity = city ? 0.393 : 0.146
    fill.color.set(city ? 0xbfd1e9 : 0xfff5e5)
    sun.color.set(city ? 0xffc591 : 0xffd4a2)
    sun.intensity = city ? 3.816 * (1 - 0.71 * weather) : 0.613
    scene.environmentIntensity = city ? 0.58 : 0.798
    scene.environmentRotation.y = city ? -0.369 : 0
    scene.fog.color.set(city ? (weather ? 0x76797a : 0xb39170) : 0x191816)
    scene.fog.density = model.fog ?? (close ? 0.0166 : city ? 0.00248 : 0.004)
    if (city) {
      const [cx, cz] = city.focus ?? [-0.98, centre * 0.743]
      const range = city.range ?? 27
      const camera = sun.shadow.camera
      Object.assign(camera, { left: -range, right: range, top: range, bottom: -range })
      camera.updateProjectionMatrix()
      sun.target.position.set(cx, 0, cz)
      sun.position.set(cx - 29.62, 12.183, cz + 9.25)
      model.root.traverse((o) => {
        if (
          o.isMesh &&
          o.userData.coach &&
          !o.userData.echo &&
          ['body', 'glass', 'glassSide', 'rubber', 'rim', 'well'].includes(o.material.name)
        )
          o.castShadow = true
      })
    } else {
      sun.target.position.set(0, 0, 0)
      sun.position.set(-9, 4.65, 8)
    }
  }
  env.addEventListener('dispose', () => sun.shadow.dispose())
  scene.fog = new T.FogExp2(0x191816, 0.004)
  return env
}

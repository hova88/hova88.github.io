import * as T from '../../assets/vendor/three.js'
import { V, ease, release } from './geometry.js'

export function exhibit(eye, focus = [0, 0, 0]) {
  const root = new T.Group()
  return {
    root,
    eye,
    focus,
    labels: [],
    frames: [],
    metrics: [],
    legend: [],
    label(at, caption, color, offset = [0, 0]) {
      this.labels.push({ at, caption, color, offset })
    },
    animate(fn) {
      this.frames.push(fn)
    },
    draw(p) {
      for (const fn of this.frames) fn(p)
    }
  }
}

function lighting(scene, renderer) {
  // A prefiltered studio environment gives the paint and glass stable highlights
  // as the reader orbits the car. The scene background stays transparent.
  const pmrem = new T.PMREMGenerator(renderer)
  const room = new T.RoomEnvironment()
  const env = pmrem.fromScene(room, 0.025, 0.1, 100, { size: 128 })
  scene.environment = env.texture
  scene.environmentIntensity = 0.68
  room.dispose()
  pmrem.dispose()
  const hemi = new T.HemisphereLight(0xd5e9ff, 0x263447, 1.13)
  scene.add(hemi)
  const light = (c, power, pos) => {
    const lamp = new T.DirectionalLight(c, power)
    lamp.position.set(...pos)
    scene.add(lamp)
  }
  light(0xfff6ef, 2.12, [4, 7, -4])
  light(0x7abaff, 2.5, [-3, 3, 4])
  light(0x81dcff, 0.44, [-5, 1, -2])
  scene.fog = new T.FogExp2(0x0a111b, 0.008)
  return env
}

export class Stage {
  constructor(host, { interactive = true, onDrag = () => {}, onLoss = () => {}, scale = 1 } = {}) {
    this.host = host
    this.scale = scale
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'high-performance' })
    if (!gl) throw Error('WebGL 2')
    this.canvas = canvas
    canvas.setAttribute('aria-hidden', 'true')
    this.renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.toneMapping = T.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.13
    this.scene = new T.Scene()
    this.camera = new T.PerspectiveCamera(34, 1, 0.035, 450)
    this.env = lighting(this.scene, this.renderer)
    host.append(canvas)
    this.labels = document.createElement('div')
    this.labels.className = 'markers'
    this.labels.setAttribute('aria-hidden', 'true')
    host.append(this.labels)
    this.controls = new T.OrbitControls(this.camera, canvas)
    this.controls.enableDamping = false
    this.controls.enablePan = false
    this.controls.maxPolarAngle = Math.PI * 0.49
    this.controls.enabled = interactive
    this.controls.addEventListener('start', () => {
      this.manual = true
      this.overhead = false
      this.transition = null
      onDrag()
    })
    this.controls.addEventListener('change', () => {
      if (!this.setting) this.request()
    })
    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(host)
    this.raf = 0
    this.current = 0
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      onLoss()
    })
    this.fit()
  }
  fit() {
    const w = this.host.clientWidth,
      h = this.host.clientHeight
    if (!w || !h) return
    const ratio = w / h
    this.camera.aspect = ratio
    this.camera.fov = T.MathUtils.radToDeg(
      2 * Math.atan(Math.tan((17 * Math.PI) / 180) * Math.max(1, Math.min(1.95, 1.42 / ratio)))
    )
    this.camera.updateProjectionMatrix()
    const dpr = Math.min(window.devicePixelRatio || 1, 1.85, Math.sqrt(2400000 / (w * h))) * this.scale
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(w, h, false)
    this.request()
  }
  pose(eye, focus, smooth = false) {
    if (!this.model) return
    const fromEye = this.camera.position.clone(),
      fromFocus = this.controls.target.clone()
    this.toEye = V(eye)
    this.toFocus = V(focus)
    this.manual = false
    this.transition = smooth && !this.reduced ? { fromEye, fromFocus, start: performance.now() } : null
    const distance = this.toEye.distanceTo(this.toFocus)
    this.controls.minDistance = Math.max(0.5, distance * 0.2)
    this.controls.maxDistance = Math.max(40, distance * 3)
    this.request()
  }
  reset(smooth = true) {
    this.overhead = false
    this.pose(this.model.eye, this.model.focus, smooth)
  }
  top() {
    this.overhead = true
    const { eye, focus } = this.model
    this.pose(
      V(focus)
        .clone()
        .add(new T.Vector3(0, V(eye).distanceTo(V(focus)) * 1.15, 0.012)),
      focus,
      true
    )
  }
  display(model, { preserve = false, transition = false } = {}) {
    if (this.model) {
      this.scene.remove(this.model.root)
      release(this.model.root)
      this.model.cleanup?.()
    }
    this.model = model
    this.scene.add(model.root)
    if (model.secondary) {
      this.secondary = new T.PerspectiveCamera(57, 16 / 9, 0.04, 200)
      this.secondary.position.copy(V(model.secondary.eye))
      this.secondary.lookAt(V(model.secondary.focus))
    } else this.secondary = null
    this.scene.fog.density = model.fog ?? 0.008
    this.labels.replaceChildren()
    this.tags = model.labels.map((label) => {
      const el = document.createElement('span')
      el.textContent = label.caption
      el.className = 'pin'
      el.style.setProperty('--pin', '#' + new T.Color(label.color ?? 0xffffff).getHexString())
      this.labels.append(el)
      return el
    })
    if (!preserve || (!this.manual && !this.overhead)) this.reset(transition)
    this.request()
  }
  request() {
    if (!this.raf)
      this.raf = requestAnimationFrame((now) => {
        this.raf = 0
        this.paint(this.current, now)
      })
  }
  paint(t, now = performance.now()) {
    this.current = t
    if (!this.model || !this.host.clientWidth) return
    this.model.prepaint?.(this.renderer, this.scene)
    this.model.draw(t)
    if (!this.manual) {
      this.setting = true
      const { camera, controls } = this
      let eye = this.toEye,
        focus = this.toFocus
      if (this.model.view && !this.transition && !this.overhead) [eye, focus] = this.model.view(t).map(V)
      if (this.transition) {
        const { start, fromEye, fromFocus } = this.transition
        const k = ease((now - start) / 825)
        camera.position.lerpVectors(fromEye, eye, k)
        controls.target.lerpVectors(fromFocus, focus, k)
        if (k === 1) this.transition = null
        else this.request()
      } else {
        camera.position.copy(eye)
        controls.target.copy(focus)
      }
      if (!this.reduced && this.drift && !this.transition && !this.overhead) {
        camera.position
          .sub(controls.target)
          .applyAxisAngle(new T.Vector3(0, 1, 0), this.drift)
          .add(controls.target)
      }
      controls.update()
      this.setting = false
    }
    this.renderer.render(this.scene, this.camera)
    const w = this.host.clientWidth,
      h = this.host.clientHeight
    if (this.secondary) {
      const r = this.renderer
      const viewport = this.host.parentElement.querySelector('.scope.secondary')
      const inset = viewport?.clientWidth ? viewport.getBoundingClientRect() : null
      const rect = this.host.getBoundingClientRect()
      const x = inset ? inset.left - rect.left : 16
      const sw = inset ? inset.width : 0.27 * w,
        sh = (sw * 9) / 16
      const y = inset ? h - (inset.top - rect.top) - sh : 16
      r.setScissorTest(true)
      r.setScissor(x, y, sw, sh)
      r.setViewport(x, y, sw, sh)
      r.setClearColor(0x344b60, 1)
      r.render(this.scene, this.secondary)
      r.setScissorTest(false)
      r.setClearColor(0x000000, 0)
      r.setViewport(0, 0, w, h)
    }
    const occupied = []
    this.tags.forEach((el, i) => {
      const label = this.model.labels[i]
      const at = typeof label.at === 'function' ? label.at() : label.at
      if (!at || label.hidden) {
        el.style.visibility = 'hidden'
        return
      }
      if (el.textContent !== label.caption) el.textContent = label.caption
      const p = (at.isObject3D ? at.getWorldPosition(new T.Vector3()) : V(at).clone()).project(this.camera)
      const x = Math.round((0.5 + 0.5 * p.x) * w + label.offset[0]),
        y = Math.round((0.5 - 0.5 * p.y) * h + label.offset[1])
      const bw = el.offsetWidth || 94,
        bh = el.offsetHeight || 24
      const hide =
        p.z > 1 ||
        p.z < -1 ||
        y < bh + 12 ||
        y > h - 18 ||
        x > w - bw - 12 ||
        x < 9 ||
        occupied.some(([l, b, r]) => x < r + 6 && l < x + bw + 6 && Math.abs(y - b) < bh + 6)
      el.style.visibility = hide ? 'hidden' : 'visible'
      if (!hide) {
        el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'
        occupied.push([x, y, x + bw])
      }
    })
  }
  dispose() {
    cancelAnimationFrame(this.raf)
    this.resize.disconnect()
    this.controls.dispose()
    if (this.model) {
      release(this.model.root)
      this.model.cleanup?.()
    }
    this.env.dispose()
    this.renderer.dispose()
    this.labels.remove()
    this.canvas.remove()
    this.model = null
  }
}

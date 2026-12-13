import { detailSwitch } from './detail.js'
import { Resolution } from './resolution.js'
import { Lens } from './optics.js'
import { lighting } from './light.js'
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

// Shots are cued to the narration. A free camera or an overhead view
// always wins. The resting composition is separate from these keyframes.
export function direct(m, ...shots) {
  m.view = (progress, phase) => {
    const i = shots.findIndex(([p]) => p > progress)
    const left = shots[i < 0 ? shots.length - 1 : Math.max(0, i - 1)]
    const right = i > 0 ? shots[i] : left
    const t = left === right ? 0 : ease((progress - left[0]) / (right[0] - left[0]))
    const value = (key, idx) => {
      const v = key[idx] ?? (idx === 1 ? m.eye : m.focus)
      return V(typeof v === 'function' ? v(phase) : v)
    }
    return [1, 2].map((idx) => value(left, idx).clone().lerp(value(right, idx), t))
  }
  return m
}

export class Stage {
  constructor(host, { interactive = true, onDrag = () => {}, onLoss = () => {}, scale = 1 } = {}) {
    this.host = host
    this.scale = scale
    this.resolution = new Resolution()
    this.running = false
    this.gesture = false
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance'
    })
    if (!gl) throw Error('WebGL 2')
    this.canvas = canvas
    canvas.setAttribute('aria-hidden', 'true')
    this.renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.toneMapping = T.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.16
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
      this.gesture = true
      clearTimeout(this.settle)
      this.manual = true
      this.overhead = false
      this.transition = null
      onDrag()
    })
    this.controls.addEventListener('end', () => this.endGesture())
    this.controls.addEventListener('change', () => {
      if (!this.setting) this.request()
    })
    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(host)
    this.raf = 0
    this.current = 0
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    this.handleLoss = (e) => {
      e.preventDefault()
      onLoss()
    }
    canvas.addEventListener('webglcontextlost', this.handleLoss)
    this.fit()
  }
  fit() {
    const w = this.host.clientWidth,
      h = this.host.clientHeight
    if (!w || !h) return
    const ratio = w / h
    // Shift the optical centre so the speaker text has its own space.
    // Leave the image continuous across the page, including on wide screens.
    const style = getComputedStyle(this.host)
    const property = (name, fallback = 0) => parseFloat(style.getPropertyValue('--' + name)) || fallback
    const shift = property('shift'),
      lift = property('lift')
    const frame = Math.min(
      property('frame-limit', 2.8),
      Math.max(1 / property('height-budget', 1), 1.42 / (ratio * property('width-budget', 1)))
    )
    this.camera.fov = T.MathUtils.radToDeg(
      2 * Math.atan(Math.tan(((this.model?.angle ?? 34) * Math.PI) / 360) * frame)
    )
    this.camera.setViewOffset(w, h, -shift * w, lift * h, w, h)
    this.exclusion = property('copy-inset') * w
    this.topEdge = property('type-head') * h
    this.bottomEdge = property('type-foot') * h
    const dpr = Math.min(window.devicePixelRatio || 1, 1.85, Math.sqrt(2400000 / (w * h))) * this.scale
    this.dimensions = { w, h, dpr }
    this.adjustBuffer()
    this.request()
  }
  ray(x, y) {
    const rect = this.canvas.getBoundingClientRect()
    const ray = new T.Raycaster()
    ray.setFromCamera(
      { x: (2 * (x - rect.left)) / rect.width - 1, y: 1 - (2 * (y - rect.top)) / rect.height },
      this.camera
    )
    return ray
  }
  pick(x, y) {
    const ray = this.ray(x, y)
    // Intersect the whole bench. A lower tile cannot be selected through
    // the housing of the upper layer or through the output volume.
    return ray.intersectObject(this.model.root, true)[0]?.object
  }
  adjustBuffer(quality = 1) {
    if (!this.dimensions) return
    const { w, h, dpr } = this.dimensions
    const budget = Math.min(1, Math.sqrt(1550000 / (w * h * dpr * dpr)))
    const ratio = this.moving ? dpr * budget * quality : dpr
    const key = w + 'x' + h + '@' + ratio
    if (this.bufferKey === key) return
    this.bufferKey = key
    this.renderer.setDrawingBufferSize(w, h, ratio)
  }
  endGesture() {
    clearTimeout(this.settle)
    this.settle = setTimeout(() => {
      this.gesture = false
      if (this.moving && !this.running) this.request()
    }, 176)
  }
  gestureFrame() {
    this.gesture = true
    this.endGesture()
  }
  playback(enabled) {
    this.running = enabled
    if (!enabled && this.moving) this.request()
  }
  pose(eye, focus, smooth = false) {
    if (!this.model) return
    const fromEye = this.camera.position.clone(),
      fromFocus = this.controls.target.clone()
    this.toEye = V(eye)
    this.toFocus = V(focus)
    this.manual = false
    this.transition = null
    if (smooth && !this.reduced) {
      const from = new T.Spherical().setFromVector3(fromEye.sub(fromFocus))
      this.transition = { from, fromFocus, start: performance.now() }
    }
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
    if (model !== this.model) this.mount(model)
    // Paused controls can move a shadow caster without advancing the clock.
    // Only invalidate on a changed input, never on a pure camera orbit.
    else if (model.adjust) this.shadowTime = null
    if (!preserve || (!this.manual && !this.overhead)) this.reset(transition)
    this.request()
  }
  mount(model) {
    if (this.model) {
      this.scene.remove(this.model.root)
      release(this.model.root)
      this.model.cleanup?.()
    }
    const lensChanged = this.model?.angle !== model.angle
    this.model = model
    // Some instruments are calibrated for a level first exposure.
    this.controls.maxPolarAngle = model.levelView ? Math.PI / 2 : Math.PI * 0.49
    if (lensChanged) this.fit()
    this.scene.add(model.root)
    if (model.secondary) {
      this.secondary = new T.PerspectiveCamera(57, 16 / 9, 0.04, 200)
      this.secondary.position.copy(V(model.secondary.eye))
      this.secondary.lookAt(V(model.secondary.focus))
    } else this.secondary = null
    this.env.arrange(model)
    this.detail = detailSwitch(model.root)
    this.shadowTime = null
    this.renderer.shadowMap.autoUpdate = false
    this.host.dataset.scene = model.root.getObjectByName('avenue') ? 'street' : 'object'
    this.exterior =
      !!model.root.getObjectByName('avenue') && this.renderer.extensions.has('EXT_color_buffer_float')
    if (this.exterior) this.lens ??= new Lens(this.renderer)
    this.labels.replaceChildren()
    this.tags = model.labels.map((label) => {
      const el = document.createElement('span')
      el.textContent = label.caption
      el.className = 'pin'
      this.labels.append(el)
      return el
    })
  }
  request() {
    if (!this.raf)
      this.raf = requestAnimationFrame((now) => {
        this.raf = 0
        this.paint(this.current, now)
      })
  }
  paint(t, now = performance.now()) {
    // A direct player update supersedes any pending resize or camera RAF.
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
    this.current = t
    if (!this.model || !this.host.clientWidth) return
    this.moving = this.running || this.gesture || !!this.transition
    this.adjustBuffer(this.resolution.frame(this.moving, now))
    this.model.prepaint?.(this.renderer, this.scene)
    this.model.draw(t)
    if (!this.manual) {
      this.setting = true
      const { camera, controls } = this
      let eye = this.toEye,
        focus = this.toFocus
      if (this.directed != null && !this.reduced && this.model.view && !this.overhead)
        [eye, focus] = this.model.view(this.directed, t)
      if (this.transition) {
        // A reset rejoins the current narrated pose, even if the film
        // continued to move while the camera was returning.
        const { start, from, fromFocus } = this.transition
        const to = new T.Spherical().setFromVector3(eye.clone().sub(focus))
        const arc = to.theta - from.theta
        to.theta = from.theta + Math.atan2(Math.sin(arc), Math.cos(arc))
        const k = ease((now - start) / 940)
        const mix = (key) => T.MathUtils.lerp(from[key], to[key], k)
        controls.target.lerpVectors(fromFocus, focus, k)
        camera.position.setFromSphericalCoords(mix('radius'), mix('phi'), mix('theta')).add(controls.target)
        if (k === 1) this.transition = null
        if (!this.running) this.request()
      } else {
        camera.position.copy(eye)
        controls.target.copy(focus)
      }
      if (!this.reduced && this.drift && !this.model.view && !this.transition && !this.overhead) {
        camera.position
          .sub(controls.target)
          .applyAxisAngle(new T.Vector3(0, 1, 0), this.drift)
          .add(controls.target)
      }
      controls.update()
      this.setting = false
    }
    const changed = this.detail(this.moving && this.resolution.level > 0)
    this.model.beforeLens?.(this.renderer, this.scene, this.camera)
    // Orbiting never moves a shadow caster. The inset camera and main pass
    // sample one light-space map for a given scene and frame.
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate =
        changed || this.shadowTime === null || (this.shadowTime !== t && this.model.frames.length > 0)
      this.shadowTime = t
    }
    if (this.exterior) this.lens.render(this.scene, this.camera)
    else this.renderer.render(this.scene, this.camera)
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
    this.model.layoutTags?.(this, w, h)
    const occupied = []
    this.tags.forEach((el, i) => {
      const label = this.model.labels[i]
      const at = typeof label.at === 'function' ? label.at() : label.at
      if (!at || label.hidden) {
        el.style.visibility = 'hidden'
        return
      }
      if (el.textContent !== label.caption) el.textContent = label.caption
      const color = label.color ?? 0xffffff
      if (el.pinColor !== color) {
        el.pinColor = color
        el.style.setProperty('--pin', '#' + new T.Color(color).getHexString())
      }
      const p = (at.isObject3D ? at.getWorldPosition(new T.Vector3()) : V(at).clone()).project(this.camera)
      const x = Math.round((0.5 + 0.5 * p.x) * w + label.offset[0]),
        y = Math.round((0.5 - 0.5 * p.y) * h + label.offset[1])
      const bw = el.offsetWidth || 94,
        bh = el.offsetHeight || 24
      const hide =
        p.z > 1 ||
        p.z < -1 ||
        y < bh + 12 + this.topEdge ||
        y > h - 18 - this.bottomEdge ||
        x > w - bw - 12 ||
        x < 9 + this.exclusion ||
        occupied.some(([l, b, r]) => x < r + 6 && l < x + bw + 6 && Math.abs(y - b) < bh + 6)
      el.style.visibility = hide ? 'hidden' : 'visible'
      if (!hide) {
        el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'
        occupied.push([x, y, x + bw])
      }
    })
  }
  dispose() {
    clearTimeout(this.settle)
    cancelAnimationFrame(this.raf)
    this.resize.disconnect()
    this.controls.dispose()
    if (this.model) {
      release(this.model.root)
      this.model.cleanup?.()
    }
    this.lens?.dispose()
    this.env.dispose()
    this.canvas.removeEventListener('webglcontextlost', this.handleLoss)
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    delete this.host.dataset.scene
    this.labels.remove()
    this.canvas.remove()
    this.model = null
  }
}

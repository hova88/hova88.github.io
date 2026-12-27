// A single pass for five-tap unsharp masking, exposure and colour. The neutral
// path never creates a GL context or copies a decoded frame into a texture.
export const adjustments = [
  ['exposure', '曝光', -2, 2, 0.05, ' EV'],
  ['contrast', '对比度', -80, 100, 1, ''],
  ['saturation', '饱和度', -100, 100, 1, ''],
  ['warmth', '色温', -100, 100, 1, ''],
  ['sharpness', '锐化', 0, 100, 1, ''],
  ['vignette', '暗角', 0, 100, 1, '']
]
export const looks = [
  ['原片', {}],
  ['清透', { exposure: 0.1, contrast: 12, saturation: 10, sharpness: 32 }],
  ['暮光', { exposure: 0.05, contrast: 10, warmth: 40, saturation: 13, vignette: 24 }],
  ['冷调', { exposure: -0.1, warmth: -48, contrast: 14, saturation: -12, sharpness: 12 }],
  ['胶片', { contrast: -12, saturation: -18, warmth: 18, vignette: 42 }],
  ['黑白', { saturation: -100, contrast: 24, sharpness: 22 }]
]
export const hasGrade = (c) => adjustments.some(([key]) => c[key])
export function setLook(c, preset) {
  for (const [key] of adjustments) c[key] = preset[key] || 0
}
const vertex =
  '#version 300 es\nout vec2 tex; void main(){vec2 pos=vec2((gl_VertexID<<1)&2, gl_VertexID&2);tex=vec2(pos.x,1.-pos.y);gl_Position=vec4(pos*2.-1.,0.,1.);}'
const fragment = [
  '#version 300 es',
  'precision highp float;',
  'uniform sampler2D image;',
  'uniform vec2 pixel;',
  'uniform vec4 grade;',
  'uniform vec2 detail;',
  'in vec2 tex;',
  'out vec4 color;',
  'void main(){',
  'vec3 rgb=texture(image,tex).rgb;',
  'if(detail.x>0.){',
  'vec2 dx=vec2(pixel.x,0.),dy=vec2(0.,pixel.y);',
  'vec3 blur=(texture(image,tex-dx).rgb+texture(image,tex+dx).rgb+texture(image,tex-dy).rgb+texture(image,tex+dy).rgb)*.25;',
  'rgb+=clamp(rgb-blur,vec3(-.14),vec3(.14))*detail.x;',
  '}',
  'rgb=(rgb*grade.x-.5)*grade.y+.5;',
  'float l=dot(rgb,vec3(.2126,.7152,.0722));',
  'rgb=mix(vec3(l),rgb,grade.z);',
  'rgb+=vec3(grade.w,grade.w*.12,-grade.w)*clamp(4.*l*(1.-l),0.,1.);',
  'vec2 uv=tex-.5;',
  'rgb*=1.-detail.y*clamp(2.*dot(uv,uv),0.,1.);',
  'color=vec4(rgb,1.);',
  '}'
].join('\n')
function gpu(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    preserveDrawingBuffer: true,
    powerPreference: 'low-power'
  })
  if (!gl) return null
  const program = gl.createProgram()
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment]
  ]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, src)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const loc = (name) => gl.getUniformLocation(program, name)
  const grade = loc('grade'),
    detail = loc('detail'),
    pixel = loc('pixel')
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE)
  for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
    gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR)
  return {
    draw(frame, p) {
      if (gl.isContextLost()) throw Error('显卡上下文已丢失，请重试或降低分辨率。')
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame)
      const [exposure, contrast, saturation, warmth, sharpness, vignette] = p
      gl.uniform4f(grade, exposure, contrast, saturation, warmth)
      gl.uniform2f(detail, sharpness, vignette)
      gl.uniform2f(
        pixel,
        1 / (frame.videoWidth || frame.displayWidth || frame.width),
        1 / (frame.videoHeight || frame.displayHeight || frame.height)
      )
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    close() {
      gl.deleteTexture(texture)
      gl.deleteProgram(program)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
}
function cpu(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  return {
    draw(frame, [e, c, s, t, d, v]) {
      const w = canvas.width,
        h = canvas.height
      ctx.drawImage(frame, 0, 0, w, h)
      const image = ctx.getImageData(0, 0, w, h),
        out = image.data,
        src = d ? out.slice() : out
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4
          const left = x ? 4 : 0,
            right = x + 1 < w ? 4 : 0,
            up = y ? w * 4 : 0,
            down = y + 1 < h ? w * 4 : 0
          const grade = (k) => {
            let a = src[k] / 255
            if (d)
              a +=
                Math.max(
                  -0.14,
                  Math.min(0.14, a - (src[k - left] + src[k + right] + src[k - up] + src[k + down]) / 1020)
                ) * d
            return (a * e - 0.5) * c + 0.5
          }
          const r = grade(i),
            g = grade(i + 1),
            b = grade(i + 2),
            l = r * 0.2126 + g * 0.7152 + b * 0.0722
          const warm = t * Math.max(0, 4 * l * (1 - l)),
            light = 255 * (1 - v * 2 * (((x + 0.5) / w - 0.5) ** 2 + ((y + 0.5) / h - 0.5) ** 2))
          out[i] = (l + (r - l) * s + warm) * light
          out[i + 1] = (l + (g - l) * s + 0.12 * warm) * light
          out[i + 2] = (l + (b - l) * s - warm) * light
        }
      ctx.putImageData(image, 0, 0)
    },
    close() {}
  }
}
function coefficients({
  exposure = 0,
  contrast = 0,
  saturation = 0,
  warmth = 0,
  sharpness = 0,
  vignette = 0
}) {
  return [
    2 ** exposure,
    1 + contrast / 100,
    1 + saturation / 100,
    warmth * 0.00165,
    sharpness * 0.02,
    vignette * 0.008
  ]
}
export function gradingSurface(canvas = new OffscreenCanvas(1, 1)) {
  const backend = gpu(canvas) || cpu(canvas)
  return {
    canvas,
    close: backend.close,
    draw(frame, c, w, h) {
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
      backend.draw(frame, coefficients(c))
      return canvas
    }
  }
}

// Downsample before readback. Neither the histogram nor preset previews read
// the full 4K frame on the main thread.
export function scopes() {
  const sample = document.createElement('canvas'),
    tile = document.createElement('canvas')
  sample.width = tile.width = 192
  sample.height = tile.height = 108
  const ctx = sample.getContext('2d', { willReadFrequently: true })
  const draw = tile.getContext('2d', { willReadFrequently: true })
  const brush = cpu(sample)
  let last = 0,
    request
  return (video, histogram, swatches, running) => {
    if (
      !video ||
      video.readyState < 2 ||
      !histogram ||
      video.seeking ||
      (running && performance.now() - last < 180)
    )
      return
    cancelAnimationFrame(request)
    request = requestAnimationFrame(() => {
      if (!video.isConnected || !histogram.isConnected || video.readyState < 2 || video.seeking) return
      last = performance.now()
      // Sampling the display WebGL canvas would force a synchronous GPU
      // readback. Apply the grade to a small copy from the decoder instead.
      draw.drawImage(video, 0, 0, 192, 108)
      if (
        swatches &&
        !running &&
        swatches.dataset.src !== video.src &&
        (!video.shot?.still || video.dataset.ready === 'true')
      ) {
        if (video.ungraded) draw.drawImage(video.ungraded, 0, 0, 192, 108)
        swatches.dataset.src = video.src
        for (const [i, el] of [...swatches.querySelectorAll('button span')].entries()) {
          brush.draw(tile, coefficients(looks[i][1]))
          const preview = document.createElement('canvas')
          preview.width = 192
          preview.height = 108
          preview.getContext('2d').drawImage(sample, 0, 0)
          el.replaceChildren(preview)
        }
        if (video.ungraded) draw.drawImage(video, 0, 0, 192, 108)
      }
      if (video.grade && !video.grade.canvas.hidden) brush.draw(tile, coefficients(video.shot))
      else ctx.drawImage(tile, 0, 0)
      const pixels = ctx.getImageData(0, 0, 192, 108).data
      const bins = Array.from({ length: 3 }, () => new Uint32Array(128))
      for (let i = 0; i < pixels.length; i += 4) {
        bins[0][pixels[i] >> 1]++
        bins[1][pixels[i + 1] >> 1]++
        bins[2][pixels[i + 2] >> 1]++
      }
      const h = histogram.getContext('2d')
      h.clearRect(0, 0, 512, 110)
      h.globalCompositeOperation = 'lighter'
      const max = Math.log1p(Math.max(1, ...bins[0], ...bins[1], ...bins[2]))
      for (const [channel, bin] of bins.entries()) {
        const ink = ['#f55565', '#4cc597', '#576eff'][channel]
        h.fillStyle = ink + '72'
        h.strokeStyle = ink + 'cc'
        h.lineWidth = 1.25
        h.beginPath()
        h.moveTo(0, 110)
        for (let i = 0; i < 128; i++) h.lineTo(2 + 4 * i, 106 - (101 * Math.log1p(bin[i])) / max)
        h.lineTo(512, 110)
        h.fill()
        h.stroke()
      }
    })
  }
}

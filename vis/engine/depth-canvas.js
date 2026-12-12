// The same off-axis camera can be inspected with no GPU context. Project
// the measured vertices with its actual camera matrix, and let CSS put
// the calibrated photo plane behind the canvas. No new points are sampled.
import { Matrix4, Vector3 } from '../../assets/vendor/three.js'
import { planeDepth } from '../lessons/reprojection.js'

export function canvasDepth(view, canvas) {
  const photo = document.createElement('img')
  photo.alt = ''
  photo.className = 'depth-plane'
  const ctx = canvas.getContext('2d')
  const point = new Vector3()
  const projection = new Matrix4()
  let width, height, ratio
  function render({ world, lens }, shot, t, selected) {
    ctx.clearRect(0, 0, width, height)
    projection.multiplyMatrices(lens.projectionMatrix, lens.matrixWorldInverse)
    const [[fx, , cx], [, fy, cy]] = shot.camera.cam2img
    const origin = new Matrix4().set(
      planeDepth / fx,
      0,
      0,
      (-cx * planeDepth) / fx,
      0,
      -planeDepth / fy,
      0,
      (cy * planeDepth) / fy,
      0,
      0,
      1,
      -planeDepth,
      0,
      0,
      0,
      1
    )
    const viewport = new Matrix4().set(
      width * 0.5,
      0,
      0,
      width * 0.5,
      0,
      -height * 0.5,
      0,
      height * 0.5,
      0,
      0,
      1,
      0,
      0,
      0,
      0,
      1
    )
    const matrix = viewport.multiply(projection).multiply(origin)
    if (photo.src !== shot.image.image.src) photo.src = shot.image.image.src
    if (!photo.isConnected) view.insertBefore(photo, canvas)
    photo.style.transform = 'matrix3d(' + matrix.elements.join(',') + ')'
    photo.style.opacity = 1 - 0.54 * t
    world.updateMatrixWorld()
    const viewMatrix = new Matrix4()
    world.traverseVisible((o) => {
      if (!o.isLine) return
      const geometry = o.geometry.attributes.position
      viewMatrix.multiplyMatrices(projection, o.matrixWorld)
      ctx.beginPath()
      for (let i = 0; i < geometry.count; i++) {
        point.fromBufferAttribute(geometry, i).applyMatrix4(viewMatrix)
        const x = ((point.x + 1) * width) / 2,
          y = ((1 - point.y) * height) / 2
        if (!i || (o.isLineSegments && i % 2 === 0)) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.setLineDash(o.material.isLineDashedMaterial ? [4, 3] : [])
      ctx.strokeStyle = o.material.color.getStyle()
      ctx.globalAlpha = o.material.opacity
      ctx.stroke()
    })
    const px = Math.min(1.61, 0.86 + width / 1920)
    ctx.globalAlpha = 0.946
    for (const gold of [false, true]) {
      ctx.fillStyle = gold ? '#ffc579' : '#abdfdb'
      ctx.beginPath()
      for (const q of shot.hits) {
        if (Math.abs(q.d - selected.d) <= 0.3 !== gold) continue
        const d = planeDepth + t * (q.d - planeDepth)
        point.set(((q.u - cx) * d) / fx, ((cy - q.v) * d) / fy, -d).applyMatrix4(projection)
        if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1 || Math.abs(point.z) > 1) continue
        const x = ((point.x + 1) * width) / 2,
          y = ((1 - point.y) * height) / 2
        const r = px * (gold ? 1.28 : 1)
        ctx.moveTo(x + r, y)
        ctx.arc(x, y, r, 0, 2 * Math.PI)
      }
      ctx.fill()
    }
  }
  return {
    getPixelRatio: () => ratio,
    setDrawingBufferSize(w, h, r) {
      width = w
      height = h
      ratio = r
      canvas.width = Math.round(width * r)
      canvas.height = Math.round(height * r)
      ctx.setTransform(r, 0, 0, r, 0, 0)
    },
    render,
    dispose: () => photo.remove()
  }
}

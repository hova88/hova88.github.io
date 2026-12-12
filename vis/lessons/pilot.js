// First-person counterpart to the overhead conflict illustration. Bearings
// follow the solid cars. The two counterfactual markers are deliberately absent.
import * as T from '../../assets/vendor/three.js'
import { exhibit } from '../engine/stage.js'
import { verticalAngle } from '../driver-optics.js'
import { cockpit, horizon } from '../engine/cockpit.js'
import { crossing } from './crossing.js'
import { duration } from './approach.js'
export function pilot() {
  const m = exhibit([0, 1.13, 0], [0, 1, -8])
  const { car, cross, street, move } = crossing(m.root, true)
  street.userData.visibility.focus = [-5, -16]
  street.userData.visibility.range = 22
  car.traverse((o) => {
    if (['glass', 'glassSide', 'deck'].includes(o.material?.name)) o.visible = false
  })
  const display = cockpit(car)
  horizon(m.root)
  const direction = new T.Vector3()
  let turn = 0,
    tilt = 0,
    state
  m.look = (yaw, pitch) => {
    turn = (yaw * Math.PI) / 180
    tilt = (pitch * Math.PI) / 180
  }
  m.fog = 0.0213
  m.animate((t) => {
    state = move(t * duration)
    display(state.home.speed)
  })
  m.beforeLens = (r, scene, camera) => {
    // Preserve a consistent horizontal perspective on wide displays.
    // Tall displays show a narrower crop rather than an ultra-wide lens.
    const fov = camera.userData.pane ? 90 : verticalAngle(camera.aspect)
    if (fov !== camera.fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    camera.position.fromArray(state.eye)
    camera.userData.focusDistance = camera.position.distanceTo(cross.position)
    camera.lookAt(direction.set(-Math.sin(turn), Math.tan(tilt), -Math.cos(turn)).add(camera.position))
    camera.updateMatrixWorld()
  }
  return m
}

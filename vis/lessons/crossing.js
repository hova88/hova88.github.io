import { junction } from '../engine/street.js'
import { vehicle } from '../engine/vehicle.js'

import { sideStart, leftLane, locate } from './approach.js'

export function crossing(g, inside = false) {
  const street = junction(g, { z: -16.85, details: inside, signals: 'paired' })
  const cross = vehicle(g, [sideStart, 0, leftLane], 0x8d4f32, -Math.PI / 2, 'estate')
  const car = vehicle(g, [0, 0, 0], undefined, 0, inside ? 'section' : 'brake')
  return {
    car,
    cross,
    street,
    move(seconds) {
      const q = locate(seconds)
      car.position.z = -q.home.position
      car.travel(q.home.position)
      cross.position.x = q.side.position
      cross.travel(q.side.position - sideStart)
      return q
    }
  }
}

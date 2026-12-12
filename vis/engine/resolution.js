// A moving image can spend fewer pixels per frame. Take several
// consecutive slow frames before resizing the framebuffers, and demand
// sustained headroom before increasing them. Pausing always recovers the
// full still resolution; time, labels and world coordinates never change.
const steps = [1, 0.83, 0.69, 0.55, 0.44]
export class Resolution {
  level = 0
  timestamp = 0
  slow = 0
  fast = 0
  frame(active, now) {
    const elapsed = now - this.timestamp
    if (!active || !this.timestamp || elapsed > 8000 || elapsed <= 0) {
      this.slow = this.fast = 0
    } else {
      this.slow = elapsed > 38 ? this.slow + 1 : Math.max(0, this.slow - 1)
      this.fast = elapsed < 21 ? this.fast + 1 : 0
      if (this.slow >= 6 || (elapsed > 410 && this.slow >= 3)) {
        this.level = Math.min(steps.length - 1, this.level + (elapsed > 103 ? 2 : 1))
        this.slow = this.fast = 0
      } else if (this.fast >= 92) {
        this.level = Math.max(0, this.level - 1)
        this.fast = 0
      }
    }
    this.timestamp = active ? now : 0
    return active ? steps[this.level] : 1
  }
}

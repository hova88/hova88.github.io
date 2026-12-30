import { gain, soundLane } from './model.js?v=2.7.2'

// The cue send is ephemeral. It never becomes part of the project, the
// recorder stream or the export mix. Older A4 takes are always excluded.
const backing = new Set(['A1', 'A2', 'A3'])
export function cueSource(c) {
  return !c.gap && !c.still && backing.has(soundLane(c))
}

export function headphoneGain(p, c, frame, amount) {
  if (!cueSource(c) || !Number.isFinite(amount) || amount <= 0) return 0
  // A previous voice take shouldn't duck the music for a new performance.
  return Math.min(1, amount) * gain(p, c, frame)
}

export function cueAmount(mode, phase, follow, percent) {
  if (!follow || !Number.isFinite(percent) || !['listen', 'record'].includes(mode)) return 0
  if (phase === 'rehearsing' || phase === 'review' || (phase === 'running' && mode === 'record'))
    return Math.max(0, Math.min(100, percent)) / 100
  return 0
}

export function cueControls(root, follow, setLevel, status) {
  const strip = root.querySelector('#cueStrip')
  const mode = root.querySelector('#cueMix')
  const level = root.querySelector('#cueVolume')
  const value = root.querySelector('#cueValue')
  const note = root.querySelector('#cueNote')
  strip.hidden = !setLevel
  let phase = 'ready'
  function apply(event) {
    if (!setLevel) return
    if (!follow.checked) mode.value = 'off'
    const selected = mode.value !== 'off'
    const amount = cueAmount(mode.value, phase, follow.checked, +level.value)
    // Prime Web Audio on the user's gesture, never on a deferred mic event.
    if (!setLevel(amount, selected && event?.target === mode)) {
      mode.value = 'off'
      setLevel(0, false)
      status('无法启动耳机伴听，已恢复静音。仍可单独试读和录音。', true)
    }
    mode.disabled = !follow.checked
    const off = mode.value === 'off'
    level.disabled = off
    level.style.setProperty('--pct', level.value + '%')
    value.textContent = level.value + '%'
    level.setAttribute('aria-valuetext', value.textContent)
    note.hidden = off && follow.checked
    note.textContent = !follow.checked
      ? '开启「跟随画面」即可伴听。'
      : mode.value === 'record'
        ? '请戴耳机，避免外放串入录音。旧口播静音。'
        : '仅试读和回听有伴奏，录音时静音。'
    strip.classList.toggle('audible', amount > 0 && !off)
  }
  mode.onchange = level.oninput = follow.onchange = apply
  return (state) => {
    phase = state
    apply()
  }
}

// Runs on the browser's audio rendering thread. The node emits silence,
// so monitoring a take can never route the live microphone to the speakers.
class VoiceInput extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buf = new Int16Array(960)
    this.index = 0
    this.peak = 0
    this.clipped = 0
    this.active = false
    this.port.onmessage = ({ data }) => {
      if (data === 'start') this.active = true
      else if (data === 'mark') {
        this.flush()
        this.port.postMessage({ state: data })
      } else {
        this.active = false
        this.flush()
        this.port.postMessage({ state: data })
      }
    }
  }
  flush() {
    if (!this.index) return
    const pcm = this.buf.slice(0, this.index)
    this.port.postMessage({ pcm, peak: this.peak, clipped: this.clipped }, [pcm.buffer])
    this.index = 0
    this.peak = 0
    this.clipped = 0
  }
  process(inputs) {
    if (!this.active) return true
    const channels = inputs[0]
    if (!channels?.length) return true
    const n = channels[0].length
    for (let i = 0; i < n; i++) {
      let value = 0
      for (const channel of channels) value += channel[i]
      value /= channels.length
      this.peak = Math.max(this.peak, Math.abs(value))
      if (Math.abs(value) >= 0.999) this.clipped++
      this.buf[this.index++] = Math.round(Math.min(1, Math.max(-1, value)) * (value < 0 ? 32768 : 32767))
      if (this.index === this.buf.length) this.flush()
    }
    return true
  }
}
registerProcessor('clip-voice-input', VoiceInput)

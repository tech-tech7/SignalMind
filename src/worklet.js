import { compile } from './engine.js'
class SignalProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.ticks = 0
    this.port.onmessage = ({ data }) => {
      try {
        this.files = data.files ?? this.files
        this.engine = compile(data.project, sampleRate, this.files)
      } catch (e) {
        this.port.postMessage({ error: e.message })
      }
    }
  }
  process(inputs, outputs) {
    if (!this.engine) return true
    const [l, r] = outputs[0],
      collect = ++this.ticks % 16 === 0
    const block = this.engine.render(l.length, collect)
    for (let i = 0; i < l.length; i++) {
      l[i] = Math.tanh(block.left[i]) * 0.18
      r[i] = Math.tanh(block.right[i]) * 0.18
    }
    if (collect)
      this.port.postMessage({ meters: block.meters, waves: block.waves, issues: block.issues })
    return true
  }
}
registerProcessor('signalmind', SignalProcessor)

// AudioWorkletProcessor wrapper for mechanical.mjs (v0.12.0).
// Load via: await ctx.audioWorklet.addModule('./mechanical-worklet.mjs')
// Then create: new AudioWorkletNode(ctx, 'tonejs-mechanical', { numberOfOutputs: 1, outputChannelCount: [2], processorOptions })

import { createMechanicalEngine } from './mechanical.mjs'

if (typeof AudioWorkletProcessor !== 'undefined' && typeof registerProcessor === 'function') {
  class MechanicalProcessor extends AudioWorkletProcessor {
    constructor(options) {
      super()
      this.engine = createMechanicalEngine(options?.processorOptions ?? {}, sampleRate)
      this.active = true
      this.port.onmessage = (event) => {
        const msg = event.data
        if (!msg || typeof msg !== 'object') return
        if (msg.type === 'stop') {
          this.active = false
        } else if (msg.type === 'params' && msg.params) {
          this.engine.setParams(msg.params)
        } else {
          this.engine.setParams(msg)
        }
      }
    }

    process(_inputs, outputs) {
      if (!this.active) return false
      const out = outputs[0]
      if (!out || !out.length) return true
      this.engine.process(out[0], out[1] ?? null)
      return true
    }
  }

  registerProcessor('tonejs-mechanical', MechanicalProcessor)
}

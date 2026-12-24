// Same-origin AudioWorklet. The source cursor is an integer numerator over the
// device rate. No per-block rounding, duplicated tail or advancing in a gap.
class StudioPcmOutput extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super()
    this.blocks = []
    this.head = 0
    this.received = 0
    this.position = 0
    this.nextFrame = 0
    this.ready = false
    this.ended = false
    this.target = processorOptions.target
    this.port.onmessage = ({ data }) => {
      if (data === 'end') this.ended = true
      else if (data === 'stop') {
        this.blocks = []
        this.port.close()
        this.stopped = true
      } else {
        this.blocks.push({ pcm: data, first: this.received })
        this.received += data.length
      }
    }
  }

  process(_inputs, outputs) {
    if (this.stopped) return false
    const channel = outputs[0][0]
    const first = this.position
    const frame = Math.max(this.nextFrame, currentFrame)
    this.nextFrame = frame + channel.length
    if (!this.ready && (this.ended || this.received - first / sampleRate >= this.target)) this.ready = true
    let written = 0
    while (this.ready && written < channel.length) {
      const source = Math.floor(this.position / sampleRate)
      const remainder = this.position - source * sampleRate
      if (source >= this.received || (!this.ended && remainder && source + 1 === this.received)) break
      let block = this.blocks[this.head]
      if (source >= block.first + block.pcm.length) block = this.blocks[++this.head]
      const index = source - block.first
      const a = block.pcm[index]
      const b = block.pcm[index + 1] ?? this.blocks[this.head + 1]?.pcm[0] ?? a
      channel[written++] = (a + (b - a) * remainder / sampleRate) / 32768
      this.position += 24000
    }
    if (this.head > 16) {
      this.blocks.splice(0, this.head)
      this.head = 0
    }
    const done = this.ended && this.position >= this.received * sampleRate
    if (written || done || this.ready) {
      this.port.postMessage({
        frame, written, first, received: this.received, done,
        starved: !done && written < channel.length,
      })
    }
    if (written < channel.length) this.ready = false
    return !done
  }
}
registerProcessor('studio-pcm-output', StudioPcmOutput)

// A single node keeps capture alive through playback gaps and interruptions.
// Explicit mono input mixing is configured by createDuplexDevice.
class AvatarDuplex extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super()
    this.rate = processorOptions.rate
    this.block = processorOptions.block
    this.input = new Int16Array(this.block)
    this.resetCapture()
    this.nextFrame = 0
    this.port.onmessage = ({ data }) => {
      switch (data.type) {
        case 'start':
          this.playback = {
            epoch: data.epoch, generation: data.generation, target: data.target,
            blocks: [], head: 0, received: 0, position: 0,
            ready: false, ended: false,
          }
          break
        case 'pcm': {
          const track = this.playback
          if (!track || track.ended || !data.pcm.length) break
          track.blocks.push({ pcm: data.pcm, first: track.received })
          track.received += data.pcm.length
          break
        }
        case 'end':
          if (this.playback) this.playback.ended = true
          break
        case 'stop':
          this.playback = undefined
          break
        case 'mute':
          this.resetCapture(data.value, data.revision)
          break
        case 'dispose':
          this.playback = undefined
          this.disposed = true
          this.port.close()
          break
      }
    }
  }

  resetCapture(muted = false, revision = 0) {
    this.muted = muted
    this.revision = revision
    this.input.fill(0)
    this.count = 0
    this.weight = 0
    this.sum = 0
  }

  // Integrate each source interval across the 24 kHz sample boundaries.
  // Retain fractional coverage across quanta, including at 44.1 kHz.
  capture(channel) {
    for (let i = 0; i < channel.length; i++) {
      let remaining = this.rate
      while (remaining > 0) {
        const take = Math.min(remaining, sampleRate - this.weight)
        this.sum += take * channel[i]
        this.weight += take
        remaining -= take
        if (this.weight === sampleRate) {
          const value = Math.round(this.sum * 32768 / sampleRate)
          this.input[this.count++] = Math.max(-32768, Math.min(32767, value))
          this.weight = this.sum = 0
          if (this.count === this.block) {
            const pcm = this.input
            this.port.postMessage({ type: 'input', revision: this.revision, pcm }, [pcm.buffer])
            this.input = new Int16Array(this.block)
            this.count = 0
          }
        }
      }
    }
  }

  render(track, channel, frame) {
    // Source position is in units of 1/sampleRate of one input sample.
    const first = track.position
    if (!track.ready && (track.ended || track.received - first / sampleRate >= track.target)) {
      track.ready = true
    }
    if (!track.ready) return
    let written = 0
    while (written < channel.length) {
      const source = Math.floor(track.position / sampleRate)
      const remainder = track.position - source * sampleRate
      if (source >= track.received || (!track.ended && remainder && source + 1 === track.received)) break
      let block = track.blocks[track.head]
      while (source >= block.first + block.pcm.length) block = track.blocks[++track.head]
      const index = source - block.first
      const a = block.pcm[index]
      const b = block.pcm[index + 1] ?? track.blocks[track.head + 1]?.pcm[0] ?? a
      channel[written++] = (a + (b - a) * remainder / sampleRate) / 32768
      track.position += this.rate
    }
    if (track.head > 16) {
      track.blocks.splice(0, track.head)
      track.head = 0
    }
    const done = track.ended && track.position >= track.received * sampleRate
    const starved = !done && written < channel.length
    this.port.postMessage({
      type: 'render', epoch: track.epoch, generation: track.generation,
      span: { frame, written, first, received: track.received, done, starved },
    })
    if (starved) track.ready = false
    if (done) this.playback = undefined
  }

  process(inputs, outputs) {
    if (this.disposed) return false
    const channel = outputs[0][0]
    const frame = Math.max(currentFrame, this.nextFrame)
    this.nextFrame = frame + channel.length
    if (!this.muted && inputs[0]?.[0]) this.capture(inputs[0][0])
    if (this.playback) this.render(this.playback, channel, frame)
    return true
  }
}
registerProcessor('avatar-duplex', AvatarDuplex)

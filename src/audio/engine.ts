// The bike's engine from two recorded loops (BigSoundBank, CC0): idle and a pull in gear.
// Pitch and mix follow the engine revs; the browser only allows sound after the first tap or key.
export class EngineSound {
  private ctx: AudioContext | null = null
  private buffers: Record<string, AudioBuffer> = {}
  private idle: { src: AudioBufferSourceNode; gain: GainNode } | null = null
  private pull: { src: AudioBufferSourceNode; gain: GainNode } | null = null
  private master: GainNode | null = null
  private raw: Record<string, ArrayBuffer> = {}
  running = false

  async load() {
    const names = ['engine-idle', 'engine-pull', 'engine-start']
    await Promise.all(
      names.map(async (n) => {
        const res = await fetch(`/sounds/${n}.wav`)
        if (res.ok) this.raw[n] = await res.arrayBuffer()
      }),
    )
    const unlock = () => {
      this.unlock()
      removeEventListener('pointerdown', unlock)
      removeEventListener('keydown', unlock)
    }
    addEventListener('pointerdown', unlock)
    addEventListener('keydown', unlock)
  }

  private async unlock() {
    if (this.ctx) return
    this.ctx = new AudioContext()
    this.master = this.ctx.createGain()
    this.master.gain.value = 0.55
    this.master.connect(this.ctx.destination)
    for (const [n, data] of Object.entries(this.raw)) this.buffers[n] = await this.ctx.decodeAudioData(data)
  }

  private voice(name: string) {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.buffers[name]
    src.loop = true
    const gain = ctx.createGain()
    gain.gain.value = 0
    src.connect(gain).connect(this.master!)
    src.start()
    return { src, gain }
  }

  start() {
    if (!this.ctx || !this.buffers['engine-idle'] || this.running) return
    this.running = true
    if (this.buffers['engine-start']) {
      const s = this.ctx.createBufferSource()
      s.buffer = this.buffers['engine-start']
      const g = this.ctx.createGain()
      g.gain.value = 0.8
      s.connect(g).connect(this.master!)
      s.start()
    }
    this.idle = this.voice('engine-idle')
    this.pull = this.voice('engine-pull')
  }

  stop() {
    if (!this.ctx || !this.running) return
    this.running = false
    const t = this.ctx.currentTime
    for (const v of [this.idle, this.pull]) {
      if (!v) continue
      v.gain.gain.setTargetAtTime(0, t, 0.12)
      v.src.stop(t + 0.8)
    }
    this.idle = this.pull = null
  }

  // rpm 0..1, throttle 0..1
  update(rpm: number, throttle: number) {
    if (!this.ctx || !this.idle || !this.pull) return
    const t = this.ctx.currentTime
    const toPull = Math.min(1, Math.max(0, (rpm - 0.15) / 0.3))
    this.idle.gain.gain.setTargetAtTime(0.75 * (1 - toPull), t, 0.05)
    this.pull.gain.gain.setTargetAtTime((0.45 + 0.45 * throttle) * toPull, t, 0.05)
    this.idle.src.playbackRate.setTargetAtTime(0.92 + rpm * 0.6, t, 0.05)
    this.pull.src.playbackRate.setTargetAtTime(0.68 + rpm * 0.82, t, 0.05)
  }
}

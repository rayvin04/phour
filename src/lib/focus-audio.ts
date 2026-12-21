// Pure Web Audio API offline focus sounds (zero external files, zero bundle bloat)

export type AmbientKind = 'off' | 'rain' | 'brown'

let audioCtx: AudioContext | null = null
let ambientSource: AudioBufferSourceNode | null = null
let ambientGain: GainNode | null = null

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!audioCtx) audioCtx = new Ctor()
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => undefined)
  }
  return audioCtx
}

export function playChime(cue: 'start' | 'pause' | 'complete') {
  const ctx = getCtx()
  if (!ctx) return
  const now = ctx.currentTime

  const playTone = (freq: number, startOffset: number, dur: number, vol: number) => {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, now + startOffset)
    gain.gain.setValueAtTime(0.0001, now + startOffset)
    gain.gain.exponentialRampToValueAtTime(vol, now + startOffset + 0.025)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now + startOffset)
    osc.stop(now + startOffset + dur + 0.05)
  }

  if (cue === 'start') {
    playTone(528, 0, 0.35, 0.1)
    playTone(660, 0.1, 0.4, 0.08)
  } else if (cue === 'pause') {
    playTone(392, 0, 0.25, 0.07)
  } else {
    playTone(523.25, 0, 0.45, 0.11)
    playTone(659.25, 0.15, 0.5, 0.1)
    playTone(783.99, 0.32, 0.85, 0.12)
  }
}

export function setAmbientSound(kind: AmbientKind, volume = 0.28) {
  if (ambientSource) {
    try {
      ambientSource.stop()
      ambientSource.disconnect()
    } catch {
      // ignore
    }
    ambientSource = null
  }
  if (ambientGain) {
    try {
      ambientGain.disconnect()
    } catch {
      // ignore
    }
    ambientGain = null
  }
  if (kind === 'off') return

  const ctx = getCtx()
  if (!ctx) return

  const sampleRate = ctx.sampleRate
  const length = sampleRate * 3
  const buffer = ctx.createBuffer(1, length, sampleRate)
  const data = buffer.getChannelData(0)

  if (kind === 'brown') {
    let lastOut = 0
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1
      data[i] = (lastOut + 0.02 * white) / 1.02
      lastOut = data[i]
      data[i] *= 3.2
    }
  } else {
    // Soft filtered pink-ish rain texture
    let b0 = 0, b1 = 0, b2 = 0
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1
      b0 = 0.997 * b0 + white * 0.029
      b1 = 0.985 * b1 + white * 0.032
      b2 = 0.950 * b2 + white * 0.048
      data[i] = (b0 + b1 + b2 + white * 0.015) * 0.9
    }
  }

  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true

  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = kind === 'brown' ? 420 : 1800

  const gain = ctx.createGain()
  gain.gain.value = Math.max(0.01, Math.min(0.6, volume))

  source.connect(filter)
  filter.connect(gain)
  gain.connect(ctx.destination)
  source.start()

  ambientSource = source
  ambientGain = gain
}

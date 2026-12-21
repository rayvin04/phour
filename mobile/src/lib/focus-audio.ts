// 100% Offline Web Audio chimes & ambient noise generator for Phour Mobile Focus Runway
export type AmbientKind = 'off' | 'rain' | 'brown'

let audioCtx: AudioContext | null = null
let ambientNode: AudioNode | null = null
let ambientGain: GainNode | null = null

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  if (!audioCtx) audioCtx = new Ctx()
  if (audioCtx.state === 'suspended') void audioCtx.resume()
  return audioCtx
}

export function playChime(kind: 'start' | 'complete') {
  const ctx = getCtx()
  if (!ctx) return
  const now = ctx.currentTime
  const notes = kind === 'start' ? [523.25, 659.25] : [523.25, 659.25, 783.99, 1046.5]
  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, now + idx * 0.09)
    gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.09 + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.38)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now + idx * 0.09)
    osc.stop(now + idx * 0.09 + 0.4)
  })
}

export function setAmbientSound(kind: AmbientKind, volume = 0.22) {
  if (ambientNode) {
    try {
      ambientNode.disconnect()
    } catch {
      // ignore
    }
    ambientNode = null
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
  const bufferSize = ctx.sampleRate * 2
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
  const data = buffer.getChannelData(0)

  let lastOut = 0
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1
    if (kind === 'brown') {
      lastOut = (lastOut + 0.02 * white) / 1.02
      data[i] = lastOut * 3.2
    } else {
      data[i] = white * 0.45
    }
  }

  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.loop = true

  const filter = ctx.createBiquadFilter()
  filter.type = kind === 'rain' ? 'bandpass' : 'lowpass'
  filter.frequency.value = kind === 'rain' ? 1100 : 320

  const gain = ctx.createGain()
  gain.gain.value = volume

  src.connect(filter)
  filter.connect(gain)
  gain.connect(ctx.destination)
  src.start()

  ambientNode = src
  ambientGain = gain
}

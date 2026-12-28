// Pure Web Audio API offline Focus Soundscape Mixer (zero external files, zero bundle bloat)

export type AmbientKind = 'off' | 'rain' | 'brown'
export type SoundChannel = 'rain' | 'brown' | 'forest' | 'lofi'

export interface SoundscapeMix {
  rain: number // 0..100
  brown: number // 0..100
  forest: number // 0..100
  lofi: number // 0..100
}

export const DEFAULT_SOUNDSCAPE_MIX: SoundscapeMix = {
  rain: 0,
  brown: 0,
  forest: 0,
  lofi: 0,
}

export const SOUNDSCAPE_PRESETS: { id: string; label: string; mix: SoundscapeMix }[] = [
  { id: 'silent', label: 'Silent', mix: { rain: 0, brown: 0, forest: 0, lofi: 0 } },
  { id: 'rainy-desk', label: 'Rainy Desk', mix: { rain: 55, brown: 25, forest: 0, lofi: 0 } },
  { id: 'deep-cabin', label: 'Deep Cabin', mix: { rain: 15, brown: 45, forest: 0, lofi: 45 } },
  { id: 'pine-breeze', label: 'Pine Breeze', mix: { rain: 20, brown: 10, forest: 60, lofi: 0 } },
]

export const SOUNDSCAPE_CHANNELS: { id: SoundChannel; label: string; hint: string }[] = [
  { id: 'rain', label: 'Soft Rain', hint: 'Filtered pink rain texture' },
  { id: 'brown', label: 'Brown Noise', hint: 'Deep warm focus rumble' },
  { id: 'forest', label: 'Forest Breeze', hint: 'Modulated pine wind' },
  { id: 'lofi', label: 'Lo-Fi Drone', hint: 'Warm ambient chord & vinyl' },
]

export function hasActiveSoundscape(mix: SoundscapeMix): boolean {
  return mix.rain > 0 || mix.brown > 0 || mix.forest > 0 || mix.lofi > 0
}

let audioCtx: AudioContext | null = null

interface ChannelGraph {
  stop: () => void
  gain: GainNode
}

const activeChannels = new Map<SoundChannel, ChannelGraph>()

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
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

function startChannel(ctx: AudioContext, channel: SoundChannel, level: number): ChannelGraph {
  const sampleRate = ctx.sampleRate
  const length = sampleRate * 4
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, ctx.currentTime)
  gain.gain.setTargetAtTime(Math.max(0.001, level), ctx.currentTime, 0.12)
  gain.connect(ctx.destination)

  if (channel === 'lofi') {
    // Warm soft Cmaj9 ambient pad + subtle vinyl dust texture
    const freqs = [130.81, 196.0, 246.94, 293.66] // C3, G3, B3, D4
    const oscs: OscillatorNode[] = []
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 520

    const padGain = ctx.createGain()
    padGain.gain.value = 0.08
    filter.connect(padGain)
    padGain.connect(gain)

    for (const f of freqs) {
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.value = f
      osc.connect(filter)
      osc.start()
      oscs.push(osc)
    }

    // Subtle vinyl crackle buffer
    const crackleBuf = ctx.createBuffer(1, length, sampleRate)
    const cData = crackleBuf.getChannelData(0)
    for (let i = 0; i < length; i++) {
      const r = Math.random()
      cData[i] = r > 0.9985 ? (Math.random() * 2 - 1) * 0.45 : (Math.random() * 2 - 1) * 0.012
    }
    const crackleSrc = ctx.createBufferSource()
    crackleSrc.buffer = crackleBuf
    crackleSrc.loop = true
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 1400
    const crackleGain = ctx.createGain()
    crackleGain.gain.value = 0.22
    crackleSrc.connect(hp)
    hp.connect(crackleGain)
    crackleGain.connect(gain)
    crackleSrc.start()

    return {
      gain,
      stop: () => {
        for (const o of oscs) {
          try {
            o.stop()
            o.disconnect()
          } catch {
            // ignore
          }
        }
        try {
          crackleSrc.stop()
          crackleSrc.disconnect()
          gain.disconnect()
        } catch {
          // ignore
        }
      },
    }
  }

  const buffer = ctx.createBuffer(1, length, sampleRate)
  const data = buffer.getChannelData(0)

  if (channel === 'brown') {
    let lastOut = 0
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1
      data[i] = (lastOut + 0.02 * white) / 1.02
      lastOut = data[i]
      data[i] *= 3.0
    }
  } else {
    // Filtered pink texture shared by rain & forest breeze
    let b0 = 0
    let b1 = 0
    let b2 = 0
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1
      b0 = 0.997 * b0 + white * 0.029
      b1 = 0.985 * b1 + white * 0.032
      b2 = 0.95 * b2 + white * 0.048
      data[i] = (b0 + b1 + b2 + white * 0.015) * 0.85
    }
  }

  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true

  const filter = ctx.createBiquadFilter()
  let lfo: OscillatorNode | null = null

  if (channel === 'brown') {
    filter.type = 'lowpass'
    filter.frequency.value = 380
  } else if (channel === 'rain') {
    filter.type = 'lowpass'
    filter.frequency.value = 1850
  } else {
    // Forest breeze: slow bandpass modulation
    filter.type = 'bandpass'
    filter.frequency.value = 640
    filter.Q.value = 0.9
    lfo = ctx.createOscillator()
    const lfoGain = ctx.createGain()
    lfo.frequency.value = 0.14
    lfoGain.gain.value = 260
    lfo.connect(lfoGain)
    lfoGain.connect(filter.frequency)
    lfo.start()
  }

  source.connect(filter)
  filter.connect(gain)
  source.start()

  return {
    gain,
    stop: () => {
      try {
        source.stop()
        source.disconnect()
      } catch {
        // ignore
      }
      if (lfo) {
        try {
          lfo.stop()
          lfo.disconnect()
        } catch {
          // ignore
        }
      }
      try {
        gain.disconnect()
      } catch {
        // ignore
      }
    },
  }
}

export function stopAllSoundscapes() {
  for (const [, graph] of activeChannels) {
    graph.stop()
  }
  activeChannels.clear()
}

export function applySoundscapeMix(mix: SoundscapeMix, active: boolean) {
  if (!active || !hasActiveSoundscape(mix)) {
    stopAllSoundscapes()
    return
  }
  const ctx = getCtx()
  if (!ctx) return

  const channels: SoundChannel[] = ['rain', 'brown', 'forest', 'lofi']
  for (const ch of channels) {
    const pct = Math.max(0, Math.min(100, mix[ch] ?? 0))
    const targetGain = (pct / 100) * 0.34
    const existing = activeChannels.get(ch)
    if (pct <= 0) {
      if (existing) {
        existing.stop()
        activeChannels.delete(ch)
      }
    } else if (existing) {
      existing.gain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.08)
    } else {
      activeChannels.set(ch, startChannel(ctx, ch, targetGain))
    }
  }
}

// Backwards-compatible wrapper
export function setAmbientSound(kind: AmbientKind, volume = 0.28) {
  const pct = Math.round(Math.max(0, Math.min(1, volume / 0.34)) * 100)
  if (kind === 'off') {
    stopAllSoundscapes()
  } else if (kind === 'rain') {
    applySoundscapeMix({ rain: pct, brown: 0, forest: 0, lofi: 0 }, true)
  } else {
    applySoundscapeMix({ rain: 0, brown: pct, forest: 0, lofi: 0 }, true)
  }
}

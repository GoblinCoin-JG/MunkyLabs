import { soundData, soundRate, type SoundAsset } from './media.ts'
type Note =
  | { kind: 'tone'; hz: number; duration: number; volume: number; wave: OscillatorType }
  | { kind: 'sound'; sound: SoundAsset; volume: number; rate: number }

function range(n: unknown, low: number, high: number, defaultValue?: number) {
  if (n === undefined && defaultValue !== undefined) return defaultValue
  if (typeof n !== 'number' || !Number.isFinite(n) || n < low || n > high)
    throw Error('Use audio values from ' + low + ' to ' + high + '.')
  return n
}
export function audioFrame(bank: Map<string, SoundAsset>, audio: unknown, loop: unknown) {
  const get = (key: unknown) => {
    const sound = typeof key === 'string' && bank.get(key)
    if (!sound) throw Error('Unknown sound. Choose a clip assigned to this game.')
    return sound
  }
  const notes: Note[] = []
  if (audio != null) {
    if (!Array.isArray(audio) || audio.length > 8) throw Error('Use up to eight audio events in a frame.')
    for (const event of audio) {
      if (Array.isArray(event) && event[0] === 'sound' && event.length <= 4)
        notes.push({
          kind: 'sound',
          sound: get(event[1]),
          volume: range(event[2], 0, 1, 1),
          rate: range(event[3], 0.5, 2, 1),
        })
      else if (Array.isArray(event) && event[0] === 'tone' && event.length <= 5) {
        const wave = event[4] ?? 'sine'
        if (!['sine', 'triangle', 'square', 'sawtooth'].includes(wave))
          throw Error('Choose a supported tone waveform.')
        notes.push({
          kind: 'tone',
          hz: range(event[1], 40, 2400),
          duration: range(event[2], 0.02, 2),
          volume: range(event[3], 0, 1, 0.5),
          wave,
        })
      } else throw Error('Use sound or tone for audio events.')
    }
  }
  return { notes, music: loop == null || loop === '' ? undefined : get(loop) }
}

// Audio is opt-in for each play session. All voices are owned by the host.
// No microphone, remote sources or unbounded scheduling by the guest.
export function gameAudio(sounds: SoundAsset[] = []) {
  const bank = new Map(sounds.map((s) => [s.key, s]))
  const buffers = new Map<string, AudioBuffer>()
  const voices = new Set<AudioScheduledSourceNode>()
  let context: AudioContext | undefined,
    master: GainNode | undefined,
    recorder: MediaStreamAudioDestinationNode | undefined
  let active = false,
    paused = false,
    closed = false
  let music: AudioBufferSourceNode | undefined, musicKey: string | undefined, loop: SoundAsset | undefined
  let at = 0,
    allowance = 8
  function stopMusic() {
    music?.stop()
    music = undefined
    musicKey = undefined
  }
  function clear() {
    stopMusic()
    for (const v of voices) v.stop()
    voices.clear()
    allowance = 8
  }
  function buffer(sound: SoundAsset) {
    const prev = buffers.get(sound.key)
    if (prev) return prev
    const pcm = soundData(sound.audio)
    const audio = context!.createBuffer(1, (pcm.byteLength - 44) / 2, soundRate)
    const data = audio.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = pcm.getInt16(44 + i * 2, true) / 32768
    buffers.set(sound.key, audio)
    return audio
  }
  function clip(sound: SoundAsset, rate: number) {
    const source = context!.createBufferSource()
    source.buffer = buffer(sound)
    source.playbackRate.value = rate
    return source
  }
  function attach(source: AudioScheduledSourceNode, gain: GainNode) {
    source.connect(gain)
    gain.connect(master!)
    source.onended = () => {
      source.disconnect()
      gain.disconnect()
      voices.delete(source)
    }
  }
  function sync() {
    if (!active || paused || !context || loop?.key === musicKey) return
    stopMusic()
    if (!loop) return
    music = clip(loop, 1)
    music.loop = true
    musicKey = loop.key
    const gain = context.createGain()
    gain.gain.value = loop.gain * 0.65
    attach(music, gain)
    music.start()
  }
  function play(note: Note, ctx: AudioContext) {
    const now = ctx.currentTime
    allowance = Math.min(8, allowance + Math.max(0, now - at) * 20)
    at = now
    if (voices.size >= 12 || allowance < 1 || note.volume === 0) return
    allowance--
    const gain = ctx.createGain()
    const source = note.kind === 'tone' ? ctx.createOscillator() : clip(note.sound, note.rate)
    const end = note.kind === 'tone' ? now + note.duration : now + buffer(note.sound).duration / note.rate
    const peak = note.volume * (note.kind === 'tone' ? 0.62 : note.sound.gain)
    const span = Math.min(0.005, (end - now) * 0.25)
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(peak, now + span)
    gain.gain.setValueAtTime(peak, end - Math.min((end - now) * 0.4, note.kind === 'tone' ? 0.09 : 0.012))
    gain.gain.linearRampToValueAtTime(0, end)
    if (note.kind === 'tone') {
      const tone = source as OscillatorNode
      tone.frequency.value = note.hz
      tone.type = note.wave
    }
    attach(source, gain)
    voices.add(source)
    source.start(now)
    source.stop(end)
  }
  let transitions = Promise.resolve()
  function update() {
    if (!context || closed) return
    const ctx = context
    const running = () => active && !paused && !document.hidden && !closed
    // Resume and suspend resolve asynchronously. Serializing transitions
    // prevents a late resume from winning after a rapid pause or mute.
    if (master) master.gain.value = running() ? 0.24 : 0
    transitions = transitions
      .then(async () => {
        if (closed) return
        if (running()) {
          if (ctx.state !== 'running') await ctx.resume()
        } else if (ctx.state !== 'suspended') await ctx.suspend()
      })
      .catch(() => {})
    if (running()) sync()
  }
  document.addEventListener('visibilitychange', update)
  return {
    frame(audio: unknown, key: unknown, won: boolean) {
      const data = audioFrame(bank, audio, key)
      loop = won ? undefined : data.music
      if (!context || !active || paused || document.hidden) return
      sync()
      for (const note of data.notes) play(note, context)
    },
    async enable(value: boolean) {
      if (closed) return false
      if (!value) {
        active = false
        clear()
        update()
        await transitions
        return false
      }
      if (!context) {
        context = new AudioContext()
        master = context.createGain()
        master.gain.value = 0.24
        const limiter = context.createDynamicsCompressor()
        limiter.threshold.value = -10
        limiter.ratio.value = 12
        master.connect(limiter)
        limiter.connect(context.destination)
        if (context.createMediaStreamDestination) {
          recorder = context.createMediaStreamDestination()
          limiter.connect(recorder)
        }
      }
      await transitions
      if (!paused && !document.hidden && !closed) await context.resume()
      if (closed) return false
      active = true
      update()
      return true
    },
    recording() {
      return active ? recorder?.stream.getAudioTracks()[0]?.clone() : undefined
    },
    pause(value: boolean) {
      paused = value
      update()
    },
    reset() {
      clear()
      loop = undefined
    },
    close() {
      closed = true
      document.removeEventListener('visibilitychange', update)
      clear()
      buffers.clear()
      recorder?.stream.getTracks().forEach((t) => t.stop())
      void context?.close().catch(() => {})
    },
  }
}

import { encodeSound, maxSeconds, soundRate } from '../engine/cartridge/media.ts'

// Inspect metadata before decoding compressed audio. Close every object URL
// even when a decoder is missing, the file is corrupt or the load times out.
async function duration(file: File) {
  const clip = new Audio()
  const url = URL.createObjectURL(file)
  let timer: number | undefined
  try {
    return await new Promise<number>((resolve, reject) => {
      const fail = () => reject(Error('Unable to read the sound. Try a PCM WAV file.'))
      clip.preload = 'metadata'
      clip.onloadedmetadata = () => resolve(clip.duration)
      clip.onerror = fail
      timer = window.setTimeout(fail, 5000)
      clip.src = url
    })
  } finally {
    window.clearTimeout(timer)
    clip.onerror = clip.onloadedmetadata = null
    clip.removeAttribute('src')
    clip.load()
    URL.revokeObjectURL(url)
  }
}
export async function importSound(file: File) {
  if (!/\.(wav|mp3|ogg)$/i.test(file.name) || file.size > 8 * 1024 * 1024)
    throw Error('Choose a WAV, MP3 or OGG file up to 8 MB.')
  const time = await duration(file)
  if (!Number.isFinite(time) || time <= 0 || time > maxSeconds + 0.05)
    throw Error('Choose a clip up to ' + maxSeconds + ' seconds long.')
  const ctx = new OfflineAudioContext(1, 1, soundRate)
  const decoded = await ctx.decodeAudioData(await file.arrayBuffer()).catch(() => {
    throw Error('Could not decode this clip. Try a PCM WAV file.')
  })
  if (decoded.duration > maxSeconds + 0.05) throw Error('Choose a clip up to ' + maxSeconds + ' seconds long.')
  const output = new Float32Array(Math.min(decoded.length, maxSeconds * soundRate))
  for (let i = 0; i < decoded.numberOfChannels; i++) {
    const data = decoded.getChannelData(i)
    for (let j = 0; j < output.length; j++) output[j] += data[j] / decoded.numberOfChannels
  }
  return encodeSound(output)
}

import type { Beat } from './types'

// Keep the step numbers even when some steps only have text. Only the
// checked, flattened storyboard frames leave the browser with a request.
export async function missionSheet(steps: Beat[]) {
  const frames = steps.flatMap((beat, index) => (beat.image ? [{ beat, index }] : []))
  if (!frames.length) return
  const sheet = document.createElement('canvas')
  const cols = Math.ceil(Math.sqrt(frames.length))
  const w = Math.floor(1536 / Math.max(2, cols))
  const h = Math.round((w * 9) / 16)
  sheet.width = cols * w
  sheet.height = h * Math.ceil(frames.length / cols)
  const ctx = sheet.getContext('2d')
  if (!ctx) throw Error('Could not create a reference sheet.')
  ctx.fillStyle = '#181c22'
  ctx.fillRect(0, 0, sheet.width, sheet.height)
  for (const [slot, { beat, index }] of frames.entries()) {
    const source = new Image()
    const url = new URL(beat.image, location.href)
    if (url.protocol !== 'data:' && (url.protocol !== location.protocol || url.origin !== location.origin))
      throw Error('Use local frames for the reference sheet.')
    source.src = url.href
    await source.decode()
    const scale = Math.min((w - 4) / source.naturalWidth, (h - 4) / source.naturalHeight)
    const width = source.naturalWidth * scale,
      height = source.naturalHeight * scale
    const x = (slot % cols) * w,
      y = Math.floor(slot / cols) * h
    ctx.drawImage(source, x + (w - width) / 2, y + (h - height) / 2, width, height)
    ctx.fillStyle = '#17191f'
    ctx.beginPath()
    ctx.arc(x + 28, y + 28, 19, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'white'
    ctx.font = 'bold 20px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(index + 1), x + 28, y + 29)
    source.src = ''
  }
  return sheet.toDataURL('image/webp', 0.9)
}

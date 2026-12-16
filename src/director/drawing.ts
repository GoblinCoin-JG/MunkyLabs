import type { Mark } from './types'

export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

type Photo = HTMLCanvasElement | HTMLVideoElement | HTMLImageElement

export function drawPhoto(canvas: HTMLCanvasElement, source: Photo, marks: Mark[] = []) {
  const [w, h] =
    source instanceof HTMLVideoElement
      ? [source.videoWidth, source.videoHeight]
      : source instanceof HTMLImageElement
        ? [source.naturalWidth, source.naturalHeight]
        : [source.width, source.height]
  if (!w || !h) throw Error('This image is not available. Try another frame.')
  const scale = Math.min(1, 1280 / Math.max(w, h))
  const cw = Math.max(1, Math.round(w * scale)),
    ch = Math.max(1, Math.round(h * scale))
  if (canvas.width !== cw) canvas.width = cw
  if (canvas.height !== ch) canvas.height = ch
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, cw, ch)
  ctx.drawImage(source, 0, 0, cw, ch)
  for (const mark of marks) drawMark(ctx, mark)
}

export function capture(photo: Photo) {
  const buffer = document.createElement('canvas')
  drawPhoto(buffer, photo)
  return buffer.toDataURL('image/webp', 0.9)
}

function drawMark(ctx: CanvasRenderingContext2D, { kind, color, points }: Mark) {
  const { width: w, height: h } = ctx.canvas
  const x = points[0] * w,
    y = points[1] * h
  const x2 = points[points.length - 2] * w,
    y2 = points[points.length - 1] * h
  const dx = x2 - x,
    dy = y2 - y
  const size = Math.max(2, Math.max(w, h) / 255)
  ctx.save()
  ctx.lineWidth = size
  ctx.lineJoin = ctx.lineCap = 'round'
  ctx.strokeStyle = ctx.fillStyle = color
  ctx.shadowColor = '#0006'
  ctx.shadowBlur = size * 0.6
  ctx.shadowOffsetY = size * 0.25
  ctx.beginPath()
  if (kind === 'box') {
    ctx.rect(x, y, dx, dy)
  } else if (kind === 'circle') {
    ctx.ellipse(x + dx / 2, y + dy / 2, Math.abs(dx / 2), Math.abs(dy / 2), 0, 0, Math.PI * 2)
  } else if (kind === 'arrow') {
    const angle = Math.atan2(dy, dx)
    const length = Math.min(size * 6, Math.hypot(dx, dy) * 0.45)
    ctx.moveTo(x, y)
    ctx.lineTo(x2, y2)
    for (const side of [angle - 0.48, angle + 0.48]) {
      ctx.moveTo(x2, y2)
      ctx.lineTo(x2 - length * Math.cos(side), y2 - length * Math.sin(side))
    }
  } else {
    ctx.moveTo(x, y)
    if (points.length === 2) ctx.lineTo(x + 0.01, y + 0.01)
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i] * w, points[i + 1] * h)
  }
  ctx.stroke()
  ctx.restore()
}

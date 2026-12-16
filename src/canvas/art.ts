import type { Card } from '../types'
import { attachment } from '../ai'
import { cardTitle } from './paths'

// Positions use the same normalized 416 × 488 illustration panel in both
// previews. Only original picture cards and drawings need bitmap files.
export async function storyImages(cards: Card[], signal: AbortSignal) {
  const saved = new Map<string, string>()
  const seen = new Map<string, string>()
  for (const card of cards) {
    if (!card.image && card.kind !== 'drawing') continue
    signal.throwIfAborted()
    const key = card.image || card.id
    const previous = seen.get(key)
    if (previous) {
      saved.set(card.id, previous)
      continue
    }
    if (seen.size >= 8) throw Error('The game can use eight illustrations. Hide a branch or try the text version.')
    const canvas = document.createElement('canvas')
    canvas.width = 832
    canvas.height = 976
    const g = canvas.getContext('2d')!
    if (card.image) {
      const picture = new Image()
      try {
        picture.src = card.image.startsWith('data:image/') ? card.image : await attachment(card.image, signal)
        await picture.decode()
      } catch {
        throw Error('Could not open the image on “' + cardTitle(card) + '”. Try the text version.')
      }
      const f = Math.min(canvas.width / picture.naturalWidth, canvas.height / picture.naturalHeight)
      const w = picture.naturalWidth * f,
        h = picture.naturalHeight * f
      g.drawImage(picture, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
    } else {
      g.fillStyle = '#fffdf3'
      g.fillRect(0, 0, 832, 976)
      g.beginPath()
      g.lineWidth = 6
      g.lineJoin = 'round'
      g.strokeStyle = card.color || '#203148'
      for (const xy of card.text?.split(' ') || []) {
        const [x, y] = xy.split(',').map(Number)
        if (Number.isFinite(x) && Number.isFinite(y)) g.lineTo(x * 0.832, y * 0.976)
      }
      g.stroke()
    }
    const data = canvas.toDataURL('image/webp', 0.9)
    seen.set(key, data)
    saved.set(card.id, data)
  }
  return saved
}

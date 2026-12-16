import { useLayoutEffect, useRef, useState } from 'react'
import type { Card } from '../types'

// Measure the rendered type in board coordinates. Changing zoom should never
// resize a card, alter link positions or create a project history entry.
export function NoteText({ card, read }: { card: Card; read: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const [more, show] = useState(false)
  const [lines, limit] = useState(0)
  useLayoutEffect(() => {
    const node = root.current!
    const words = node.querySelector('span')!
    const heading = node.previousElementSibling as HTMLElement
    let disposed = false
    const measure = () => {
      if (disposed || !node.clientWidth) return
      // Reserve a line of text and the reader control before giving the
      // title another line. Use unscaled layout metrics at every zoom.
      const headingLine = parseFloat(getComputedStyle(heading).lineHeight)
      const capacity = node.clientHeight + heading.clientHeight
      const desired = Math.floor((capacity - (card.text ? 58 : 30)) / headingLine)
      heading.style.webkitLineClamp = String(Math.max(1, Math.min(card.text ? 3 : 5, desired || 1)))
      // A handwritten glyph can extend below its line box. A truncated
      // heading has at least one more complete line, not just a descender.
      const titleCut =
        heading.scrollHeight - heading.clientHeight > headingLine / 2 ||
        heading.scrollWidth > heading.clientWidth + 1
      const available = node.clientHeight
      const sizes = card.toolIdea ? [13] : card.kind === 'text' ? [21, 19, 17, 15] : [26, 24, 22, 20, 18]
      words.style.display = 'block'
      words.style.webkitLineClamp = 'unset'
      for (const size of sizes) {
        words.style.fontSize = size + 'px'
        if (words.scrollHeight <= available) break
      }
      const cut = words.scrollHeight > available || titleCut
      const line = parseFloat(getComputedStyle(words).lineHeight)
      const count = cut ? Math.max(0, Math.floor((available - 32) / line)) : 0
      if (cut && count > 0) {
        words.style.display = '-webkit-box'
        words.style.webkitLineClamp = String(count)
      }
      show(cut)
      limit(count)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    observer.observe(node.parentElement!)
    measure()
    void document.fonts.ready.then(measure)
    return () => {
      disposed = true
      observer.disconnect()
    }
  }, [card.text, card.title, card.kind, card.toolIdea])
  return (
    <div className="bc-content" ref={root}>
      <span className={more && !lines ? 'bc-hidden-words' : undefined}>{card.text}</span>
      {more && (
        <button
          type="button"
          className="bc-read"
          aria-label={'Read full note · ' + (card.title || 'Untitled')}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={read}
        >
          Read more
        </button>
      )}
    </div>
  )
}

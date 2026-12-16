import { useState } from 'react'
import { Crosshair, RotateCcw } from 'lucide-react'
import { asset } from '../assets'
import type { FocusPoint } from '../engine/presentation'

const center = { x: 50, y: 50 }
const clamp = (n: number) => Math.round(Math.min(100, Math.max(0, n)))
export function FocusPicker({
  picture,
  point = center,
  change,
}: {
  picture: string
  point?: FocusPoint
  change: (value?: FocusPoint) => void
}) {
  const [open, expand] = useState(false)
  function pick(x: number, y: number) {
    const next = { x: clamp(x), y: clamp(y) }
    change(next.x === 50 && next.y === 50 ? undefined : next)
  }
  return (
    <div className="ml-framing">
      <button type="button" className="ml-link" aria-expanded={open} onClick={() => expand(!open)}>
        <Crosshair size={15} />
        {open ? 'Done framing' : 'Set picture focus'}
      </button>
      {open && (
        <div className="ml-focus">
          <small>
            Choose the part to keep in view when the picture is cropped. Tap the picture or use the arrow keys.
          </small>
          <button
            type="button"
            className="ml-focus-target"
            aria-label={'Picture focus at ' + point.x + '% across, ' + point.y + '% down'}
            onKeyDown={(e) => {
              if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(e.key)) return
              e.preventDefault()
              if (e.key === 'Home') return change()
              const step = e.shiftKey ? 10 : 1
              pick(
                point.x + step * (Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')),
                point.y + step * (Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')),
              )
            }}
            onClick={(e) => {
              if (!e.detail) return
              const box = e.currentTarget.getBoundingClientRect()
              pick(((e.clientX - box.left) / box.width) * 100, ((e.clientY - box.top) / box.height) * 100)
            }}
          >
            <img src={asset(picture)} alt="" draggable={false} />
            <i style={{ left: point.x + '%', top: point.y + '%' }} />
          </button>
          <div>
            <small>
              {point.x}% across · {point.y}% down
            </small>
            <button type="button" className="ml-link" onClick={() => change()}>
              <RotateCcw size={13} />
              Center
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

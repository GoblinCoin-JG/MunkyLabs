import { useState } from 'react'
import type { Card, Project, Link } from '../types'
import { colorOf } from './game'
import { caption, cardTitle, type StoryMap } from './paths'
import './paths.css'
export function Panel({
  c,
  project,
  map,
  visited,
  placing,
  go,
  place,
  images,
}: {
  c: Card
  project: Project
  map: StoryMap
  visited?: Set<string>
  placing?: string
  go: (l: Link) => void
  place: (x: number, y: number) => void
  images: boolean
}) {
  const [failed, fail] = useState(false)
  const hue = colorOf(c, project)
  const ix = map.scenes.findIndex((n) => n.id === c.id)
  return (
    <div
      className={'cp-picture' + (placing ? ' cp-point' : '')}
      onClick={(e) => {
        if (!placing) return
        const b = e.currentTarget.getBoundingClientRect()
        place(
          Math.max(0, Math.min(100, Math.round(((e.clientX - b.left) * 100) / b.width))),
          Math.max(0, Math.min(100, Math.round(((e.clientY - b.top) * 100) / b.height))),
        )
      }}
    >
      {images && c.image && !failed ? (
        <img alt={cardTitle(c)} src={c.image} onError={() => fail(true)} />
      ) : images && c.kind === 'drawing' ? (
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="cp-drawing">
          <polyline
            points={c.text}
            fill="none"
            stroke={c.color || '#333333'}
            strokeWidth={9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <>
          <svg viewBox="0 0 416 488" aria-hidden>
            <circle cx="202" cy="182" r="123" fill={hue + '14'} />
            <circle cx="202" cy="182" r="96" fill={hue + '24'} />
            <circle cx="202" cy="182" r="74" fill={hue} />
            {Array.from({ length: 23 }, (_, i) => (
              <circle
                key={i}
                cx={29 + ((i * 431) % 351)}
                cy={28 + ((i * 353) % 314)}
                r={1 + (i % 3)}
                fill="#ffffff80"
              />
            ))}
            <path d="M0 295 Q82 257 210 313 T416 287 V488H0Z" fill="#30546c" />
            <path d="M0 357 Q107 294 207 354 T416 345 V488H0Z" fill="#213d54" />
            <path d="M0 393 Q98 449 271 406 T416 402 V488H0Z" fill="#142a40" />
          </svg>
          {failed && <small>Image unavailable</small>}
          {ix >= 0 && (
            <b>
              {String(ix + 1).padStart(2, '0')} / {String(map.scenes.length).padStart(2, '0')}
            </b>
          )}
        </>
      )}
      {map.choices(c.id).map(
        (l, n) =>
          l.pin && (
            <button
              key={l.id}
              type="button"
              className="cp-marker"
              style={{ left: l.pin.x + '%', top: l.pin.y + '%' }}
              aria-label={'Marker ' + (n + 1) + ' · ' + caption(l, map.byId.get(l.to))}
              aria-pressed={placing === l.id}
              disabled={!!visited && !!l.requires && !visited.has(l.requires)}
              onClick={(e) => {
                if (!placing) {
                  e.stopPropagation()
                  go(l)
                }
              }}
            >
              {n + 1}
            </button>
          ),
      )}
    </div>
  )
}

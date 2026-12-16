import { asset } from '../assets'
import { useId, useMemo } from 'react'
import { scenery, type Scenery } from './scenes'
import { objectPosition, type FocusPoint } from '../engine/presentation'
import './identity.css'

type Identity = { accent?: string; backdrop?: Scenery; coverFocus?: FocusPoint }
export function Signature({ name, cover, identity }: { name: string; cover?: string; identity?: Identity }) {
  const { accent, backdrop, coverFocus } = identity || {}
  const design = useMemo(
    () => (cover ? undefined : scenery(name, backdrop, accent)),
    [name, cover, backdrop, accent],
  )
  const id = useId()
  return (
    <div className={'ml-signature' + (cover ? ' has-cover' : '')} aria-hidden="true">
      {cover ? (
        <img src={asset(cover)} alt="" style={{ objectPosition: objectPosition(coverFocus) }} />
      ) : (
        design && (
          <svg viewBox="0 0 960 540" preserveAspectRatio="xMidYMid slice">
            <defs>
              <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="144" y1="0" x2="787" y2="513">
                {design.sky.map((color, i) => (
                  <stop key={i} offset={[0, 0.72, 1][i]} stopColor={color} />
                ))}
              </linearGradient>
            </defs>
            <rect width="960" height="540" fill={'url(#' + id + ')'} />
            {design.pieces.map((piece, i) => (
              <path key={i} {...piece} />
            ))}
          </svg>
        )
      )}
    </div>
  )
}

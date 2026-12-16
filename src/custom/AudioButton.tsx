import { useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import type { RefObject } from 'react'
import type { CartridgeController } from '../engine/cartridge'
import { Icon } from '../ui'

export function AudioButton({
  engine,
  canvas,
  disabled,
}: {
  engine: RefObject<CartridgeController | undefined | null>
  canvas: RefObject<HTMLCanvasElement | null>
  disabled?: boolean
}) {
  const [enabled, set] = useState(false)
  const [pending, wait] = useState(false)
  const [issue, error] = useState(false)
  async function toggle() {
    const player = engine.current
    if (!player || pending) return
    error(false)
    wait(true)
    try {
      set(await player.enableAudio(!enabled))
      canvas.current?.focus({ preventScroll: true })
    } catch {
      error(true)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <Icon
        title={enabled ? 'Mute game audio' : 'Enable game audio'}
        disabled={disabled || pending}
        onClick={() => void toggle()}
      >
        {enabled ? <Volume2 /> : <VolumeX />}
      </Icon>
      {issue && <small role="alert">Audio unavailable</small>}
    </>
  )
}

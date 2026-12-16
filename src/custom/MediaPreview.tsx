import { useRef, useState, useMemo, useEffect } from 'react'
import { RotateCcw } from 'lucide-react'
import { startScene } from '../engine/cartridge/sceneGL'
import { readWorld } from '../engine/cartridge/scene'
import { modelBank, seconds, soundData, type ModelAsset, type SoundAsset } from '../engine/cartridge/media'
import { Icon } from '../ui'

export function ModelPreview({ item }: { item: ModelAsset }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [error, report] = useState('')
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null)
  const initial = { yaw: 0.42, pitch: -0.15 }
  const [rotation, set] = useState(initial)
  const scene = useRef<ReturnType<typeof startScene> | undefined>(undefined)
  const geometry = useMemo(() => modelBank([item]), [item.key, item.geometry])
  useEffect(() => {
    try {
      scene.current = startScene(geometry)
      report('')
    } catch (reason) {
      report(reason instanceof Error ? reason.message : 'Could not show this model.')
    }
    return () => {
      scene.current?.destroy()
      scene.current = undefined
    }
  }, [geometry])
  useEffect(() => {
    const g = ref.current?.getContext('2d')
    if (!g || !scene.current) return
    const sky = g.createLinearGradient(0, 0, 0, 540)
    sky.addColorStop(0, '#172c42')
    sky.addColorStop(1, '#39556a')
    g.fillStyle = sky
    g.fillRect(0, 0, 960, 540)
    g.strokeStyle = '#ffffff20'
    for (let i = 0; i < 960; i += 60) {
      g.beginPath()
      g.moveTo(i, 0)
      g.lineTo(i, 540)
      g.stroke()
    }
    for (let i = 0; i < 540; i += 60) {
      g.beginPath()
      g.moveTo(0, i)
      g.lineTo(960, i)
      g.stroke()
    }
    const world = readWorld(
      [
        ['camera', 0, 0, 3, 0, 0, 0, 47],
        ['sun', -0.55, 0.8, 0.65, 0.5],
        ['mesh', item.key, 0, 0, 0, 1.8, rotation.yaw, rotation.pitch],
      ],
      geometry,
    )!
    world.objects[0].color = item.color
    try {
      scene.current.draw(world, g)
    } catch {
      report('The preview was interrupted. Reopen it to try again.')
    }
  }, [rotation, geometry, item.key, item.color])
  const rotate = (yaw: number, pitch: number) =>
    set({ yaw, pitch: Math.min(Math.PI / 2, Math.max(-Math.PI / 2, pitch)) })
  const count = geometry.get(item.key)!.points.length / 9
  return (
    <>
      <canvas
        width="960"
        height="540"
        className="cm-model"
        tabIndex={0}
        ref={ref}
        aria-label="Model preview. Drag or use arrow keys to rotate."
        onPointerDown={(e) => {
          drag.current = { ...rotation, x: e.clientX, y: e.clientY }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const a = drag.current
          if (a) rotate(a.yaw + (e.clientX - a.x) / 65, a.pitch + (e.clientY - a.y) / 65)
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
        onKeyDown={(e) => {
          if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
          e.preventDefault()
          rotate(
            rotation.yaw + (e.key === 'ArrowRight' ? 0.15 : e.key === 'ArrowLeft' ? -0.15 : 0),
            rotation.pitch + (e.key === 'ArrowDown' ? 0.15 : e.key === 'ArrowUp' ? -0.15 : 0),
          )
        }}
      />
      {error && <small role="alert">{error}</small>}
      <div className="cm-line">
        <small>
          {count.toLocaleString()} {count === 1 ? 'triangle' : 'triangles'} · Drag to rotate
        </small>
        <Icon title="Reset model view" onClick={() => set(initial)}>
          <RotateCcw />
        </Icon>
      </div>
    </>
  )
}

function peaks(audio: string) {
  const d = soundData(audio)
  const length = (d.byteLength - 44) / 2
  return Array.from({ length: 96 }, (_, i) => {
    let peak = 0
    for (let j = Math.floor((length * i) / 96); j < (length * (i + 1)) / 96; j++)
      peak = Math.max(peak, Math.abs(d.getInt16(44 + j * 2, true)))
    return Math.max(1, peak / 350)
  })
}
export function SoundPreview({ item }: { item: SoundAsset }) {
  const ref = useRef<HTMLAudioElement>(null)
  const values = useMemo(() => peaks(item.audio), [item.audio])
  const [at, set] = useState(0)
  const length = seconds(item.audio)
  useEffect(() => {
    if (ref.current) ref.current.volume = item.gain
  }, [item.gain, item.audio])
  return (
    <>
      <svg className="cm-wave" aria-label="Sound waveform" viewBox="0 0 384 100" role="img">
        {values.map((h, i) => (
          <rect
            key={i}
            x={i * 4}
            y={50 - h / 2}
            width={3}
            height={h}
            rx={1.5}
            fill={at / length > i / 96 ? '#ffe5a7' : '#85e1d2'}
          />
        ))}
      </svg>
      <audio
        ref={ref}
        controls
        preload="metadata"
        aria-label="Listen to clip"
        src={item.audio}
        onLoadedMetadata={() => set(0)}
        onTimeUpdate={(e) => set(e.currentTarget.currentTime)}
      />
      <small>{length.toFixed(2)} seconds · Mono · 24 kHz</small>
    </>
  )
}

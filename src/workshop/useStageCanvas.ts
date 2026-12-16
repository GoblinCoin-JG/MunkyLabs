import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Sprite } from '../engine/cartridge/sheets'
import { drawStage, radians } from '../engine/cartridge/stage'
import { loadSprites, closeSprites } from '../engine/cartridge/assets'
import type { StageItem } from '../engine/cartridge/systems'
import type { Build } from './systems'

function outline(g: CanvasRenderingContext2D, item: StageItem, scale: number, handles: boolean) {
  const { x, y, width, height, rotation } = item
  const w = width / 2,
    h = height / 2
  g.save()
  g.translate(x, y)
  g.rotate(radians(rotation))
  const radius = 5 * scale,
    distance = 26 * scale
  g.beginPath()
  g.rect(-w, -h, width, height)
  if (handles) {
    g.moveTo(0, -h)
    g.lineTo(0, -h - distance)
  }
  g.strokeStyle = '#153e63'
  g.lineWidth = 3.4 * scale
  g.stroke()
  g.lineWidth = 1.7 * scale
  g.strokeStyle = '#a5edff'
  g.stroke()
  g.beginPath()
  if (!handles) {
    g.restore()
    return
  }
  g.arc(0, -h - distance, radius, 0, Math.PI * 2)
  g.rect(w - radius, h - radius, 2 * radius, 2 * radius)
  g.fillStyle = '#fff'
  g.fill()
  g.lineWidth = 2 * scale
  g.strokeStyle = '#09567a'
  g.stroke()
  g.restore()
}
export function useStageCanvas(
  art: Build['assets'],
  key: string,
  rows: StageItem[],
  selected: StageItem[],
  step: number,
  clean: boolean,
  dark: boolean,
  atTime?: number,
) {
  const surface = useRef<HTMLCanvasElement>(null)
  const [problem, fail] = useState('')
  const [sprites, loaded] = useState<Map<string, Sprite>>()
  useEffect(() => {
    let done = false
    let data: Map<string, Sprite> | undefined
    loaded(undefined)
    fail('')
    void loadSprites(art).then(
      (images) => {
        if (done) closeSprites(images)
        else {
          data = images
          loaded(images)
        }
      },
      (e) => {
        if (!done) fail((e as Error).message)
      },
    )
    return () => {
      done = true
      if (data) closeSprites(data)
    }
  }, [art])
  useLayoutEffect(() => {
    const canvas = surface.current
    if (!canvas || !sprites) return
    const context = canvas.getContext('2d')
    if (!context) {
      fail('The 2D layout needs a canvas.')
      return
    }
    const start = performance.now()
    const moving = atTime === undefined && clean && rows.some((row) => sprites.get(row.shape)?.sheet)
    function paint(g: CanvasRenderingContext2D, images: Map<string, Sprite>) {
      const scale = 960 / Math.max(195, g.canvas.clientWidth)
      g.fillStyle = dark ? '#172938' : '#eef2f6'
      g.fillRect(0, 0, 960, 540)
      try {
        drawStage(
          g,
          key,
          rows,
          images,
          32 * 960 * 540,
          [],
          undefined,
          atTime ?? (moving ? (performance.now() - start) / 1000 : 0),
        )
        if (!clean) {
          if (step > 1) {
            g.fillStyle = dark ? '#d6f7ff60' : '#3651686b'
            for (let x = step; x < 960; x += step)
              for (let y = step; y < 540; y += step) g.fillRect(x - 1, y - 1, 2, 2)
          }
          for (const item of selected) outline(g, item, scale, selected.length === 1)
        }
        fail('')
      } catch (e) {
        fail((e as Error).message)
      }
    }
    const draw = () => paint(context, sprites)
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    const timer = moving ? window.setInterval(draw, 1000 / 30) : undefined
    return () => {
      observer.disconnect()
      window.clearInterval(timer)
    }
  }, [sprites, rows, key, selected, step, clean, dark, atTime])
  return { surface, problem, sprites }
}

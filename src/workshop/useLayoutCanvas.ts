import { useLayoutEffect, useState, useRef } from 'react'
import { readWorld, type World } from '../engine/cartridge/scene'
import { startScene } from '../engine/cartridge/sceneGL'
import type { ModelBank } from '../engine/cartridge/media'
import type { Row } from '../engine/cartridge/systems'
import { cameraOf, drawGrid, selection, type Lens } from './spatial'

export function useLayoutCanvas(
  key: string,
  rows: Row[],
  geometry: ModelBank,
  lens: Lens,
  selected: ReadonlySet<string>,
) {
  const [error, setError] = useState('')
  const surface = useRef<HTMLCanvasElement>(null)
  const renderer = useRef<ReturnType<typeof startScene> | undefined>(undefined)
  const current = useRef<World | undefined>(undefined)

  useLayoutEffect(() => {
    try {
      renderer.current = startScene(geometry)
    } catch (e) {
      setError((e as Error).message)
    }
    return () => {
      renderer.current?.destroy()
      renderer.current = undefined
      current.current = undefined
    }
  }, [geometry])
  useLayoutEffect(() => {
    if (!renderer.current) return
    try {
      const camera = cameraOf(lens)
      const world = readWorld(
        [
          ['camera', ...camera.eye, ...camera.target, camera.fov],
          ['sun', -0.4, 1, 0.5, 0.55],
          ['layout', key],
        ],
        geometry,
        new Map([[key, rows]]),
      )!
      const g = surface.current!.getContext('2d')!
      drawGrid(g, world.camera, lens)
      renderer.current.draw(world, g)
      for (const item of world.objects) if (selected.has(item.id)) selection(g, world.camera, item)
      current.current = world
      setError('')
    } catch (e) {
      current.current = undefined
      setError((e as Error).message)
    }
  }, [lens, geometry, rows, selected, key])

  return { surface, current, error }
}

import { useRef, useLayoutEffect, useState, type PointerEvent } from 'react'
import { PaintBucket, Paintbrush, Check } from 'lucide-react'
import type { Tile } from '../engine/cartridge/systems'

export function paintBoard(rows: string[], x: number, y: number, tile: string, fill: boolean) {
  const initial = rows[y]?.[x]
  if (initial === undefined || tile === initial) return rows
  const board = rows.map((s) => [...s]),
    pending = [[x, y]]
  while (pending.length) {
    const [i, j] = pending.pop()!
    if (board[j]?.[i] !== initial) continue
    board[j][i] = tile
    if (fill) pending.push([i - 1, j], [i + 1, j], [i, j + 1], [i, j - 1])
  }
  return board.map((row) => row.join(''))
}

export function TileEditor({
  tiles,
  jump,
  rows,
  change,
}: {
  tiles: Tile[]
  jump?: { id: string }
  rows: string[]
  change: (rows: string[], group?: number) => void
}) {
  const [brush, pick] = useState(tiles[0].key)
  const [fill, bucket] = useState(false)
  const [focus, select] = useState(0)
  const drawing = useRef<{ group: number; board: string[]; id: number; previous?: [number, number] } | undefined>(
    undefined,
  )
  const width = rows[0].length
  const board = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const parts = jump?.id.match(/^cell\/(\d+)\/(\d+)$/)
    if (!parts) return
    const y = Number(parts[1]),
      x = Number(parts[2])
    if (!rows[y]?.[x]) return
    const cell = board.current?.children.item(y * width + x)
    if (cell instanceof HTMLButtonElement) {
      cell.scrollIntoView({ block: 'center', inline: 'nearest' })
      cell.focus({ preventScroll: true })
    }
  }, [jump])
  const palette = new Map(tiles.map((t) => [t.key, t]))
  const selected = palette.get(brush) || tiles[0]
  function paint(e: PointerEvent<HTMLDivElement>) {
    const stroke = drawing.current
    if (!stroke || stroke.id !== e.pointerId) return
    const rect = e.currentTarget.getBoundingClientRect()
    const x = Math.floor(((e.clientX - rect.left) * width) / rect.width),
      y = Math.floor(((e.clientY - rect.top) * rows.length) / rect.height)
    if (!rows[y]?.[x]) return
    const [oldX, oldY] = stroke.previous || [x, y]
    const steps = Math.max(1, Math.abs(x - oldX), Math.abs(y - oldY))
    let board = stroke.board
    for (let i = 1; i <= steps; i++)
      board = paintBoard(
        board,
        Math.round(oldX + ((x - oldX) * i) / steps),
        Math.round(oldY + ((y - oldY) * i) / steps),
        selected.key,
        fill,
      )
    stroke.previous = [x, y]
    if (board !== stroke.board) {
      stroke.board = board
      change(board, stroke.group)
    }
    if (fill) drawing.current = undefined
  }
  return (
    <div className="gs-tiles">
      <div className="gs-actions" role="group" aria-label="Tile tools">
        <button type="button" className="ml-btn" aria-pressed={!fill} onClick={() => bucket(false)}>
          <Paintbrush /> Brush
        </button>
        <button type="button" className="ml-btn" aria-pressed={fill} onClick={() => bucket(true)}>
          <PaintBucket /> Fill
        </button>
        <small>
          {width} × {rows.length} · {selected.label}
        </small>
      </div>
      <div className="gs-tile-body">
        <div className="gs-board-wrap">
          <div
            ref={board}
            className="gs-board"
            role="group"
            aria-label="Tile canvas"
            style={{
              gridTemplateColumns: 'repeat(' + width + ',1fr)',
              width: 'clamp(' + width * 22 + 'px,100%,' + width * 68 + 'px)',
            }}
            onPointerDown={(e) => {
              if (e.button !== 0 || !e.isPrimary) return
              e.currentTarget.setPointerCapture(e.pointerId)
              drawing.current = { group: e.timeStamp, board: rows, id: e.pointerId }
              paint(e)
            }}
            onPointerMove={paint}
            onLostPointerCapture={() => (drawing.current = undefined)}
            onPointerUp={() => (drawing.current = undefined)}
            onPointerCancel={() => (drawing.current = undefined)}
          >
            {rows.map((line, y) =>
              [...line].map((key, x) => {
                const index = y * width + x
                const tile = palette.get(key)!
                return (
                  <button
                    key={index}
                    aria-label={tile.label + ' at column ' + (x + 1) + ', row ' + (y + 1)}
                    title={tile.label}
                    style={{ backgroundColor: tile.color }}
                    tabIndex={index === focus ? 0 : -1}
                    type="button"
                    onFocus={() => select(index)}
                    onClick={(e) => {
                      if (e.detail === 0) change(paintBoard(rows, x, y, selected.key, fill))
                    }}
                    onKeyDown={(e) => {
                      const next = (
                        {
                          ArrowLeft: x === 0 ? index : index - 1,
                          ArrowRight: x === width - 1 ? index : index + 1,
                          ArrowUp: index - width,
                          ArrowDown: index + width,
                        } as Record<string, number>
                      )[e.key]
                      if (next === undefined) return
                      e.preventDefault()
                      const node = e.currentTarget.parentElement!.children.item(next)
                      if (node instanceof HTMLButtonElement) node.focus()
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      pick(key)
                    }}
                  />
                )
              }),
            )}
          </div>
        </div>
        <div className="gs-palette" role="group" aria-label="Tile palette">
          {tiles.map((tile) => (
            <button
              key={tile.key}
              type="button"
              aria-pressed={selected.key === tile.key}
              onClick={() => pick(tile.key)}
            >
              <i style={{ background: tile.color }} />
              {tile.label}
              {selected.key === tile.key && <Check size={16} />}
            </button>
          ))}
        </div>
      </div>
      <small>
        Pick a tile, then drag to paint or fill a connected area. Use arrow keys and Space to paint with the
        keyboard.
      </small>
    </div>
  )
}

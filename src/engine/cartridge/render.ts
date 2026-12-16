import { drawCaption } from './caption'
import { paintSprite, type Sprite } from './sheets'
import { readMeasurements } from './measurements'
import { drawStage, type Stages } from './stage'
import { readTargets, type ScreenTarget } from './targets'
import type { CartridgeStatus } from './guide'
import { coord, validColor, readWorld, type World } from './scene'

function sprite(
  g: CanvasRenderingContext2D,
  cmd: unknown[],
  images: ReadonlyMap<string, Sprite>,
  budget: number,
  time: number,
) {
  const key = cmd[1]
  const image = typeof key === 'string' && images.get(key)
  if (!image) throw Error('Unknown sprite key. Choose artwork assigned to this game.')
  const x = coord(cmd[2]),
    y = coord(cmd[3]),
    width = coord(cmd[4]),
    height = coord(cmd[5])
  const angle = coord(cmd[6] ?? 0),
    opacity = Math.max(0, coord(cmd[7] ?? 1, 1))
  if (width < 0 || height < 0 || cmd.length > 10)
    throw Error('Use nonnegative sprite dimensions and optional rotation, opacity, animation name and time.')
  if (!width || !height || !opacity) return budget
  // Keep repeated translucent layers from repainting the full view 900 times.
  budget -= Math.min(width * height, g.canvas.width * g.canvas.height)
  if (budget < 0) throw Error('Too much overlapping sprite artwork. Reduce the size or number of sprites.')
  g.save()
  g.translate(x, y)
  g.rotate(angle)
  g.globalAlpha = opacity
  paintSprite(g, image, width, height, cmd[9] == null ? time : coord(cmd[9], 1e9), cmd[8])
  g.restore()
  return budget
}

function draw(g: CanvasRenderingContext2D, cmd: unknown) {
  if (!Array.isArray(cmd)) throw Error('Expected an array for each drawing command.')
  switch (cmd[0]) {
    case 'gradient': {
      const gradient = g.createLinearGradient(0, 0, 0, 540)
      gradient.addColorStop(0, validColor(cmd[1]))
      gradient.addColorStop(1, validColor(cmd[2]))
      g.fillStyle = gradient
      g.fillRect(0, 0, 960, 540)
      break
    }
    case 'circle': {
      g.fillStyle = validColor(cmd[4])
      g.beginPath()
      g.arc(coord(cmd[1]), coord(cmd[2]), Math.max(0, coord(cmd[3], 1200)), 0, Math.PI * 2)
      g.fill()
      break
    }
    case 'rect': {
      g.fillStyle = validColor(cmd[5])
      g.beginPath()
      g.roundRect(coord(cmd[1]), coord(cmd[2]), coord(cmd[3]), coord(cmd[4]), Math.max(0, coord(cmd[6] ?? 0, 600)))
      g.fill()
      break
    }
    case 'line': {
      g.beginPath()
      g.lineCap = 'round'
      g.lineWidth = Math.max(0.1, coord(cmd[6] ?? 1, 96))
      g.strokeStyle = validColor(cmd[5])
      g.moveTo(coord(cmd[1]), coord(cmd[2]))
      g.lineTo(coord(cmd[3]), coord(cmd[4]))
      g.stroke()
      break
    }
    case 'poly': {
      const points = cmd[1]
      if (!Array.isArray(points) || points.length < 6 || points.length > 128 || points.length % 2)
        throw Error('Polygons need 3 to 64 coordinate pairs.')
      g.beginPath()
      g.fillStyle = validColor(cmd[2])
      for (let i = 0; i < points.length; i += 2) g.lineTo(coord(points[i]), coord(points[i + 1]))
      g.closePath()
      g.fill()
      break
    }
    case 'caption':
    case 'text': {
      const caption = cmd[0] === 'caption'
      const limit = caption ? 240 : 180
      if (typeof cmd[1] !== 'string' || cmd[1].length > limit)
        throw Error('Use text of up to ' + limit + ' characters.')
      g.textAlign = cmd[6] === 'right' ? 'right' : cmd[6] === 'center' ? 'center' : 'left'
      g.textBaseline = 'middle'
      g.fillStyle = validColor(cmd[5])
      const size = Math.max(5, coord(cmd[4], 128))
      g.font = '600 ' + size + 'px system-ui, sans-serif'
      const x = coord(cmd[2]),
        y = coord(cmd[3])
      if (caption) drawCaption(g, cmd[1], x, y, size, cmd[7], cmd[8] ?? 2)
      else g.fillText(cmd[1], x, y)
      break
    }
    default:
      throw Error('Unsupported drawing command. Ask Codex to revise this cartridge.')
  }
}
export function render(
  g: CanvasRenderingContext2D,
  json: string,
  sprites: ReadonlyMap<string, Sprite>,
  drawScene: (world: World) => void,
  onEdit?: (edit: unknown) => void,
  models?: import('./media').ModelBank,
  playAudio?: (audio: unknown, loop: unknown, won: boolean) => void,
  layouts?: import('./scene').Layouts,
  inspect?: (targets: ScreenTarget[]) => void,
  complete?: (step: unknown) => void,
  stages?: Stages,
  time = 0,
  signal?: (events: unknown) => void,
  checkpoint?: (value: unknown) => void,
): CartridgeStatus {
  if (typeof json !== 'string' || json.length > 96 * 1024) throw Error('Invalid cartridge frame.')
  const obj = JSON.parse(json)
  if (!Array.isArray(obj?.commands) || obj.commands.length > 900)
    throw Error('Use up to 900 drawing commands per frame.')
  g.fillStyle = '#162137'
  g.fillRect(0, 0, 960, 540)
  const world = readWorld(obj.commands, models, layouts)
  const targets = !world && inspect ? readTargets(obj.directorTargets) : []
  const automatic: ScreenTarget[] = []
  const drawn = new Set<string>()
  let captions = 0
  let budget = 32 * g.canvas.width * g.canvas.height
  for (let i = 0; i < obj.commands.length; i++) {
    if (world && i === world.first) drawScene(world)
    const command = obj.commands[i]
    if (command?.[0] === 'caption' && ++captions > 24) throw Error('Use up to 24 wrapped captions per frame.')
    if (command?.[0] === 'sprite') budget = sprite(g, command, sprites, budget, time)
    else if (command?.[0] === 'stage') {
      const key = command[1]
      const items = stages?.get(key)
      if (!items || drawn.has(key) || command.length > 3)
        throw Error('Use one stage command per 2D layout, with its key and optional list of hidden IDs.')
      drawn.add(key)
      budget = drawStage(
        g,
        key,
        items,
        sprites,
        budget,
        command[2],
        !world && inspect ? automatic : undefined,
        time,
      )
    } else if (command !== null) draw(g, command)
  }
  if (!world && inspect) {
    // A hand-drawn overlay or moving object may supply its own target.
    const background = automatic.filter(
      (area) => !targets.some((t) => t.id === area.id || (t.system === area.system && t.row === area.row)),
    )
    inspect(background.length ? readTargets([...background, ...targets]) : targets)
  }
  playAudio?.(obj.audio, obj.loop, obj.won === true)
  if (obj.edit != null) onEdit?.(obj.edit)
  if (obj.signals != null) signal?.(obj.signals)
  if (obj.completeStep != null) complete?.(obj.completeStep)
  checkpoint?.(obj.checkpoint)
  const measurements = readMeasurements(obj.measurements)
  return {
    ...(measurements ? { measurements } : {}),
    score: coord(obj.score ?? 0, 1e9),
    goal: Math.max(0, coord(obj.goal ?? 0, 1e9)),
    won: obj.won === true,
    hint: typeof obj.hint === 'string' ? obj.hint.slice(0, 120) : '',
  }
}

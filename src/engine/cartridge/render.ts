import type { CartridgeStatus } from './guide'

function validColor(value: unknown): string {
  if (typeof value !== 'string' || !/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value))
    throw Error('Cartridge colors must use hexadecimal values.')
  return value
}
function coord(value: unknown, max = 4096) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw Error('Expected a numeric drawing coordinate.')
  return Math.max(-max, Math.min(max, value))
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
    case 'text': {
      if (typeof cmd[1] !== 'string' || cmd[1].length > 180) throw Error('Use text of up to 180 characters.')
      g.textAlign = cmd[6] === 'right' ? 'right' : cmd[6] === 'center' ? 'center' : 'left'
      g.textBaseline = 'middle'
      g.fillStyle = validColor(cmd[5])
      g.font = '600 ' + Math.max(5, coord(cmd[4], 128)) + 'px system-ui, sans-serif'
      g.fillText(cmd[1], coord(cmd[2]), coord(cmd[3]))
      break
    }
    default:
      throw Error('Unsupported drawing command. Ask Codex to revise this cartridge.')
  }
}
export function render(g: CanvasRenderingContext2D, json: string): CartridgeStatus {
  if (typeof json !== 'string' || json.length > 96 * 1024) throw Error('Invalid cartridge frame.')
  const obj = JSON.parse(json)
  if (!Array.isArray(obj?.commands) || obj.commands.length > 900)
    throw Error('Use up to 900 drawing commands per frame.')
  g.fillStyle = '#162137'
  g.fillRect(0, 0, 960, 540)
  for (const command of obj.commands) draw(g, command)
  return {
    score: coord(obj.score ?? 0, 1e9),
    goal: Math.max(0, coord(obj.goal ?? 0, 1e9)),
    won: obj.won === true,
    hint: typeof obj.hint === 'string' ? obj.hint.slice(0, 120) : '',
  }
}

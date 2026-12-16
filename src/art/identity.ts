import { hex } from './colors.ts'

function channels(color: string) {
  return /^#[\da-f]{6}$/i.test(color) ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) : [242, 96, 54]
}
export function blend(a: string, b: string, amount: number) {
  const target = channels(b)
  const [r, g, blue] = channels(a).map((v, i) => v + (target[i] - v) * amount)
  return hex(r, g, blue)
}
function lum(color: string) {
  const [r, g, b] = channels(color).map((v) => (v <= 10 ? v / 3294.6 : Math.pow((v / 255 + 0.055) / 1.055, 2.4)))
  return r * 0.2126 + g * 0.7152 + b * 0.0722
}
export function ratio(a: string, b: string) {
  const x = lum(a) + 0.05,
    y = lum(b) + 0.05
  return Math.max(x, y) / Math.min(x, y)
}
export function studioColors(accent: string, board: string) {
  const dark = '#141419'
  // A white or luminous accent still needs a visible selected row.
  const tint = blend('#ffffff', ratio(accent, '#ffffff') < 1.35 ? blend(accent, dark, 0.48) : accent, 0.1)
  let text = accent
  for (let i = 1; i <= 20 && ratio(text, tint) < 4.6; i++) text = blend(accent, dark, i / 20)
  const ink = ratio(accent, '#ffffff') >= 4.5 ? '#ffffff' : ratio(accent, dark) >= 4.5 ? dark : '#000000'
  return {
    '--accent': accent,
    '--accent-ink': ink,
    '--accent-text': text,
    '--tint': tint,
    '--board': board,
    '--studio-paper': blend('#ffffff', board, 0.26),
    '--studio-depth': blend(accent, '#10141e', 0.72),
    '--studio-light': blend(accent, '#f9e7c6', 0.62),
  }
}

export function coverColors(samples: string[]) {
  const choices = samples
    .map((color) => {
      const rgb = channels(color)
      const saturation = Math.max(...rgb) - Math.min(...rgb)
      return { color, score: saturation - Math.abs(lum(color) - 0.29) * 80 }
    })
    .sort((a, b) => b.score - a.score)
  const accent = choices[0]?.color
  if (!accent) return
  const secondary = choices.find((v) => v.color !== accent && lum(v.color) > 0.25)?.color || accent
  return { accent, board: blend('#ffffff', secondary, 0.1) }
}

// Stable artwork for a project before the creator has chosen a cover.
export function signature(name: string) {
  let n = 2166136261
  for (const c of name) n = Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0
  const rand = () => {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0
    return n / 4294967296
  }
  const sun = {
    cx: 620 + Math.round(190 * rand()),
    cy: 105 + Math.round(90 * rand()),
    r: 67 + Math.round(65 * rand()),
  }
  const layers = Array.from({ length: 5 }, (_, i) => {
    const y = 250 + i * 59
    let d = 'M-30 ' + (y - Math.round(rand() * 110))
    for (let j = 0; j < 5; j++)
      d +=
        ' Q' +
        (j * 210 + 68) +
        ' ' +
        (y - 125 + Math.round(rand() * 230)) +
        ' ' +
        (j * 210 + 180) +
        ' ' +
        (y - 85 + Math.round(rand() * 136))
    return d + ' V570 H-30 Z'
  })
  const dots = Array.from({ length: 45 }, () => [
    Math.round(rand() * 960),
    Math.round(rand() * 295),
    Number((0.6 + rand() * 1.6).toFixed(1)),
  ])
  return { sun, layers, dots }
}

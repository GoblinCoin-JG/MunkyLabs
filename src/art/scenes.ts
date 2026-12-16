import { blend, signature, studioColors } from './identity.ts'

export const scenes = ['hills', 'coast', 'forest', 'orbit', 'city'] as const
export type Scenery = (typeof scenes)[number]
export const themes = [
  { name: 'Daylight', scene: 'hills', accent: '#f26036', board: '#f7f7f4', font: 'Inter' },
  { name: 'Tide', scene: 'coast', accent: '#167d91', board: '#eff6f7', font: 'Inter' },
  { name: 'Orchard', scene: 'forest', accent: '#4a7b53', board: '#f0f5e9', font: 'Georgia' },
  { name: 'Nebula', scene: 'orbit', accent: '#7357bb', board: '#f2effa', font: 'Inter' },
  { name: 'Journal', scene: 'city', accent: '#b55c32', board: '#faf1de', font: 'Georgia' },
] as const
export function suggestTheme(description: string) {
  const words = description.toLowerCase().match(/[a-z]+/g) || []
  const topics = [
    /^$/,
    /^(ocean|underwater|sea|seas|snow|ice|sail|sailing|ship|ferry|fish|fishing|oceanic|islands?|cove|reef|beach|boats?|lighthouse|harbou?r|seaside|lakes?|coast|marine|tidal|tide|waves?|surf|port)$/,
    /^(forests?|farming|farms?|co[sz]y|garden(s|ing)?|plants?|growing|grow|trees?|herbs?|crops?|orchard|harvest|pine|woods|woodland|meadow|jungle|grove|flowers?)$/,
    /^(space|spaceship|night|galax(y|ies)|interstellar|stars?|starship|moon|planet(s|ary)?|asteroids?|comets?|nebula|orbit(al)?|cosmic|astronauts?|satellites?|sci)$/,
    /^(history|medieval|ancient|castles?|fantasy|city|cities|rooftops?|buildings?|town|towns|urban|towers?|street(s|car)?|taxi|trains?|village|downtown|clockwork|skyline|police|traffic)$/,
  ]
  const hits = topics.map((re) => new Set(words.filter((w) => re.test(w))).size)
  const best = Math.max(...hits)
  // Specific topics take priority over generic prompts like “in a city at night”.
  const match = [3, 2, 1, 4].find((i) => hits[i] === best)
  return themes[best ? match! : 0]
}

export type Layer = { d: string; fill: string; opacity: number }
function disc(x: number, y: number, r: number) {
  return `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
}
function box(x: number, y: number, w: number, h: number) {
  return `M${x} ${y}h${w}v${h}h${-w}Z`
}

// The studio, library and exported title artwork share these vector layers.
// Only numeric geometry and local palette colors enter the renderer.
export function scenery(name: string, style: Scenery = 'hills', accent = '#f26036') {
  const { sun, layers, dots } = signature(name)
  const colors = studioColors(accent, '#ffffff')
  const depth = colors['--studio-depth'],
    light = colors['--studio-light']
  const ink = blend(depth, '#0c1628', 0.5)
  const moon = blend(light, '#fff6ce', 0.63)
  const shade = (n: number) => blend(accent, ink, n)
  const tint = (n: number) => blend(accent, moon, n)
  const pieces: Layer[] = []
  const add = (d: string, fill: string, opacity = 1) => {
    if (d) pieces.push({ d, fill, opacity })
  }
  let seed = (sun.cx * 32768 + sun.cy * 128 + sun.r) >>> 0
  const random = (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed / 4294967296) * limit)
  }
  let sky = [depth, accent, light]
  const stars = dots.map(([x, y, r]) => disc(x, y, r)).join('')
  const birds = (x: number, y: number) =>
    add(
      `M${x} ${y}q20 0 27 9q9 -16 32 -14q-22 4 -31 22q-11 -13 -28 -17m-34 28q13 0 18 6q5 -10 21 -10q-16 4 -21 15q-7 -8 -18 -11m94 -52q10 0 14 6q6 -9 16 -8q-11 3 -16 13q-5 -7 -14 -11`,
      ink,
      0.84,
    )
  if (style === 'coast') {
    sky = [shade(0.75), tint(0.12), tint(0.87)]
    const x = 547 + random(96),
      y = 222 + random(28)
    add(stars, moon, 0.6)
    add(disc(x, y, 109), moon, 0.16)
    add(disc(x, y, 83), moon)
    add('M0 360V285Q90 211 206 252T414 292Q498 265 570 302L721 323V360Z', shade(0.3), 0.84)
    add('M0 320H960V540H0Z', shade(0.38))
    add('M0 320H960V326H0Z', tint(0.31))
    let glints = ''
    for (let i = 0; i < 68; i++)
      glints += box(x - 102 + random(179), 330 + random(184), 8 + random(44), 1 + random(4))
    add(glints, moon, 0.65)
    let foam = ''
    for (let i = 0; i < 38; i++) foam += box(random(955), 339 + random(197), 10 + random(96), 2)
    add(foam, tint(0.4), 0.32)
    add('M960 204L904 225L883 256L798 273L755 306L728 349L675 382H960Z', shade(0.8))
    add('M960 271L874 304L848 358L777 399L741 445L681 477L594 540H960Z', ink)
    const b = 791 + random(36)
    add(`M${b} 164L406 85L406 178Z`, moon, 0.24)
    add(`M${b - 12} 178h24l11 110h-46Z`, moon)
    add(`M${b} 178h12l11 110h-23Z`, shade(0.24))
    add(`M${b - 14} 207h28l3 24h-33Z`, '#db6742')
    add(box(b - 10, 148, 20, 26), moon)
    add(`M${b} 129l22 20h-44Z` + box(b - 19, 172, 38, 7) + box(b - 4, 261, 8, 27) + box(b - 4, 193, 8, 8), ink)
    add('M334 342h78l-13 15h-53Z' + box(375, 262, 3, 88), ink)
    add('M373 270L373 334L337 334ZM382 282L405 334H382Z', moon)
    birds(446, 205)
  } else if (style === 'forest') {
    sky = [shade(0.81), tint(0.52), tint(0.88)]
    const x = 605 + random(92)
    add(disc(x, 202, 131), moon, 0.3)
    add(disc(x, 202, 97), moon)
    add('M0 324V144L166 237L264 157L399 244L480 207L626 299L735 222L803 261L960 179V355Z', shade(0.09), 0.48)
    function tree(x: number, y: number, h: number) {
      const p = (a: number, b: number) => Math.round(x + a * h) + ' ' + Math.round(y - b * h)
      return (
        'M' +
        p(0, 1) +
        'L' +
        [
          [-0.155, 0.6],
          [-0.077, 0.63],
          [-0.217, 0.32],
          [-0.097, 0.35],
          [-0.265, 0.06],
          [-0.024, 0.1],
          [-0.024, 0],
          [0.024, 0],
          [0.024, 0.1],
          [0.265, 0.06],
          [0.097, 0.35],
          [0.217, 0.32],
          [0.077, 0.63],
          [0.155, 0.6],
        ]
          .map(([a, b]) => p(a, b))
          .join(' ') +
        'Z'
      )
    }
    for (let i = 0; i < 3; i++) {
      const y = 319 + i * 63
      let band = `M0 ${y}H960V540H0Z`
      for (let k = -40; k < 1040; k += 17 + i * 13) {
        const dist = Math.abs(k - x)
        const h = 32 + random(60) + Math.round(Math.min(1, dist / 326) * (i + 1) * (33 + random(44)))
        band += tree(k, y + 17, h)
      }
      add(band, shade(0.16 + i * 0.26))
    }
    add('M676 379Q547 385 605 407T539 469Q413 480 275 540H738Q661 509 731 454T650 399Q617 391 676 379', tint(0.72))
    add(
      'M0 416C197 411 266 491 525 482L335 540H0ZM960 415Q746 428 611 540H960Z' +
        tree(888, 518, 455) +
        tree(760, 480, 235) +
        tree(156, 508, 338) +
        tree(47, 456, 405),
      ink,
    )
    add(
      Array.from({ length: 37 }, () => disc(387 + random(560), 285 + random(228), 1 + random(3))).join(''),
      moon,
      0.82,
    )
    birds(545, 193)
  } else if (style === 'orbit') {
    sky = [ink, shade(0.47), tint(0.44)]
    add(
      stars + Array.from({ length: 100 }, () => disc(random(960), random(530), 0.5 + random(2))).join(''),
      moon,
      0.82,
    )
    const x = 669 + random(62),
      y = 205 + random(38)
    const ring = `M${x - 299} ${y + 105}c-24 -56 516 -273 582 -221c-98 -23 -557 158 -582 221Z`
    add(ring, light, 0.74)
    add(disc(x, y, 160), tint(0.19), 0.25)
    add(disc(x, y, 139), moon)
    add(disc(x - 5, y + 6, 137), tint(0.46))
    add(disc(x - 26, y + 24, 110), shade(0.2))
    add(`M${x - 299} ${y + 105}c24 52 601 -144 582 -221c59 57 -569 306 -582 221Z`, moon)
    add(`M${x - 253} ${y + 145}q391 -81 521 -208q-111 120 -521 208Z`, light)
    add(disc(x - 236, y - 98, 23), light)
    add(disc(x - 243, y - 93, 20), depth)
    add('M0 533Q569 349 960 434V540H0Z', light)
    add('M0 539Q569 357 960 442V540H0Z', shade(0.35))
    add('M0 540Q604 404 960 463V540Z', ink)
    add('M843 401L847 459H839Z' + box(835, 437, 17, 23) + disc(804, 460, 16) + box(795, 455, 53, 6), ink)
    add(disc(843, 401, 4) + box(800, 450, 11, 3), moon)
  } else if (style === 'city') {
    sky = [shade(0.87), tint(0.2), tint(0.7)]
    add(stars, light, 0.94)
    add(disc(659 + random(103), 198, 116), moon)
    for (let i = 0; i < 3; i++) {
      let skyline = '',
        lights = ''
      for (let x = -18; x < 960;) {
        const w = 38 + random(48) + i * 11,
          y = 150 + 80 * i + random(130)
        skyline += box(x, y, w, 545 - y)
        if (random(2)) skyline += box(x + 8, y - 17, w - 26, 19) + box(x + 17, y - 35, 3, 28)
        for (let a = x + 9; a < x + w - 12; a += 16)
          for (let b = y + 16; b < 490; b += 24) if (!random(i === 2 ? 5 : 8)) lights += box(a, b, 7, 12)
        x += w - 2
      }
      add(skyline, shade(0.32 + 0.28 * i))
      add(lights, moon, 0.56 + 0.17 * i)
    }
    const x = 740 + random(43)
    add(
      `M${x - 44} 171l44 -102l44 102Z` +
        box(x - 36, 171, 72, 274) +
        box(x - 46, 235, 92, 11) +
        box(x - 2, 42, 4, 81),
      ink,
    )
    add(disc(x, 203, 24) + box(x - 26, 268, 12, 57) + box(x - 6, 268, 12, 57) + box(x + 14, 268, 12, 57), moon)
    add(`M${x - 2} 186v15l-13 7l2 3l15 -8v-17Z`, ink)
    add(
      'M0 450H960V540H0ZM0 417H960V431H0Z' +
        Array.from({ length: 32 }, (_, i) => box(i * 31, 430, 4, 25)).join(''),
      ink,
    )
    add(
      Array.from({ length: 7 }, (_, i) => `M${i * 149 + 10} 545v-16a56 56 0 0 1 112 0v16Z`).join(''),
      shade(0.58),
    )
    add('M0 464H960V468H0Z', tint(0.43), 0.62)
    birds(572, 126)
  } else {
    add(stars, '#fff3d9', 0.68)
    add(disc(sun.cx, sun.cy, sun.r + 35), light, 0.16)
    add(disc(sun.cx, sun.cy, sun.r), light)
    layers.forEach((d, i) => add(d, blend(accent, depth, 0.2 + i * 0.19)))
    birds(sun.cx - 102, sun.cy + 5)
  }
  return { sky, pieces }
}
export function studioPoster(name: string, style: Scenery | undefined, accent: string) {
  const { sky, pieces } = scenery(name, style, accent)
  const canvas = document.createElement('canvas')
  canvas.width = 1440
  canvas.height = 810
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Could not prepare a title image.')
  ctx.scale(1.5, 1.5)
  const gradient = ctx.createLinearGradient(144, 0, 787, 513)
  sky.forEach((v, i) => gradient.addColorStop([0, 0.72, 1][i], v))
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 960, 540)
  for (const { d, fill, opacity } of pieces) {
    ctx.fillStyle = fill
    ctx.globalAlpha = opacity
    ctx.fill(new Path2D(d))
  }
  return canvas.toDataURL('image/png')
}

import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { wrapCaption, drawCaption } from '../src/engine/cartridge/caption.ts'
import { classicPicture, previousPicture, picture, journey, runStory } from '../src/canvas/source.ts'
import { isCanvasGame } from '../src/canvas/connection.ts'
import { interactionSource } from '../src/workshop/interactionSource.ts'
import { interactionData, makeInteraction, startInteraction } from '../src/workshop/interactions.ts'
import { orchard } from '../tests/fixtures/interactions.ts'

const mono = (value: string) => Array.from(value).length
test('captions fit measured words and leave a visible cue for missing lines', () => {
  const proportional = (t: string) => [...t].reduce((s, c) => s + (c === 'W' ? 2 : 1), 0)
  assert.deepEqual(wrapCaption('Tall   trees\n   over me', 10, 2, mono), ['Tall trees', 'over me'])
  assert.deepEqual(wrapCaption('WWWW West', 8, 2, proportional), ['WWWW', 'West'])
  assert.deepEqual(wrapCaption('abcdefghi', 4, 2, mono), ['abcd', 'efg…'])
  assert.deepEqual(wrapCaption('go\nstop\nrepeat', 5, 2, mono), ['go', 'stop…'])
  assert.deepEqual(wrapCaption('a\n\nb', 8, 3, mono), ['a', '', 'b'])
  assert.deepEqual(wrapCaption('abcdefgh', 4, 2, mono), ['abcd', 'efgh'])
  assert.deepEqual(wrapCaption('  ', 8, 2, mono), [])
})
test('captions preserve combined accents, emoji families and scripts without spaces', () => {
  const joined = '👩‍👩‍👦'
  assert.deepEqual(wrapCaption(joined + '!水', 1, 3, mono), [joined, '!', '水'])
  assert.deepEqual(wrapCaption('A\u0301B', 1, 2, mono), ['A\u0301', 'B'])
  assert.deepEqual(wrapCaption('灯火通明的夜晚', 3, 3, mono), ['灯火通', '明的夜', '晚'])
  assert.deepEqual(wrapCaption('a🦦b', 1, 1, mono), ['…'])
})
test('a player centers rows and reuses the measurements only for matching type and width', () => {
  let reads = 0
  const lines: unknown[] = []
  const g = {
    font: 'regular',
    measureText: (text: string) => {
      reads++
      return { width: mono(text) }
    },
    fillText: (...args: unknown[]) => lines.push(args),
  } as unknown as CanvasRenderingContext2D
  drawCaption(g, 'hi you', 20, 64, 20, 4, 2)
  assert.deepEqual(lines, [
    ['hi', 20, 52, 4],
    ['you', 20, 76, 4],
  ])
  const a = reads
  assert.ok(a)
  drawCaption(g, 'hi you', 30, 64, 20, 4, 2)
  assert.equal(reads, a)
  g.font = 'narrow'
  drawCaption(g, 'hi you', 30, 64, 20, 4, 2)
  assert.ok(reads > a)
  drawCaption(g, 'hi you', 30, 64, 20, 8, 2)
  assert.deepEqual(lines.at(-1), ['hi you', 30, 64, 8])
  for (const [width, count] of [
    [0, 3],
    [-4, 1],
    [NaN, 1],
    [9, 1.2],
    [100, 7],
    [1, 0],
    [1921, 5],
  ])
    assert.throws(() => drawCaption(g, 'Hello', 4, 8, 2, width, count), /caption/)
})
test('saved layout and canvas games retain exact previous sources and connected editors', () => {
  const hash = (s: string) => createHash('sha256').update(s).digest('hex')
  assert.equal(hash(classicPicture), '79130c29ff539f2f1bac0b8c05e866d7f76da2742719c6d0a5ca7c9138ea895c')
  assert.equal(hash(previousPicture), 'c55c58e2bd644c271425c98d3af04c8b8461117763106d8d03c5b5ba6aa4ef6c')
  assert.equal(
    hash(interactionSource('scene', 'events', 'look', true, true)),
    '53164e935144b2917fd203324b07ceeb0fa1d735085237fd84d7217a94d9ad80',
  )
  const { layout, rules, style } = startInteraction(orchard(true))
  const game = makeInteraction('Pier', 'pierGame', { layout, rules, style })
  assert.ok(interactionData({ ...game, code: interactionSource(layout.key, rules.key, style.key, true, true) }))
  for (const code of [picture, classicPicture, previousPicture])
    assert.ok(
      isCanvasGame({
        ...game,
        code: runStory,
        modules: [
          { name: 'journey.js', code: journey },
          { name: 'picture.js', code },
        ],
      }),
    )
  assert.match(game.code, /caption/)
  assert.match(picture, /caption/)
})

test('the local story script keeps letters when normalizing line breaks and spaces', () => {
  // Evaluate the built-in source template only. Author text remains data.
  const scene = {
    id: 'sky',
    title: 'Summer skies',
    text: 'Six ships   sail south.\nMist rises over the islands.',
    tint: '#ffffff',
    art: 'none',
  }
  const frame = runInNewContext(picture + '\npaint({t:0},{scene,scenes:[scene],choices:[]})', {
    scene,
    visited: new Set(),
    moves: 0,
  })
  const body = frame.commands.find((cmd: unknown[]) => cmd[0] === 'caption' && cmd[3] === 151)
  assert.equal(body[1], 'Six ships sail south. Mist rises over the islands.')
})

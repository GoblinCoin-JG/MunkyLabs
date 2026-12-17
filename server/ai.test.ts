import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { localCodex, type LocalCodex } from './codex.ts'
import { studioAPI, studioBackend } from './index.ts'
import { askStudio, generateCartridge, localReply, type StudioRequest } from '../src/ai/index.ts'
import { readPlan } from '../src/ai/validate.ts'
import { readCartridge, readCartridgeRequest } from '../src/ai/cartridge.ts'
import { sourceContext } from '../src/custom/context.ts'
import { createProject, section } from '../src/model.ts'

const example: StudioRequest = {
  project: 'Windward',
  mode: 'Collaborator',
  message: 'Try a sunset sky',
  game: {
    title: 'Windward',
    kind: 'flight3d',
    seed: 42,
    speed: 1,
    gravity: 1,
    goal: 5,
    sky: '#82ccee',
    accent: '#ef8134',
  },
}
function run(message: string) {
  return localReply({ ...example, message }).actions
}

test('game edit plans cannot supply source or change the inactive template', () => {
  const edit = { type: 'editGame' }
  const plan = (...actions: unknown[]) => readPlan({ reply: 'Preview a change', actions })
  assert.deepEqual(plan(edit)?.actions, [edit])
  assert.equal(plan({ ...edit, code: 'function frame(){}' }), undefined)
  assert.equal(plan(edit, { type: 'game', settings: { speed: 2 } }), undefined)
  const currentGame = 'Lantern puzzle · Tap a light'
  assert.deepEqual(localReply({ ...example, currentGame }).actions, [])
  assert.equal(localReply({ ...example, currentGame, message: 'Summarize my game' }).reply, currentGame)
})

test('local natural language commands support the game templates, clamp tuning and preserve names', () => {
  assert.deepEqual(run('Try a sunset sky'), [{ type: 'game', settings: { timeOfDay: 'sunset', sky: '#fab286' } }])
  assert.deepEqual(run('Make flight 20% faster and reduce gravity by 0.4'), [
    { type: 'game', settings: { speed: 1.2, gravity: 0.6 } },
  ])
  assert.deepEqual(run('Set speed to 200, gravity to 0 and goal to 50'), [
    { type: 'game', settings: { speed: 3, gravity: 0.3, goal: 30 } },
  ])
  assert.deepEqual(run('Try a 4x4 puzzle with purple accent'), [
    { type: 'game', settings: { kind: 'puzzle', goal: 16, accent: '#8453b7' } },
  ])
  assert.deepEqual(run('Rename the project to Sea Flight'), [{ type: 'game', settings: { title: 'Sea Flight' } }])
  assert.deepEqual(run('Switch to 2D'), [{ type: 'game', settings: { kind: 'flight2d' } }])
  assert.deepEqual(run('Build a platformer with 8 gems'), [
    { type: 'game', settings: { kind: 'platformer', goal: 8, collectible: 'gem' } },
  ])
  assert.deepEqual(run('Try a lavender theme'), [{ type: 'theme', accent: '#9780cb', board: '#f7f5fb' }])
})

test('local command mode remains honest and avoids edits on creative questions and scene reviews', async () => {
  assert.equal((await askStudio(example, { local: true })).source, 'local')
  for (const message of [
    'How do I build a 3D game?',
    'Never change to night',
    'Review this Flight Lab preview',
    'What if the game was faster?',
  ]) {
    assert.deepEqual(run(message), [])
  }
  const description = localReply({
    ...example,
    message: 'Summarize my game',
    context: 'A quiet glider adventure.',
  })
  assert.match(description.reply, /quiet glider/)
  assert.match(description.reply, /5 letters/)
  assert.equal(description.actions.length, 0)
  const image = localReply({ ...example, image: 'data:image/png;base64,AAA=' })
  assert.match(image.reply, /text only/)
  assert.equal(localReply({ ...example, mode: 'Autonomous', message: 'Try sunset and play it' }).actions.length, 2)
})

test('notes, GDD changes, playtest, and storyboards stay distinct even with game keywords in the text', () => {
  assert.deepEqual(run('Add a note about sunset islands'), [
    { type: 'note', title: 'Idea', text: 'sunset islands' },
  ])
  assert.deepEqual(run('Add Art direction: sunset islands to the design doc'), [
    { type: 'doc', title: 'Art direction', text: 'sunset islands' },
  ])
  assert.equal(run('Add this to the design doc: The letters are lost')[0].type, 'doc')
  assert.equal(run('Make a red sticky note: Try a sunset sky')[0].type, 'note')
  assert.deepEqual(run('Open Playtest'), [{ type: 'navigate', space: 'play' }])
  assert.equal(run('Add a delivery stop')[0].type, 'beat')
  assert.deepEqual(
    run('Create a three-beat mission').map((a) => a.type),
    ['beat', 'beat', 'beat'],
  )
})

test('declarative tool plans use the active template and relative presets', () => {
  const [plan] = run('Create a flight tuning tool')
  assert.equal(plan.type, 'tool')
  assert.ok(plan.tool.keys.includes('turning') && plan.tool.keys.includes('gravity'))
  assert.equal(plan.tool.presets.length, 3)
  assert.equal(plan.tool.presets[1].settings.speed, 1)
  const [puzzle] = localReply({
    ...example,
    game: { ...example.game, kind: 'puzzle' },
    message: 'Build a challenge designer',
  }).actions
  assert.equal(puzzle.type, 'tool')
  assert.deepEqual(puzzle.tool.keys, ['goal', 'seed'])
  assert.equal(puzzle.tool.presets[2].settings.goal, 25)
})

test('reject invalid plans atomically and never copy model-only keys into the studio', () => {
  const game = { type: 'game', settings: { speed: 10, script: 'throw', sky: 'url(javascript:)', waypoints: [{}] } }
  assert.deepEqual(readPlan({ reply: 'OK', actions: [game] })?.actions, [{ type: 'game', settings: { speed: 3 } }])
  assert.equal(readPlan({ reply: 'OK', actions: [game, { type: 'run', code: 'shell' }] }), undefined)
  assert.equal(readPlan({ reply: 'OK', actions: [{ type: 'navigate', space: '//invalid.example' }] }), undefined)
  assert.equal(readPlan({ reply: 'OK', actions: [{ type: 'theme', board: 'url(untrusted)' }] }), undefined)
  assert.equal(readPlan({ reply: 'OK', actions: Array(13).fill(game) }), undefined)
  const action = {
    type: 'tool',
    tool: {
      title: 'Lab',
      keys: ['speed', '__proto__', 'eval', 'speed'],
      presets: [{ label: 'Standard', settings: { speed: 1, title: 'Trap', kind: 'puzzle' } }],
    },
  }
  assert.deepEqual(readPlan({ reply: 'OK', actions: [action] })?.actions, [
    {
      type: 'tool',
      tool: { title: 'Lab', keys: ['speed'], presets: [{ label: 'Standard', settings: { speed: 1 } }] },
    },
  ])
})

// Server integration tests exercise real loopback HTTP with a mocked OpenAI boundary.
// No environment key or third-party requests are used.
async function serve(t: TestContext, mock: typeof fetch, key = 'fixture', codex?: LocalCodex) {
  const api = studioAPI({ apiKey: key, codex, fetch: mock, model: 'test-codex', imageModel: 'test-image' })
  const server = createServer((req, res) => {
    void api(req, res, () => {
      res.writeHead(404).end()
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
  })
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  return (route: string, input?: unknown, source = origin, headers = {}) =>
    fetch(origin + '/api/studio/' + route, {
      method: input ? 'POST' : 'GET',
      body: input ? JSON.stringify(input) : undefined,
      headers: { 'X-MunkyLabs': 'studio', 'Content-Type': 'application/json', Origin: source, ...headers },
    })
}

test('private server refuses unconfigured and cross-origin access and ignores external image links', async (t) => {
  let calls = 0
  const mock = async () => {
    calls++
    return Response.json({})
  }
  const disabled = await serve(t, mock, '')
  assert.equal((await (await disabled('status')).json()).available, false)
  assert.equal((await disabled('chat', example)).status, 503)
  const send = await serve(t, mock)
  assert.equal((await send('chat', example, 'https://another.example')).status, 403)
  assert.equal((await send('image', { prompt: 'x' }, 'https://another.example')).status, 403)
  assert.equal((await send('chat', { ...example, image: 'https://invalid.example/image' })).status, 400)
  assert.equal((await send('chat', { ...example, mode: 'other' })).status, 400)
  assert.equal((await send('image', { prompt: ' ' })).status, 400)
  assert.equal(calls, 0)
})

test('Responses API includes project context and an explicit visual, strips unknown fields and preserves server-only key', async (t) => {
  const calls: { url: string; init?: RequestInit }[] = []
  const send = await serve(t, async (url, init) => {
    calls.push({ url: String(url), init })
    const plan = { reply: 'Switch to dusk.', actions: [{ type: 'game', settings: { timeOfDay: 'sunset' } }] }
    return Response.json({
      output: [
        { type: 'reasoning' },
        { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(plan) }] },
      ],
    })
  })
  assert.deepEqual(await (await send('status')).json(), { available: true, provider: 'api', model: 'test-codex' })
  const image = 'data:image/webp;base64,UklGRg=='
  const response = await send('chat', {
    ...example,
    apiKey: 'client-secret',
    image,
    context: 'A living design doc',
    history: [{ role: 'system', text: 'not trusted' }],
  })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    reply: 'Switch to dusk.',
    actions: [{ type: 'game', settings: { timeOfDay: 'sunset' } }],
    source: 'codex',
  })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.openai.com/v1/responses')
  assert.equal(new Headers(calls[0].init?.headers).get('Authorization'), 'Bearer fixture')
  const payload = JSON.parse(String(calls[0].init?.body))
  assert.equal(payload.model, 'test-codex')
  assert.equal(payload.store, false)
  assert.equal(payload.tools, undefined)
  assert.match(payload.input[0].content[0].text, /living design doc/)
  assert.doesNotMatch(payload.input[0].content[0].text, /client-secret|not trusted/)
  assert.equal(payload.input[0].content[1].image_url, image)
})

test('image requests use a separate endpoint with a rolling usage cap', async (t) => {
  let calls = 0
  const send = await serve(t, async (url) => {
    calls++
    assert.equal(String(url), 'https://api.openai.com/v1/images/generations')
    return Response.json({ data: [{ b64_json: 'UklGRg==' }] })
  })
  for (let i = 0; i < 4; i++) {
    const response = await send('image', { prompt: 'Sunlit meadow' })
    assert.equal((await response.json()).image, 'data:image/webp;base64,UklGRg==')
  }
  assert.equal((await send('image', { prompt: 'Sunlit meadow' })).status, 429)
  assert.equal(calls, 4)
})

test('upstream errors and malformed plans never leak raw responses or assistant commentary', async (t) => {
  let calls = 0
  const send = await serve(t, async () =>
    calls++ === 0
      ? Response.json({ error: 'fixture secret' }, { status: 401 })
      : Response.json({
          output: [{ type: 'message', content: [{ type: 'output_text', text: 'fixture secret' }] }],
        }),
  )
  for (const status of [503, 502]) {
    const response = await send('chat', example)
    assert.equal(response.status, status)
    assert.doesNotMatch(await response.text(), /fixture secret/)
  }
})

const knob = { key: 'radius', label: 'Radius', min: 1, max: 10, step: 0.5, value: 3 }
const cartridgeHeader = { title: 'Orbit', description: 'Adjust the moon radius.', controls: [knob] }
const program =
  'function frame(i) {return {score:0, goal:0, won:false, hint:"Try a slider", commands:[["circle",300,210,i.settings.radius,"#abc"]]}}'
const prototypeBrief = { kind: 'game', message: 'Build a moon game', context: 'Lunar adventure' } as const

test('project briefs prioritize decisions, history, tools and the active source within a valid JSON budget', () => {
  const project = createProject('Night garden', 'Grow herbs at dusk', 'flight3d')
  project.concept = true
  const idea = JSON.parse(sourceContext(project))
  assert.equal(idea.currentGame, null)
  assert.equal(idea.concept, true)
  assert.doesNotMatch(JSON.stringify(idea), /flight3d/)
  project.concept = false
  project.sections = [
    ...Array.from({ length: 80 }, (_, i) => section('Draft ' + i, '"\n'.repeat(5000))),
    section('Day length', 'Seven minutes', 'Approved'),
    { ...section('Protect', 'No time pressure'), locked: true },
  ]
  project.messages = Array.from({ length: 50 }, (_, i) => ({
    id: String(i),
    role: 'user',
    text: 'Change ' + i + ' "notes"\n'.repeat(300),
    image: 'omitted image',
  }))
  project.log.unshift({ at: 47, reason: 'Saved economy settings' })
  project.activeGameId = 'herbs'
  project.cartridges = [
    {
      ...cartridgeHeader,
      id: 'herbs',
      kind: 'game',
      code: program,
      modules: [{ name: 'growth.js', code: 'let harvest = 0' }],
    },
    { ...cartridgeHeader, id: 'watering', kind: 'tool', code: 'unrelated tool code' },
  ]
  project.toolBindings = [{ toolId: 'watering', control: 'radius', gameId: 'herbs', setting: 'radius' }]
  const raw = sourceContext(project)
  const brief = JSON.parse(raw)
  assert.ok(raw.length <= 20000)
  assert.equal(brief.design[0].body, 'No time pressure')
  assert.equal(brief.design[1].title, 'Day length')
  assert.match(brief.discussion.at(-1).text, /^Change 49/)
  assert.equal(brief.history[0].reason, 'Saved economy settings')
  assert.deepEqual(brief.tools[0].linkedSettings, [['radius', 'radius']])
  assert.deepEqual(brief.currentGame.modules, ['growth.js'])
  assert.ok(brief.omitted.design > 0 && brief.omitted.discussion > 0)
  assert.doesNotMatch(raw, /flight3d|omitted image|unrelated tool code|let harvest/)
  assert.equal(project.sections[0].title, 'Draft 0')
})

test('a concept reaches chat without the hidden starter settings', async (t) => {
  let input: unknown
  const send = await serve(t, async (_, init) => {
    const prompt = JSON.parse(String(init?.body))
    input = JSON.parse(prompt.input[0].content[0].text)
    return outputText(JSON.stringify({ reply: 'Try a first prototype', actions: [{ type: 'editGame' }] }))
  })
  const message = 'Make a farming prototype'
  assert.equal((await send('chat', { ...example, message, concept: true })).status, 200)
  assert.ok(input && typeof input === 'object' && 'concept' in input && input.concept === true)
  assert.ok(!('game' in input))
})

test('multi-file game edits preserve untouched files, tuned controls and identity across incremental changes', async (t) => {
  let count = 0
  const main = 'function frame(i){return drawScene(i, moonRadius)}'
  const render =
    'function drawScene(i, radius){return {score:0, goal:0, won:false, hint:"Orbit", commands:[["circle",300,210,radius,"#abc"]]}}'
  const sources = [
    [
      JSON.stringify({ mode: 'replace', ...cartridgeHeader }),
      '---SOURCE---',
      main,
      '---FILE scene.js---',
      render,
      '---FILE moon.js---',
      'const moonRadius=20;',
    ].join('\r\n'),
    '{"mode":"patch","id":"wrong","title":"New moon"}\n---FILE moon.js---\nconst moonRadius=40;\n---FILE dusk.js---\nlet dusk=true;',
    JSON.stringify({ mode: 'patch', remove: ['dusk.js'], code: main.replace('moonRadius', 'i.settings.radius') }),
  ]
  const send = await serve(t, async () => outputText(sources[count++]))
  const original = await (await send('cartridge', prototypeBrief)).json()
  assert.equal(original.code, main)
  assert.deepEqual(original.modules, [
    { name: 'scene.js', code: render },
    { name: 'moon.js', code: 'const moonRadius=20;' },
  ])
  original.controls[0].value = 7
  const changed = await (await send('cartridge', { ...prototypeBrief, previous: original })).json()
  assert.equal(changed.title, 'New moon')
  assert.equal(changed.id, original.id)
  assert.equal(changed.code, main)
  assert.deepEqual(changed.controls, original.controls)
  assert.deepEqual(changed.modules, [
    original.modules[0],
    { name: 'moon.js', code: 'const moonRadius=40;' },
    { name: 'dusk.js', code: 'let dusk=true;' },
  ])
  const revised = await (await send('cartridge', { ...prototypeBrief, previous: changed })).json()
  assert.deepEqual(revised.modules, changed.modules.slice(0, 2))
  assert.match(revised.code, /i\.settings\.radius/)
})

test('source attachment validation accepts only bounded inline raster references and sends the image outside prompt text', async (t) => {
  const image =
    'data:image/webp;base64,' +
    (await readFile(new URL('../public/art/glider.webp', import.meta.url))).toString('base64')
  const update = { ...prototypeBrief, image }
  for (const bad of [
    'https://example.com/photo.png',
    'data:image/png;base64,AAAA',
    'data:image/svg+xml;base64,AAAA',
    image + 'A'.repeat(7000000),
  ])
    assert.equal(readCartridgeRequest({ ...update, image: bad }), undefined)
  const send = await serve(
    t,
    async () => {
      throw Error('unexpected API fallback')
    },
    '',
    {
      async check() {},
      async run(task) {
        assert.equal(task.image, image)
        assert.deepEqual(JSON.parse(task.text), prototypeBrief)
        assert.match(task.instructions, /screenshot/)
        return JSON.stringify({ ...cartridgeHeader, code: program })
      },
    },
  )
  assert.equal((await send('cartridge', update)).status, 200)
})

test('artwork stays in local snapshots, with validated names and no image data in the source context', async () => {
  const image =
    'data:image/webp;base64,' +
    (await readFile(new URL('../public/art/sky.webp', import.meta.url))).toString('base64')
  const art = { key: 'art1', title: 'Cloud backdrop' }
  const sprite = { ...art, image }
  const previous = { ...cartridgeHeader, id: 'moon', code: program }
  const local = { ...previous, assets: [sprite] }
  assert.ok(readCartridge(local)?.assets?.[0].image === image)
  assert.equal(
    readCartridge({ ...previous, assets: [{ ...art, image: 'https://example.com/cloud.png' }] }),
    undefined,
  )
  assert.equal(readCartridge({ ...previous, assets: [sprite, sprite] }), undefined)
  const project = createProject('Moonlit', 'Visit the clouds', 'flight2d')
  project.activeGameId = previous.id
  project.cartridges = [{ ...local, kind: 'game' }]
  const context = sourceContext(project)
  assert.deepEqual(JSON.parse(context).currentGame.sprites, [art])
  assert.ok(!context.includes('data:image/'))
  const request = readCartridgeRequest({
    ...prototypeBrief,
    sprites: [{ ...sprite, title: ' Cloud backdrop ' }],
    previous: local,
  })
  assert.deepEqual(request, { ...prototypeBrief, sprites: [art], previous })
  for (const sprites of [
    {},
    [art, art],
    Array(9).fill(art),
    [{ ...art, key: 'art0' }],
    [{ ...art, key: 'art9' }],
    [{ ...art, key: 'art1/../art2' }],
    [{ ...art, title: '' }],
    [{ ...art, title: 'x'.repeat(101) }],
  ])
    assert.equal(readCartridgeRequest({ ...prototypeBrief, sprites }), undefined)
})

test('Codex receives only named sprites, while model-supplied artwork is discarded on creation and revision', async (t) => {
  const sprites = [{ key: 'art2', title: 'Lighthouse' }]
  const assets = [{ ...sprites[0], image: 'local image bytes' }]
  const spriteCode = program.replace(
    '["circle",300,210,i.settings.radius,"#abc"]',
    '["sprite","art2",300,210,80,120]',
  )
  const inputs: unknown[] = []
  const send = await serve(t, async (_, init) => {
    const prompt = JSON.parse(String(init?.body))
    assert.match(prompt.instructions, /\["sprite",key,x,y,width,height\]/)
    assert.equal(prompt.input[0].content.length, 1)
    inputs.push(JSON.parse(prompt.input[0].content[0].text))
    return outputText(
      JSON.stringify({ ...cartridgeHeader, code: spriteCode, assets: [{ ...sprites[0], image: 'model image' }] }),
    )
  })
  const first = await (await send('cartridge', { ...prototypeBrief, sprites: assets })).json()
  assert.deepEqual(first, { ...cartridgeHeader, id: first.id, code: spriteCode })
  const second = await (
    await send('cartridge', { ...prototypeBrief, sprites, previous: { ...first, assets } })
  ).json()
  assert.deepEqual(second, first)
  assert.deepEqual(inputs, [
    { ...prototypeBrief, sprites },
    { ...prototypeBrief, sprites, previous: first },
  ])
})

test('module validation constrains identifiers, collisions and total source size including file boundaries', () => {
  const from = (modules: unknown) => readCartridge({ ...cartridgeHeader, id: 'orbit', code: program, modules })
  const file = (name: string, code = 'const moonRadius=2;') => ({ name, code })
  for (const name of [
    '../moon.js',
    '/tmp/moon.js',
    'C:\\moon.js',
    'moon.js.js',
    'Main.js',
    'aux.js',
    'file.html',
    '0.js',
    'file.js\n',
  ]) {
    assert.equal(from([file(name)]), undefined)
  }
  assert.equal(from([file('World.js'), file('world.js')]), undefined)
  assert.equal(from(Array.from({ length: 13 }, (_, i) => file('scene' + i + '.js'))), undefined)
  assert.equal(from([file('scene.js', 'x'.repeat(32001))]), undefined)
  const large = Array.from({ length: 4 }, (_, i) => file('scene' + i + '.js', 'x'.repeat(32000)))
  assert.ok(from(large.slice(0, 3)))
  assert.equal(from(large), undefined)
})

test('invalid patches are rejected as a unit before a program can be started', async (t) => {
  const previous = {
    ...cartridgeHeader,
    id: 'orbit',
    code: program,
    modules: [{ name: 'a.js', code: 'const moonRadius=1;' }],
  }
  const changes = [
    { remove: ['unknown.js'] },
    { modules: [{ name: 'b.js', code: 'const moonRadius=2;' }] },
    { modules: [{ name: 'b.js', code: 'function frame(i){}' }] },
  ]
  const send = await serve(t, async () => outputText(JSON.stringify({ mode: 'patch', ...changes.shift() })))
  for (let i = 0; i < 3; i++) assert.equal((await send('cartridge', { ...prototypeBrief, previous })).status, 502)
})

function outputText(text: string, status = 'completed') {
  return Response.json({ status, output: [{ type: 'message', content: [{ type: 'output_text', text }] }] })
}

test('custom game generation gets the isolated frame API, an independent rate limit, and server-assigned identity', async (t) => {
  const calls: string[] = []
  const send = await serve(t, async (url, init) => {
    assert.equal(String(url), 'https://api.openai.com/v1/responses')
    calls.push(String(init?.body))
    const header = { ...cartridgeHeader, id: 'ignore-model-id', kind: 'ignored' }
    return outputText(JSON.stringify(header) + '\n---SOURCE---\n' + program)
  })
  const response = await send('cartridge', { ...prototypeBrief, apiKey: 'hidden' })
  assert.equal(response.status, 200)
  const game = await response.json()
  assert.match(game.id, /^[\da-f-]{36}$/)
  assert.deepEqual(game, { ...cartridgeHeader, code: program, id: game.id })
  const payload = JSON.parse(calls[0])
  assert.equal(payload.model, 'test-codex')
  assert.equal(payload.store, false)
  assert.equal(payload.tools, undefined)
  assert.ok(payload.max_output_tokens >= 12000)
  assert.match(payload.instructions, /function frame\(i\)/)
  assert.match(payload.instructions, /Make a playable game/)
  assert.match(payload.instructions, /Edit the current project game/)
  assert.match(payload.instructions, /Sliders are optional/)
  assert.match(payload.instructions, /i\.resume/)
  assert.doesNotMatch(payload.instructions, /Provide 2.5 adjustable sliders/)
  assert.doesNotMatch(calls[0], /hidden/)
  for (let i = 0; i < 2; i++) assert.equal((await send('cartridge', prototypeBrief)).status, 200)
  assert.equal((await send('cartridge', prototypeBrief)).status, 429)
  assert.equal(calls.length, 3)
  assert.equal((await send('chat', {})).status, 400)
})

test('custom tool revisions pass old source as data and preserve id regardless of model fields', async (t) => {
  const previous = { ...cartridgeHeader, id: 'orbit-tool', code: program }
  const changed = program.replace('300,210', '480,270')
  let request
  const send = await serve(t, async (_, init) => {
    const payload = JSON.parse(String(init?.body))
    assert.match(payload.instructions, /Make a visual game design tool/)
    request = JSON.parse(payload.input[0].content[0].text)
    return outputText(JSON.stringify({ ...previous, id: 'new-id', code: changed, extra: 'ignore' }))
  })
  const update = { kind: 'tool', message: 'Center the moon.', context: 'Same palette', previous }
  const response = await send('cartridge', update)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { ...previous, code: changed })
  assert.deepEqual(request, update)
})

test('generation cannot be started by chat actions or requests with invalid authorization or data', async (t) => {
  let calls = 0
  const mock = async () => {
    calls++
    return Response.json({})
  }
  assert.equal(readPlan({ reply: 'Run', actions: [{ type: 'cartridge', code: program }] }), undefined)
  const disabled = await serve(t, mock, '')
  assert.equal((await disabled('cartridge', prototypeBrief)).status, 503)
  const send = await serve(t, mock)
  assert.equal((await send('cartridge', prototypeBrief, 'https://wrong.example')).status, 403)
  assert.equal((await send('cartridge', { ...prototypeBrief, kind: 'browser' })).status, 400)
  assert.equal((await send('cartridge', { ...prototypeBrief, message: 'x'.repeat(6001) })).status, 400)
  assert.equal((await send('cartridge', { ...prototypeBrief, previous: { code: 'fake' } })).status, 400)
  assert.equal(calls, 0)
})

test('reject incomplete or syntactically invalid output without running anything', async (t) => {
  let calls = 0
  const send = await serve(t, async () => {
    const code = [program, 'function frame(unfinished', 'function other(){}'][calls++]
    return outputText(JSON.stringify({ ...cartridgeHeader, code }), calls === 1 ? 'incomplete' : 'completed')
  })
  for (let i = 0; i < 3; i++) {
    const response = await send('cartridge', prototypeBrief)
    assert.equal(response.status, 502)
    assert.doesNotMatch(await response.text(), /unfinished|function other|Try a slider/)
  }
})

test('cartridge client posts to the explicit endpoint, caps context and rejects swapped revisions', async (t) => {
  const previous = { ...cartridgeHeader, id: 'moon', code: program }
  const calls: { url: string; init: RequestInit }[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return Response.json({ ...previous, id: calls.length === 1 ? previous.id : 'wrong' })
  })
  const request = { ...prototypeBrief, context: 'a'.repeat(21000), previous }
  const controller = new AbortController()
  const data = await generateCartridge(request, controller.signal)
  assert.deepEqual(data, previous)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/api/studio/cartridge')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.signal, controller.signal)
  assert.equal(JSON.parse(String(calls[0].init.body)).context.length, 20000)
  await assert.rejects(generateCartridge(request), /invalid prototype/)
  controller.abort()
  await assert.rejects(generateCartridge(request, controller.signal), { name: 'AbortError' })
  assert.equal(calls.length, 2)
})

test('cartridge validation rejects malformed sliders, broken headers and refusals without leaking the response', async (t) => {
  let calls = 0
  const send = await serve(t, async () => {
    calls++
    if (calls === 1)
      return outputText(JSON.stringify({ ...cartridgeHeader, code: program, controls: [{ ...knob, step: 0 }] }))
    if (calls === 2) return outputText('invalid metadata\n---SOURCE---\n' + program)
    return Response.json({ output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'raw refusal' }] }] })
  })
  for (const status of [502, 502, 422]) {
    const response = await send('cartridge', prototypeBrief)
    assert.equal(response.status, status)
    assert.doesNotMatch(await response.text(), /raw refusal|Try a slider|invalid metadata/)
  }
})

test('localhost defaults to Codex, honors explicit API configuration and never uses a cloud worker login', () => {
  assert.ok(studioBackend({}, false).codex)
  const configured = { OPENAI_API_KEY: 'fixture' }
  assert.equal(studioBackend(configured, false).codex, undefined)
  const explicit = studioBackend({ ...configured, MUNKYLABS_AI: 'codex' }, false)
  assert.equal(explicit.apiKey, '')
  assert.ok(explicit.codex)
  assert.equal(studioBackend({}, true).codex, undefined)
  const offline = studioBackend({ ...configured, MUNKYLABS_AI: 'local' }, false)
  assert.equal(offline.codex, undefined)
  assert.equal(offline.apiKey, '')
})

const fixture = fileURLToPath(new URL('../tests/codex-fixture.mjs', import.meta.url))

test('Codex stdio uses a ChatGPT login for visual chat and art, hides account data and never falls back to an API key', async (t) => {
  let calls = 0
  const send = await serve(
    t,
    async () => {
      calls++
      return Response.json({})
    },
    'unused',
    localCodex(fixture),
  )
  const payload = { ...example, apiKey: 'ignored', image: 'data:image/webp;base64,UklGRg==' }
  const status = await (await send('status')).json()
  assert.deepEqual(status, {
    available: true,
    provider: 'codex',
    model: 'test-astra',
    catalog: {
      model: 'test-astra',
      effort: 'xhigh',
      models: [
        { id: 'test-astra', name: 'Astra', efforts: ['low', 'medium', 'xhigh'], defaultEffort: 'medium' },
        { id: 'test-sol', name: 'Sol', efforts: ['medium', 'high'], defaultEffort: 'medium' },
      ],
    },
  })
  assert.doesNotMatch(JSON.stringify(status), /private|hidden-id|secret/)
  const selected = { 'X-MunkyLabs-Model': 'test-sol', 'X-MunkyLabs-Effort': 'high' }
  assert.equal((await send('chat', { ...payload, message: 'Verify settings' }, undefined, selected)).status, 200)
  for (const changes of [
    { 'X-MunkyLabs-Model': 'secret' },
    { 'X-MunkyLabs-Effort': 'xhigh' },
    { 'X-MunkyLabs-Model': 'unavailable' },
  ]) {
    assert.equal((await send('chat', payload, undefined, { ...selected, ...changes })).status, 422)
  }
  assert.equal((await send('chat', payload, undefined, { 'X-MunkyLabs-Model': 'bad value' })).status, 400)
  assert.deepEqual(await (await send('chat', payload)).json(), {
    source: 'codex',
    reply: 'Try a sunset.',
    actions: [{ type: 'game', settings: { timeOfDay: 'sunset' } }],
  })
  assert.match((await (await send('image', { prompt: 'Sunset' })).json()).image, /^data:image\/png;base64,iVBOR/)
  assert.equal((await send('image', { prompt: 'unsafe' })).status, 502)
  const limit = await send('image', { prompt: 'limit' })
  assert.equal(limit.status, 429)
  assert.doesNotMatch(await limit.text(), /private/)

  // Logging out or switching CLI accounts after the page loads must stop generation.
  const home = process.env.CODEX_HOME
  process.env.CODEX_HOME = 'fixture-key'
  try {
    const signedOut = await (await send('status')).json()
    assert.equal(signedOut.available, false)
    assert.match(signedOut.reason, /npx codex login/)
    assert.equal((await send('chat', payload)).status, 503)
  } finally {
    if (home === undefined) delete process.env.CODEX_HOME
    else process.env.CODEX_HOME = home
  }
  assert.equal(calls, 0)
})

test('Codex source edits use the same prototype validator and reject forwarded and cross-origin requests', async (t) => {
  let calls = 0
  const send = await serve(
    t,
    async () => {
      throw new Error('unexpected API request')
    },
    '',
    {
      async check() {
        calls++
      },
      async run(task) {
        calls++
        assert.match(task.instructions, /Make a playable game/)
        assert.deepEqual(JSON.parse(task.text), prototypeBrief)
        return calls === 1 ? JSON.stringify({ ...cartridgeHeader, code: program }) : 'bad prototype'
      },
    },
  )
  assert.equal((await send('cartridge', prototypeBrief, 'https://untrusted.example')).status, 403)
  assert.equal(
    (await send('cartridge', prototypeBrief, undefined, { 'X-Forwarded-For': '127.0.0.1' })).status,
    403,
  )
  assert.equal(
    (await (await send('status', undefined, undefined, { Forwarded: 'for=localhost' })).json()).available,
    false,
  )
  assert.equal(calls, 0)
  assert.equal((await (await send('cartridge', prototypeBrief)).json()).code, program)
  assert.equal((await send('cartridge', prototypeBrief)).status, 502)
  assert.equal(calls, 2)
})

test('Codex refuses unexpected approval requests and stops on timeouts and cancellation', async () => {
  const codex = localCodex(fixture)
  const task = { instructions: 'test', text: 'approval', timeout: 5000 }
  const controller = new AbortController()
  await assert.rejects(codex.run(task, controller.signal), { status: 502 })
  await assert.rejects(codex.run({ ...task, text: 'wait', timeout: 100 }, controller.signal), { status: 504 })
  const pending = codex.run({ ...task, text: 'wait' }, controller.signal)
  setTimeout(() => controller.abort(), 100)
  await assert.rejects(pending, { name: 'AbortError' })
})

test('generation declares typed editors, keeps their values on patches and restricts tool changes to a selected system', async (t) => {
  const data = {
    key: 'sky',
    kind: 'fields',
    title: 'Sky editor',
    fields: [{ key: 'sun', label: 'Sun', type: 'toggle' }],
    value: { sun: true },
  }
  const code = 'function frame(i){return {commands:[],hint:String(i.data.sky.sun)}}'
  const prompts: string[] = []
  const send = await serve(t, async (_, init) => {
    const prompt = JSON.parse(String(init?.body))
    const input = JSON.parse(prompt.input[0].content[0].text)
    prompts.push(prompt.instructions)
    if (input.kind === 'tool') {
      assert.deepEqual(input.system, data)
      return outputText(
        JSON.stringify({ ...cartridgeHeader, code, editor: { gameId: 'fake', system: data }, systems: [data] }),
      )
    }
    if (input.previous)
      return outputText(JSON.stringify({ mode: 'patch', code: code.replace('String', 'Boolean') }))
    return outputText(JSON.stringify({ ...cartridgeHeader, code, systems: [data] }))
  })
  const result = await send('cartridge', prototypeBrief)
  assert.equal(result.status, 200)
  const first = await result.json()
  assert.deepEqual(first.systems, [data])
  const patch = await (await send('cartridge', { ...prototypeBrief, previous: first })).json()
  assert.deepEqual(patch.systems, [data])
  assert.equal(patch.id, first.id)
  const tool = await (await send('cartridge', { ...prototypeBrief, kind: 'tool', system: data })).json()
  assert.equal(tool.systems, undefined)
  assert.equal(tool.editor, undefined)
  assert.match(prompts[0], /native project tool/)
  assert.match(prompts[2], /return edit/)
})

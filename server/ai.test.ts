import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { localCodex, type LocalCodex } from './codex.ts'
import { studioAPI, studioBackend } from './index.ts'
import { askStudio, generateCartridge, localReply, type StudioRequest } from '../src/ai/index.ts'
import { readPlan } from '../src/ai/validate.ts'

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
  assert.deepEqual(await (await send('status')).json(), { available: true, provider: 'codex' })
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

test('Codex builds use the same prototype validator and reject forwarded and cross-origin requests', async (t) => {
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

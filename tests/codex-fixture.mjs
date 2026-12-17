// Stand-in for the bundled CLI. Never opens the user's credential store or contacts a model.
import { createInterface } from 'node:readline'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'

assert.equal(process.env.OPENAI_API_KEY, undefined)
assert.equal(process.env.CODEX_API_KEY, undefined)
assert.deepEqual(readdirSync('.'), [])
assert.ok(process.argv.includes('features.shell_tool=false'))
assert.ok(process.argv.includes('features.hooks=false'))
const threadId = 'mock-thread'
const write = (data) => process.stdout.write(JSON.stringify(data) + '\n')
const event = (method, params) => write({ method, params: { threadId, ...params } })
const item = (data) => event('item/completed', { item: data, turnId: 'turn' })
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
let instructions, model
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line)
  const reply = (result) => write({ id, result })
  if (method === 'initialize') reply({})
  else if (method === 'account/read') {
    assert.equal(params.refreshToken, false)
    const type = process.env.CODEX_HOME === 'fixture-key' ? 'apiKey' : 'chatgpt'
    reply({ account: { type, email: 'private@example.invalid' }, userId: 'hidden-id' })
  } else if (method === 'config/read')
    reply({
      config: {
        model: 'test-astra',
        model_reasoning_effort: 'xhigh',
        mcp_servers: { private: { enabled: true } },
      },
    })
  else if (method === 'model/list') {
    assert.equal(params.includeHidden, false)
    const entry = (model, displayName, levels) => ({
      model,
      displayName,
      supportedReasoningEfforts: levels.map((reasoningEffort) => ({
        reasoningEffort,
        description: 'private details',
      })),
      defaultReasoningEffort: 'medium',
      private: 'hidden-id',
    })
    if (params.cursor === 'next') reply({ data: [entry('test-sol', 'Sol', ['medium', 'high'])], nextCursor: null })
    else
      reply({
        data: [
          entry('test-astra', 'Astra', ['low', 'medium', 'xhigh']),
          { ...entry('secret', 'Hidden', []), hidden: true },
        ],
        nextCursor: 'next',
      })
  } else if (method === 'thread/start') {
    assert.equal(params.config.mcp_servers.private.enabled, false)
    assert.equal(params.ephemeral, true)
    assert.equal(params.sandbox, 'read-only')
    assert.equal(params.approvalPolicy, 'never')
    assert.deepEqual(params.environments, [])
    model = params.model || 'test-astra'
    instructions = params.baseInstructions
    reply({
      thread: { id: threadId, ephemeral: true },
      model,
      modelProvider: 'openai',
      sandbox: { type: 'readOnly', networkAccess: false },
      approvalPolicy: 'never',
    })
  } else if (method === 'turn/start') {
    reply({ turn: { id: 'turn', status: 'inProgress' } })
    const [message, image] = params.input
    item({ type: 'agentMessage', phase: 'commentary', text: 'private commentary' })
    if (message.text === 'wait') continue
    if (message.text === 'approval') {
      write({ id: 22, method: 'item/commandExecution/requestApproval', params: {} })
      continue
    }
    if (message.text === 'limit') {
      event('turn/completed', {
        turn: {
          status: 'failed',
          error: { codexErrorInfo: 'usageLimitExceeded', message: 'private CLI details' },
        },
      })
      continue
    }
    if (process.argv.includes('features.image_generation=true')) {
      assert.match(instructions, /image generation tool/)
      item({
        id: 'art',
        type: 'imageGeneration',
        status: 'completed',
        result: message.text === 'unsafe' ? 'https://example.invalid' : png,
      })
    } else {
      assert.match(instructions, /MunkyLabs/)
      const request = JSON.parse(message.text)
      if (request.message === 'Verify settings') {
        assert.equal(model, 'test-sol')
        assert.equal(params.effort, 'high')
      }
      assert.equal(request.image, undefined)
      assert.equal(request.apiKey, undefined)
      assert.deepEqual(image, { type: 'image', url: 'data:image/webp;base64,UklGRg==' })
      const plan = {
        reply: 'Try a sunset.',
        actions: [{ type: 'game', settings: { timeOfDay: 'sunset', hidden: 1 } }],
      }
      item({ type: 'agentMessage', phase: 'final_answer', text: JSON.stringify(plan) })
    }
    event('turn/completed', { turn: { id: 'turn', status: 'completed' } })
  }
}

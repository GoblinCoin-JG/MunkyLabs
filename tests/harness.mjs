// Disposable, compiled studio harness. All new feature tests opt out of the
// user's local project library and model access even if a test setup fails.
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { browserPath } from '../scripts/browser.mjs'
import { preview } from 'vite'
import { studioAPI } from '../server/index.ts'
import { WorkspaceStore } from '../server/workspaces.ts'
import { createConcept, gamePatch, currentGame } from '../src/model.ts'

export async function exercise(name, build, run, { model, brief, codex, setup } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'ml-' + name + '-'))
  const folder = join(root, 'games')
  process.env.MUNKYLABS_AI = 'local'
  process.env.MUNKYLABS_WORKSPACES = folder
  const store = new WorkspaceStore(folder, resolve('public'))
  const title = build?.title || brief?.name || 'Test studio'
  const concept = createConcept(title, build?.description || brief?.description || '')
  const project = build ? { ...concept, ...gamePatch(concept, build) } : concept
  setup?.(project)
  const errors = [],
    requests = []
  const out = process.env.WORKSPACE_SHOTS
  let page, browser, server
  const button = (name, host = page) => host.getByRole('button', { name, exact: true })
  const click = (name, host = page) => button(name, host).click()
  const nav = (name) => click(name, page.locator('.nav-buttons'))
  const saved = () => page.locator('.saved').filter({ hasText: 'Saved' }).waitFor({ state: 'attached' })
  const load = async (version) => (await store.request({ action: 'load', id: project.id, version })).project
  const game = async (version) => currentGame(await load(version))
  const save = async (name, host = page) => {
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith('/api/studio/workspaces') && r.request().postDataJSON()?.action === 'save',
      ),
      click(name, host),
    ])
    if (!response.ok()) throw Error((await response.text()).slice(0, 300))
    await saved()
  }
  const shot = async (key, host = page) => {
    if (out) await host.screenshot({ path: join(out, name + '-' + key + '.png'), animations: 'disabled' })
  }
  const sample = async (key, build) => {
    if (out) await writeFile(join(out, 'polish-' + key + '.json'), JSON.stringify(build))
  }
  const offline = async ({ title = false } = {}) => {
    await click('Export')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('.export-list button').filter({ hasText: 'Playable game' }).click(),
    ])
    const path = join(root, 'play.html')
    await download.saveAs(path)
    const tab = await browser.newPage({ offline: true })
    tab.on('pageerror', (e) => errors.push(e.message))
    tab.setDefaultTimeout(12000)
    await tab.goto(pathToFileURL(path).href)
    if (title) await tab.locator('#start-player').waitFor()
    else await tab.waitForFunction(() => typeof window.render_game_to_text === 'function')
    return tab
  }
  try {
    await store.request({ action: 'save', id: project.id, project, revision: null })
    const localAPI = () =>
      studioAPI(
        {
          apiKey: '',
          model: 'test',
          imageModel: 'test',
          codex: codex
            ? {
                check: async () => {},
                run: async (task, signal) => {
                  requests.push(JSON.parse(task.text))
                  return codex(task, requests.length, signal)
                },
              }
            : undefined,
          fetch: async () => {
            throw Error('No external requests in studio tests')
          },
        },
        store,
      )
    let api = localAPI()
    server = await preview({
      plugins: codex
        ? [
            {
              name: 'fixture-backend',
              enforce: 'pre',
              configurePreviewServer(vite) {
                vite.middlewares.use((req, res, next) => api(req, res, next))
              },
            },
          ]
        : [],
      preview: { host: '127.0.0.1', port: 0, open: false },
    })
    browser = await chromium.launch({
      executablePath: browserPath,
      args: ['--enable-unsafe-swiftshader'],
    })
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    context.setDefaultTimeout(12000)
    context.on('page', (tab) => tab.on('pageerror', (e) => errors.push(e.message)))
    if (model) {
      await context.route('**/api/studio/status', (r) =>
        r.fulfill({ json: { available: true, provider: 'codex' } }),
      )
      await context.route('**/api/studio/cartridge', async (r) => {
        const request = r.request().postDataJSON()
        requests.push(request)
        const result = await model(request, requests.length, r)
        if (result) await r.fulfill({ json: result })
      })
    }
    page = await context.newPage()
    const url = server.resolvedUrls.local[0]
    await page.goto(url)
    await page.locator('.project-pick').filter({ hasText: title }).waitFor()
    await saved()
    await run({
      page,
      browser,
      async reopen() {
        if (!page.isClosed()) await page.close()
        page = await context.newPage()
        await page.goto(url)
        await saved()
        return page
      },
      restart() {
        api = localAPI()
      },
      context,
      url,
      button,
      click,
      nav,
      save,
      saved,
      store,
      project,
      load,
      game,
      shot,
      sample,
      requests,
      offline,
      root,
    })
    assert.deepEqual(errors, [])
  } catch (e) {
    if (page && !page.isClosed()) {
      console.error((await page.locator('body').innerText()).slice(-1100), errors)
      await shot('failure')
    }
    throw e
  } finally {
    await browser?.close()
    await server?.close()
    assert.equal(dirname(resolve(root)), resolve(tmpdir()))
    await rm(root, { recursive: true, force: true })
  }
}

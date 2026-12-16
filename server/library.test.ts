import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateProject } from '../src/ai/backup.ts'
import { all, projectMedia, reuse } from '../src/custom/library.ts'
import { createConcept, gamePatch } from '../src/model.ts'
import { archiveProject, readBackup } from '../src/workspaces/archive.ts'
import { encodeSound, soundRate } from '../src/engine/cartridge/media.ts'
import { harbor } from '../tests/fixtures/layout.ts'
const idea = createConcept('A garden at sea', '')
const model = harbor.models![0],
  sound = harbor.sounds![0]
const mediaLibrary = { models: [model], sounds: [sound] }

test('Files collected before building a game survive validation and a full history round trip', async () => {
  const current = validateProject({ ...idea, mediaLibrary: { ...mediaLibrary, extra: true } })
  assert.deepEqual(current.mediaLibrary, mediaLibrary)
  const blob = await archiveProject(current, [{ label: 'Empty library', time: 1 }], async () => idea)
  const backup = await readBackup(blob)
  assert.deepEqual(backup.project.mediaLibrary, mediaLibrary)
  assert.equal(backup.versions[0].project.mediaLibrary, undefined)
  assert.throws(
    () => validateProject({ ...idea, mediaLibrary: { models: [{ ...model, geometry: 'anything' }] } }),
    /mediaLibrary.models/,
  )
  assert.throws(
    () => validateProject({ ...idea, mediaLibrary: { sounds: [sound, sound] } }),
    /mediaLibrary.sounds/,
  )
  assert.throws(
    () => validateProject({ ...idea, mediaLibrary: { sounds: [{ ...sound, gain: 1.5 }] } }),
    /mediaLibrary.sounds/,
  )
})

test('Project choices come from this library and other builds only', () => {
  const current = { ...idea, ...gamePatch(idea, harbor), mediaLibrary }
  const id = current.activeGameId!
  const options = projectMedia(current)
  assert.equal(options.length, 4)
  assert.deepEqual(
    projectMedia(current, 'build/' + id).map((o) => o.from),
    ['Project library', 'Project library'],
  )
  assert.deepEqual(
    projectMedia(current, 'library').map((o) => o.item),
    all(harbor),
  )
  assert.deepEqual(projectMedia(idea), [])
})

test('A file reused in another tool gets a free local key and independent settings', () => {
  const inputs = all(mediaLibrary)
  const result = reuse(inputs, model)
  assert.equal(result.key, 'model2')
  assert.equal(inputs.length, 2)
  result.next[2].title = 'Edited copy'
  assert.equal(inputs[0].title, 'Limestone arch')
  const other = { ...model, title: 'Tower', color: '#234567', key: 'model4' }
  const replace = reuse(inputs, other, 'model1')
  assert.deepEqual(replace.next, [{ ...other, key: 'model1' }, sound])
  assert.throws(() => reuse(inputs, sound, 'model1'), /matching file/)
  assert.throws(() => reuse(inputs, model, 'model1'), /already/)
  assert.throws(() => reuse(inputs, sound, 'sound2'), /matching file/)
  assert.throws(
    () =>
      reuse(
        Array.from({ length: 4 }, (_, i) => ({ ...model, key: 'model' + (i + 1) })),
        model,
      ),
    /free slots/,
  )
  const long = encodeSound(new Float32Array(30 * soundRate))
  const clips = Array.from({ length: 3 }, (_, i) => ({ ...sound, key: 'sound' + (i + 1), audio: long }))
  assert.throws(() => reuse(clips, sound), /90 seconds/)
  assert.equal(reuse(clips, sound, 'sound2').next[1].key, 'sound2')
})

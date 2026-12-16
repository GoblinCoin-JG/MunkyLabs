import test from 'node:test'
import assert from 'node:assert/strict'
import { importGeometry } from '../src/custom/importModel.ts'
import { readCartridge, readCartridgeRequest } from '../src/ai/cartridge.ts'
import {
  readModels,
  readSounds,
  modelBank,
  triangles,
  encodeSound,
  seconds,
  soundData,
  soundRate,
} from '../src/engine/cartridge/media.ts'
import { readWorld, pickObject } from '../src/engine/cartridge/scene.ts'
import { arch, ping, gem, withGate } from '../tests/fixtures/media.ts'

const obj = (text: string) => importGeometry(new TextEncoder().encode(text).buffer, 'test.obj')
const gate = { key: 'model1', title: 'Arch', color: '#ffccaa', geometry: obj(arch) }
const crystal = { key: 'model2', title: 'Gem', color: '#33bbdd', geometry: importGeometry(gem(), 'gem.glb') }
const sound = { key: 'sound1', title: 'Bell', gain: 0.8, audio: ping }
const models = [gate, crystal],
  sounds = [sound]

test('Normalize a concave OBJ and nested GLB into bounded geometry without external references', () => {
  assert.equal(triangles(gate.geometry).length / 9, 6)
  assert.doesNotMatch(gate.geometry, /mtllib|ignore/)
  assert.equal(triangles(crystal.geometry).length / 9, 8)
  assert.match(crystal.geometry, /^v 0 0.5 0\n/)
  assert.match(crystal.geometry, /v -0.4375 /)
  assert.deepEqual(readModels(models), models)
  assert.equal(readModels([gate, gate]), undefined)
  assert.throws(() => obj('v 1 2 3\nf 1 1 2'), /missing/)
  assert.throws(() => obj(arch.replace('v -2', 'v NaN')), /finite/)
  assert.throws(() => obj('v 0 0 0\nv 1 1 1\nv 2 2 2\nf 1 2 3'), /empty/)
  for (const invalid of ['f 1 1 1\n', 'mtllib test\n', 'v 1 1 1\n', 'f 1 2 49999\n']) {
    assert.equal(readModels([{ ...gate, geometry: gate.geometry + invalid }]), undefined)
  }
  const truncated = gem().slice(0, -8)
  assert.throws(() => importGeometry(truncated, 'gem.glb'))
  const missing = gem()
  new DataView(missing).setUint16(missing.byteLength - 2, 16, true)
  assert.throws(() => importGeometry(missing, 'gem.glb'))
})

test('Director picks the visible mesh behind a hole, sees both sides, and ignores empty space', () => {
  const bank = modelBank(models)
  const view = readWorld(
    [
      ['camera', 0, 0, 8, 0, 0, 0, 52],
      ['mesh', 'model1', 0, 0, 0, 4, 0, 0, 0, 'gate'],
      ['mesh', 'model2', 0, 0, -1, 2, 0.25, 0, 0, 'jewel'],
    ],
    bank,
  )!
  assert.equal(view.objects[0].color, gate.color)
  assert.equal(pickObject(view, 480, 270)?.id, 'jewel')
  assert.equal(pickObject(view, 480, 365), undefined)
  assert.equal(pickObject(view, 380, 270)?.id, 'gate')
  view.objects[0].rotation[0] = Math.PI
  assert.equal(pickObject(view, 380, 270)?.id, 'gate')
  assert.throws(() => readWorld([['mesh', 'model3', 1, 2, 3, 4]], bank), /Unknown model/)
  assert.throws(() => readWorld([['mesh', 'model1', 1, 2, 3, -1]], bank), /nonnegative/)
  const many = modelBank([{ ...gate, geometry: gate.geometry + 'f 1 2 3\n'.repeat(15500) }])
  assert.throws(
    () =>
      readWorld(
        Array.from({ length: 8 }, () => ['mesh', 'model1', 1, 2, 3, 4]),
        many,
      ),
    /120,000/,
  )
})

test('PCM is finite, size-limited, canonical and rejects non-audio backup data', () => {
  assert.equal(seconds(ping), 0.5)
  assert.equal(soundData(ping).byteLength, 44 + soundRate)
  assert.deepEqual(readSounds(sounds), sounds)
  assert.equal(readSounds([{ ...sound, gain: 1.1 }]), undefined)
  assert.equal(readSounds([{ ...sound, audio: ping + 'AA' }]), undefined)
  assert.equal(readSounds([{ ...sound, audio: ping.replace('UklG', 'AAAA') }]), undefined)
  assert.equal(readSounds([sound, sound]), undefined)
  assert.throws(() => encodeSound(new Float32Array(30 * soundRate + 1)))
})

test('Project media survives a local round trip while generation only receives keys and titles', () => {
  const build = { ...withGate, models, sounds }
  const clean = readCartridge(build)!
  assert.deepEqual(clean.models, models)
  assert.deepEqual(clean.sounds, sounds)
  const req = { kind: 'game', message: 'Add detail', context: '', previous: build, sounds, models }
  const safe = readCartridgeRequest(req)!
  assert.deepEqual(
    safe.models,
    models.map(({ key, title }) => ({ key, title })),
  )
  assert.deepEqual(safe.sounds, [{ key: 'sound1', title: 'Bell' }])
  assert.equal(safe.previous?.models, undefined)
  assert.equal(safe.previous?.sounds, undefined)
  assert.doesNotMatch(JSON.stringify(safe), /data:audio|geometry|base64/)
  assert.equal(readCartridgeRequest({ ...req, models: [sound] }), undefined)
  assert.equal(readCartridgeRequest({ ...req, sounds: [sound, sound] }), undefined)
  assert.equal(readCartridge({ ...build, sounds: [{ ...sound, audio: 'test' }] }), undefined)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cueAmount, cueSource, headphoneGain } from '../clip/headphones.js'
import { musicEnvelope, gain } from '../clip/model.js'

test('the rehearsal send is opt-in, including a separate choice for recording', () => {
  for (const mode of ['off', 'listen', 'record', 'unexpected']) {
    for (const phase of ['ready', 'testing', 'counting', 'opening', 'paused', 'finishing', 'interrupted'])
      assert.equal(cueAmount(mode, phase, true, 100), 0)
    for (const phase of ['running', 'rehearsing', 'review']) {
      assert.equal(cueAmount(mode, phase, false, 35), 0)
      assert.equal(cueAmount(mode, phase, true, NaN), 0)
      assert.equal(cueAmount(mode, phase, true, -3), 0)
      const enabled = mode === 'record' || (mode === 'listen' && phase !== 'running')
      assert.equal(cueAmount(mode, phase, true, 35), enabled ? 0.35 : 0)
      assert.equal(cueAmount(mode, phase, true, 130), enabled ? 1 : 0)
    }
  }
})
test('cue send keeps clip fades and mixer levels, excludes old speech and its ducking', () => {
  const c = { track: 'A2', gain: 80, at: 0, len: 120, fadeIn: 1, fadeOut: 1 }
  const old = { ...c, track: 'A4' }
  const p = { clips: [c, old], fps: 24, muted: {}, levels: { A2: 50 }, duckDb: 9 }
  const original = structuredClone(p)
  const fade = musicEnvelope(p)
  assert.equal(headphoneGain(p, c, 12, 0.5), 0.1)
  assert.equal(headphoneGain(p, c, 108, 0.5), 0.1)
  assert.equal(headphoneGain(p, c, 24, 1), 0.4)
  assert.equal(headphoneGain(p, c, 24, 0), 0)
  assert.equal(headphoneGain(p, c, 24, NaN), 0)
  assert.equal(headphoneGain(p, c, 24, 1.5), 0.4)
  assert.equal(gain(p, c, 24, fade), 0.4 * 10 ** (-9 / 20))
  assert.equal(headphoneGain(p, old, 24, 1), 0)
  assert.equal(headphoneGain(p, { ...c, muted: true }, 24, 1), 0)
  assert.equal(headphoneGain({ ...p, muted: { A2: true } }, c, 24, 1), 0)
  assert.equal(headphoneGain({ ...p, solo: 'A4' }, c, 24, 1), 0)
  assert.deepEqual(p, original)
})
test('backing is restricted to original sound, score and effects', () => {
  const p = { fps: 24, muted: { A1: true }, solo: 'A3' }
  for (const track of ['V1', 'A1', 'A2', 'A3']) assert(cueSource({ track }))
  for (const track of ['V2', 'A4', 'T1', 'CC', 'G1']) assert.equal(cueSource({ track }), false)
  assert.equal(cueSource({ track: 'V1', gap: true }), false)
  assert.equal(cueSource({ track: 'V1', still: true }), false)
  const c = { at: 0, len: 48, gain: 100, track: 'V1' }
  assert.equal(headphoneGain({ ...p, solo: null }, c, 1, 1), 0)
  assert.equal(headphoneGain(p, { ...c, track: 'A3' }, 1, 0.7), 0.7)
})

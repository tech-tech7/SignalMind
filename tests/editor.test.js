import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { example } from '../src/model.js'
import { setTimeout as delay } from 'node:timers/promises'

test('production editor, navigation, autosave, undo, projects and inspection cards', async () => {
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'https://example.test/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  })
  const w = dom.window,
    errors = []
  w.innerWidth = 1450
  w.structuredClone = structuredClone
  w.ResizeObserver = class {
    observe() {}
    disconnect() {}
  }
  w.addEventListener('error', (e) => errors.push(e.message))
  w.eval(readFileSync('dist/app.js', 'utf8'))
  const q = (x) => w.document.querySelector(x)
  const click = async (x) => {
    assert.ok(q(x), 'Missing ' + x + ' ' + errors.join())
    q(x).click()
    await delay(55)
  }
  const text = async (s, root = '') => {
    const btn = [...w.document.querySelectorAll(root + ' button')].find(
      (b) => b.textContent.trim() === s,
    )
    assert.ok(btn, 'Missing ' + s)
    btn.click()
    await delay(60)
  }
  try {
    await delay(150)
    assert.equal(w.document.querySelectorAll('.node').length, 5)
    assert.equal(w.document.querySelectorAll('.hit').length, 4)
    await text('Open mixer')
    assert.equal(w.document.querySelectorAll('.strip').length, 9)
    await text('Add channel')
    assert.equal(w.document.querySelectorAll('.strip').length, 10)
    await text('Routing')
    assert.ok(q('[aria-label="AUX 1 send"]'))
    await click('[title="Close"]')
    await click('[title="Undo"]')
    await text('Mute')
    assert.equal(q('.meter small:last-child').textContent, '−∞')
    await text('Model', '.inspector')
    await click('.inspector .linkrow')
    await click('[title="Close"]')
    await text('Ports', '.inspector')
    await click('.inspector .linkrow')
    assert.ok(q('.Port'))
    await click('[title="Close"]')
    await click('[title="Create custom item"]')
    await text('Connector', '.modal')
    assert.ok(q('.Builder input'))
    await click('[title="Close"]')
    await click('.project')
    await text('100V distribution', '.modal')
    assert.match(q('.project').textContent, /100V/)
    await click('[title="Device actions"]')
    await text('Front and rear panels', '.modal')
    await text('Rear', '.modal')
    await click('[title="Close"]')
    await click('.project')
    await text('DC voltage divider', '.modal')
    assert.ok(q('.inspector').textContent.includes('Calculated DC'))
    assert.equal(JSON.parse(w.localStorage.getItem('signal.projects')).length, 3)
    assert.deepEqual(errors, [])
  } finally {
    dom.window.close()
  }
})
test('worklet bundle processes stereo buffers and posts meters without browser-only globals', () => {
  let Processor
  runInNewContext(readFileSync('dist/worklet.js', 'utf8'), {
    sampleRate: 48000,
    AudioWorkletProcessor: class {
      port = {
        postMessage: (data) => {
          this.snapshot = data
        },
      }
    },
    registerProcessor: (name, C) => (Processor = C),
  })
  const a = new Processor()
  a.port.onmessage({ data: { project: example(), files: {} } })
  const channels = [new Float32Array(128), new Float32Array(128)]
  for (let i = 0; i < 17; i++) assert.ok(a.process([], [channels]))
  assert.ok(a.snapshot.meters)
  for (const c of channels)
    assert.ok(c.some((x) => Math.abs(x) > 0.0001) && c.every(Number.isFinite))
})

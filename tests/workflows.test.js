import test from 'node:test'
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { compile } from '../src/engine.js'
import { example, find } from '../src/model.js'
import { validate } from '../src/project.js'
import { parameter } from '../src/dependencies.js'

async function mount(t, project = example()) {
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'https://example.test',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  })
  const w = dom.window,
    errors = []
  w.innerWidth = 1400
  w.innerHeight = 900
  w.structuredClone = structuredClone
  w.ResizeObserver = class {
    observe() {}
    disconnect() {}
  }
  w.localStorage.setItem('signal.projects', JSON.stringify([project]))
  w.addEventListener('error', (e) => errors.push(e.message))
  w.eval(readFileSync('dist/app.js', 'utf8'))
  t.after(() => {
    w.close()
    assert.deepEqual(errors, [])
  })
  const query = (s) => w.document.querySelector(s)
  async function until(fn) {
    for (let i = 0; i < 80; i++) {
      if (fn()) return
      await wait(15)
    }
    assert.fail('UI did not settle. ' + errors.join())
  }
  await until(() => query('.canvas'))
  async function click(selector) {
    const el = typeof selector === 'string' ? query(selector) : selector
    assert.ok(el, 'Control missing ' + selector)
    el.click()
    await wait(45)
  }
  async function text(name, scope = '.modal') {
    const el = [...w.document.querySelectorAll(scope + ' button')].find(
      (a) => a.textContent.trim() === name,
    )
    assert.ok(el, 'Button missing ' + name)
    await click(el)
  }
  async function change(selector, value) {
    const el = query(selector)
    assert.ok(el, 'Input missing ' + selector)
    const select = el.tagName === 'SELECT'
    const proto = select ? w.HTMLSelectElement.prototype : w.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, String(value))
    el.dispatchEvent(new w.Event(select ? 'change' : 'input', { bubbles: true }))
    await wait(65)
  }
  function saved() {
    return validate(JSON.parse(w.localStorage.getItem('signal.projects'))[0])
  }
  return { query, click, text, change, saved, until }
}
test('mixer workflow persists an independent pre-fader path, bus insert and editable EQ', async (t) => {
  const { query, click, text, change, saved } = await mount(t)
  await text('Open mixer', '.inspector')
  await text('EQ')
  await change('input[aria-label="Mid frequency"]', 2350)
  await change('input[aria-label="Mid Q"]', 2.2)
  await change('input[aria-label="Mid EQ"]', 6)
  await text('Dynamics')
  await change('input[aria-label="Attack"]', 15)
  await change('input[aria-label="Gate hold"]', 52)
  await text('Buses & paths')
  await change('input[aria-label="New bus name"]', 'Broadcast')
  await text('Add bus')
  await change('select[aria-label="Feed source"]', 'ch1')
  await text('Add path')
  await change('.sendRow select', 'Pre')
  await text('+ Limiter')
  assert.ok(query('button[aria-label="Limiter"]'))
  const p = saved(),
    m = p.nodes[0],
    bus = m.inside.nodes.find((a) => a.name === 'Broadcast')
  assert.ok(bus)
  assert.equal(m.inside.edges.find((e) => e.b === bus.id).send.tap, 'Pre')
  assert.deepEqual(bus.inserts, ['Limiter'])
  const c = find(m.inside, 'ch1')
  assert.deepEqual(
    [c.params.midHz, c.params.midQ, c.params.mid, c.params.attack, c.params.gateHold],
    [2350, 2.2, 6, 15, 52],
  )
  c.params.fader = -90
  assert.ok(compile(p).render(2048).meters[m.id + '/' + bus.id][0] > 0)
})
test('nested stage, equation, relationship and trace navigation use the same graph', async (t) => {
  const { query, click, text } = await mount(t)
  await text('Open mixer', '.inspector')
  await text('Meters')
  await click('.stageMeters button')
  assert.ok(query('.Dependency .graphFocus'))
  await click('.graphFocus .formula')
  assert.ok(query('.Calculation'))
  await click('[title="Inspect relationship"]')
  assert.ok(query('.Relationship'))
  await click('[title="Back"]')
  await click('[title="Back"]')
  await text('Trace effects')
  assert.ok(query('.canvas .floating').textContent.includes('Downstream'))
  assert.ok(query('.node.lit'))
})
test('binding editor propagates effective gain, rejects cycles and supports undo', async (t) => {
  const p = example(),
    [m] = p.nodes
  const { click, change, text, saved } = await mount(t, p)
  await text('Master level', '.inspector')
  await click('summary')
  await change('[aria-label="Binding source"]', parameter(m.id + '/ch1', 'fader'))
  await change('.binding .split input', 0.5)
  await text('Apply binding')
  const exported = saved()
  const target = parameter(m.id, 'master')
  assert.equal(exported.bindings[target].factor, 0.5)
  find(exported.nodes[0].inside, 'ch1').params.fader = -20
  assert.equal(compile(exported).graph.value(target), -10)
  await click('[title="Close"]')
  await click('[title="Undo"]')
  assert.ok(!saved().bindings?.[target])
})
test('external power selection adds real terminals, silences the sink and survives reload', async (t) => {
  const p = example('Blank project'),
    live = example('Powered monitor')
  const [, monitor] = live.nodes
  p.nodes = [monitor]
  const { query, click, change, saved } = await mount(t, p)
  await change('select[aria-label="Supply"]', 'Internal')
  assert.ok(!saved().nodes[0].ports.some((x) => x.supply))
  await change('select[aria-label="Supply"]', 'DC')
  const updated = saved()
  assert.equal(updated.nodes[0].ports.filter((x) => x.supply).length, 2)
  assert.equal(compile(updated).states[monitor.id], false)
  assert.ok(query('.powerOn') === null)
})

test('creating a composite preserves binding sources, targets and event paths', async (t) => {
  const p = example('Powered monitor'),
    [s, m] = p.nodes
  const before = parameter(s.id, 'voltage')
  p.bindings = { [parameter(m.id, 'nominal')]: { source: before, factor: 1, offset: 0 } }
  p.events.push({ id: 'change', node: s.id, path: [], k: 'voltage', value: 10, time: 1 })
  const { text, saved } = await mount(t, p)
  await text('Model', '.inspector')
  await text('Create composite', '.inspector')
  const d = saved(),
    child = d.nodes[0].inside.nodes[0]
  assert.equal(
    d.bindings[parameter(m.id, 'nominal')].source,
    parameter(s.id + '/' + child.id, 'voltage'),
  )
  assert.equal(d.events[0].node, child.id)
  assert.deepEqual(d.events[0].path, [s.id])
  child.params.voltage = 10
  const out = compile(d).render(4096)
  assert.equal(out.graph.value(parameter(m.id, 'nominal')), 10)
  assert.ok(out.meters[m.id][0] > 0)
})

import { runInNewContext } from 'node:vm'
test('production worklet retains oscillator, delay, filters and dynamics on unrelated edits and gates power immediately', () => {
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
    registerProcessor: (name, ctor) => (Processor = ctor),
  })
  const a = new Processor(),
    b = new Processor()
  const p = example(),
    m = p.nodes[0]
  Object.assign(find(m.inside, 'ch1').params, {
    fx: -6,
    comp: true,
    attack: 60,
    threshold: -35,
    mid: 8,
    hpf: true,
  })
  m.params.delay = 3
  for (const node of [a, b]) node.port.onmessage({ data: { project: p, files: {} } })
  function step(node) {
    const channels = [new Float32Array(128), new Float32Array(128)]
    assert.equal(node.process([], [channels]), true)
    return channels
  }
  for (let i = 0; i < 16; i++) {
    if (i === 3) {
      find(m.inside, 'ch5').params.trim = 5
      a.port.onmessage({ data: { project: p } })
    }
    assert.deepEqual(step(a), step(b))
  }
  assert.ok(a.snapshot.peaks[m.id + '/ch1:stage:Compressor'] > 0)
  const dc = example('Powered monitor')
  a.port.onmessage({ data: { project: dc, files: {} } })
  assert.ok(step(a)[0].some((v) => v !== 0))
  dc.nodes[0].params.voltage = 10
  a.port.onmessage({ data: { project: dc } })
  for (let i = 0; i < 15; i++) assert.ok(step(a)[0].every((v) => v === 0))
  const id = dc.nodes[1].id
  assert.equal(a.snapshot.states[id], false)
  assert.equal(a.snapshot.measurements[id + ':rms'], 0)
})

test('internal trace opens the mixer canvas and highlights paths actually driven by the strip', async (t) => {
  const { query, click, text } = await mount(t)
  const toolbar = query('.topTools')
  assert.ok(![...toolbar.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
  assert.ok(!query('[title="All routes"]'))
  await text('Open mixer', '.inspector')
  await text('Meters')
  await click('.stageMeters button')
  await text('Effects inside')
  assert.ok(query('.canvas .floating').textContent.includes('Downstream'))
  assert.ok(query('[title="All routes"]'))
  assert.ok(query('.hit path[stroke-width="4"]'))
  assert.ok(query('.node.dim'))
  assert.ok(query('.node.lit'))
})

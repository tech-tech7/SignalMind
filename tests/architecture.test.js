import test from 'node:test'
import assert from 'node:assert/strict'
import {
  example,
  create,
  find,
  link,
  port,
  addBus,
  addRoute,
  library,
  clone,
  setSupply,
  upgradeProject,
  blocks,
} from '../src/model.js'
import { compile, lin, db, response, checkConnection } from '../src/engine.js'
import { processStage } from '../src/dsp.js'
import { PropertyGraph, parameter as P, portKey } from '../src/dependencies.js'
import { validate, toGroup } from '../src/project.js'

function near(x, y, tol = 1e-7) {
  assert.ok(Math.abs(x - y) < tol, `${x} not within ${tol} of ${y}`)
}
const render = (p, length = 512) => compile(p).render(length)
const peak = (p, n) => render(p).meters[n.id][0]
test('scalar propagation updates only reachable slots, in topological order, with rollback', () => {
  const g = new PropertyGraph()
  g.input('v', 12)
  g.input('r', 6)
  g.input('unrelated', 19)
  g.derive('i', ['v', 'r'], 'ratio')
  g.derive('power', ['v', 'i'], 'power')
  assert.equal(g.value('power'), 24)
  assert.deepEqual(g.set('v', 9), ['v', 'i', 'power'])
  near(g.value('power'), 13.5)
  assert.deepEqual([...g.trace('power', true)], ['power', 'v', 'i', 'r'])
  assert.throws(() => g.set('r', 0), /Division by zero/)
  near(g.value('r'), 6)
  near(g.value('i'), 1.5)
  assert.throws(() => g.set('power', 7), /independent/)
})
test('effective values track a cross-component affine binding through actual audio and JSON', () => {
  const p = example(),
    [m, mic] = p.nodes,
    c = find(m.inside, 'ch1')
  c.params.solo = true
  const gain = P(m.id + '/ch1', 'gain'),
    source = P(mic.id, 'level')
  p.bindings = { [gain]: { source, factor: -1, offset: -18 } }
  const first = render(validate(JSON.parse(JSON.stringify(p))))
  near(first.graph.value(gain), 24)
  mic.params.level = -30
  const second = render(p)
  near(second.graph.value(gain), 12)
  near(second.meters[m.id][0], first.meters[m.id][0], 0.00001)
  assert.ok(second.graph.trace(source).has(portKey(m.id, 'l')))
  assert.equal(c.params.gain, 30)
  p.bindings[source] = { source: gain, factor: 1, offset: 0 }
  assert.throws(() => compile(p), /Circular/)
  delete p.bindings[source]
  p.bindings[gain].source = P(mic.id, 'frequency')
  assert.throws(() => compile(p), /units/)
})
test('pre sends isolate fader and pan, post sends include fader but still exclude pan', () => {
  const p = example('AUX monitors'),
    m = p.nodes[0],
    ch = m.id + '/ch1',
    aux = portKey(m.id, 'aux')
  let graph = compile(p).graph
  assert.ok(graph.trace(P(ch, 'gain')).has(aux))
  assert.ok(!graph.trace(P(ch, 'fader')).has(aux))
  assert.ok(!graph.trace(P(ch, 'pan')).has(aux))
  assert.ok(!graph.trace(P(ch, 'threshold')).has(aux))
  assert.ok(!graph.trace(P(ch, 'midHz')).has(aux))
  assert.ok(!graph.trace(P(ch, 'aux')).has(portKey(m.id, 'l')))
  find(m.inside, 'ch1').params.pre = false
  graph = compile(p).graph
  assert.ok(graph.trace(aux, true).has(P(ch, 'fader')))
  assert.ok(!graph.trace(aux, true).has(P(ch, 'pan')))
  assert.ok(!graph.trace(aux, true).has(P(m.id + '/ch2', 'gain')))
})
test('custom bus, cascaded feed, independent taps, insert, mute and cycle isolation', () => {
  const p = example(),
    [m] = p.nodes,
    one = addBus(m, 'Broadcast'),
    two = addBus(m, 'Overflow')
  const first = addRoute(m, 'ch1', one.id, { tap: 'Pre', gain: -3 })
  addRoute(m, one.id, two.id, { gain: -6 })
  const c = find(m.inside, 'ch1')
  c.params.fader = -90
  let result = render(p)
  const out = portKey(m.id, two.id)
  near(result.peaks[out], lin(-12 - 3 - 6), 0.00001)
  assert.ok(result.graph.trace(P(m.id + '/ch1', 'gain')).has(out))
  first.send.tap = 'Post'
  near(render(p).peaks[out], 0)
  first.send.tap = 'Input'
  near(render(p).peaks[out], lin(-42 - 9), 0.00001)
  one.inserts = ['Preamp']
  one.params.gain = 2
  one.params.trim = 1
  // The bus fader and optional input trim are distinct parameters.
  near(render(p).peaks[out], lin(-42 - 9 + 3), 0.00001)
  one.params.mute = true
  near(render(p).peaks[out], 0)
  addRoute(m, two.id, one.id)
  result = render(p)
  assert.ok(result.issues.some((w) => w.text.includes('feedback')))
  assert.ok(result.meters[m.id][0] > 0)
  assert.equal(result.peaks[out], 0)
})
test('delay bus returns an impulse at exact sample across render boundaries', () => {
  const p = example(),
    [m, mic, computer] = p.nodes,
    c = find(m.inside, 'ch1')
  c.params.main = false
  c.params.fx = 0
  c.params.gain = 0
  mic.params.level = 0
  m.params.delay = 5
  m.params.returns = 0
  computer.params.mute = true
  const samples = new Float32Array(1024)
  samples[0] = 0.25
  const engine = compile(p, p.rate, { [mic.id]: samples })
  assert.ok(engine.render(128).left.every((x) => x === 0))
  const b = engine.render(128)
  near(b.waves[m.id][112], 0.25)
  near(b.waves[m.id][111], 0)
})
test('stage meters measure input, preamp, filter, dynamics and fader separately', () => {
  const p = example(),
    m = p.nodes[0],
    c = find(m.inside, 'ch1')
  Object.assign(c.params, { fader: -6, limiter: true, ceiling: -18 })
  const result = render(p, 4096),
    key = m.id + '/ch1:stage:'
  for (const k of ['Input', ...blocks, 'Pre', 'Post'])
    assert.ok(Number.isFinite(result.peaks[key + k]))
  near(db(result.peaks[key + 'Input']), -42, 0.0001)
  near(db(result.peaks[key + 'Preamp']), -12, 0.0001)
  near(db(result.peaks[key + 'Pre']), -18)
  near(db(result.peaks[key + 'Post']), -24)
  c.bypass = ['Limiter']
  near(db(render(p, 4096).peaks[key + 'Post']), -18, 0.0001)
})
for (const rate of [44100, 48000, 96000])
  test('RBJ analytic response agrees with measured sine gain at ' + rate, () => {
    const p = {
      eq: true,
      low: 4,
      lowHz: 180,
      lowQ: 1.5,
      mid: -9,
      midHz: 1500,
      midQ: 4,
      high: 6,
      highHz: 7200,
      highQ: 0.9,
    }
    for (const f of [180, 600, 1500, 7200]) {
      const stage = processStage('EQ', p, rate)
      let x2 = 0,
        y2 = 0
      for (let i = 0; i < rate * 0.4; i++) {
        const x = Math.sin((2 * Math.PI * f * i) / rate),
          y = stage(x)
        if (i >= rate * 0.2) {
          x2 += x * x
          y2 += y * y
        }
      }
      near(10 * Math.log10(y2 / x2), response(p, rate, f), 0.0001)
    }
    const flat = { eq: true, midHz: 1200, midQ: 5, mid: 12 }
    near(response(flat, rate, 1200), 12)
    assert.ok(response(flat, rate, 900) < response({ ...flat, midQ: 0.6 }, rate, 900))
    near(response({ hpf: true, hp: 100 }, rate, 100), -3.01029996, 0.0001)
    near(response({ lpf: true, lp: 7600 }, rate, 7600), -3.01029996, 0.0001)
  })
test('compressor step response follows dB-domain single pole attack, release and makeup', () => {
  const fn = processStage(
    'Compressor',
    { comp: true, attack: 10, release: 30, threshold: -20, ratio: 4, makeup: 3 },
    48000,
  )
  let y
  for (let i = 0; i < 480; i++) y = fn(1)
  const attenuation = 15 * (1 - Math.exp(-1))
  near(db(y), 3 - attenuation)
  for (let i = 0; i < 1440; i++) y = fn(0.01)
  near(db(y), -40 + 3 - attenuation / Math.E)
})
test('gate hysteresis, sample hold, attack, release and residual range', () => {
  const fn = processStage(
    'Gate',
    {
      gate: true,
      gateLevel: -20,
      hysteresis: 6,
      gateHold: 2,
      gateAttack: 0,
      gateRelease: 0,
      gateRange: 40,
    },
    1000,
  )
  near(fn(0.05), 0.0005)
  near(fn(0.12), 0.12)
  near(fn(0.08), 0.08)
  near(fn(0.01), 0.01)
  near(fn(0.01), 0.01)
  near(fn(0.01), 0.0001)
  const soft = processStage(
    'Gate',
    {
      gate: true,
      gateLevel: -20,
      hysteresis: 0,
      gateHold: 0,
      gateAttack: 10,
      gateRelease: 20,
      gateRange: 90,
    },
    1000,
  )
  let y
  for (let i = 0; i < 10; i++) y = soft(1)
  near(y, 1 - 1 / Math.E)
  for (let i = 0; i < 20; i++) y = soft(0.01)
  near(y, (0.01 * (1 - 1 / Math.E)) / Math.E)
})
test('cable pin order, contact count, gender, channel range, rates, protocol and electrical limits', () => {
  const a = port('a', 'A', 'out'),
    b = port('b', 'B'),
    reg = library({})
  const testLink = (left, right, kind = 'Balanced XLR', edge = {}) =>
    checkConnection(left, right, kind, reg, edge).errors.join(' ')
  assert.equal(testLink(a, b), '')
  assert.match(testLink({ ...a, gender: 'Female' }, b), /mate/)
  assert.match(testLink(a, b, 'Balanced XLR', { spec: { map: [1, 3, 2] } }), /Pin 2/)
  assert.match(testLink(a, b, 'Auto', { spec: { map: [1, 2, 2] } }), /shorted/)
  assert.match(testLink(a, { ...b, channels: 0 }), /capacity/)
  assert.match(testLink(a, b, 'Auto', { channelStart: 2 }), /range/)
  assert.match(testLink({ ...a, sampleRate: 44100 }, { ...b, sampleRate: 48000 }), /rates/)
  assert.match(testLink({ ...a, protocol: 'AES3' }, b), /protocol/)
  assert.match(testLink({ ...a, maxVoltage: 15 }, { ...b, maxVoltage: 9 }), /Voltage/)
  assert.match(testLink({ ...a, maxCurrent: 1 }, { ...b, currentDraw: 2 }), /Current/)
  assert.equal(testLink(a, port('j', 'J', 'in', 'Line', 'TRS 6.35'), 'XLR to TRS'), '')
})
test('electrical operating state follows complete circuit, limits, tolerance, polarity and recovery', () => {
  const p = example('Powered monitor'),
    [s, m] = p.nodes
  let result = render(p)
  near(result.electrical[m.id].current, 1)
  assert.ok(result.graph.trace(P(s.id, 'voltage')).has(m.id + ':processed'))
  assert.ok(peak(p, m) > 0)
  s.params.voltage = 10
  near(peak(p, m), 0)
  s.params.voltage = 12
  s.params.maxCurrent = 0.99
  near(peak(p, m), 0)
  s.params.maxCurrent = 1
  assert.ok(peak(p, m) > 0)
  const wire = p.edges.pop()
  near(peak(p, m), 0)
  p.edges.push(wire)
  p.edges[1].ap = 't1'
  p.edges[2].ap = 't0'
  result = render(p)
  near(result.electrical[m.id].voltage, -12)
  assert.equal(result.states[m.id], false)
  near(result.meters[m.id][0], 0)
})
test('AC transformer drives power terminals and controls a real audio sink', () => {
  const p = example('AC transformer'),
    [s, t] = p.nodes
  const m = create('monitor'),
    source = create('media')
  setSupply(m, 'AC')
  m.params.nominal = 12
  p.nodes.push(m, source)
  p.edges.push(
    link(t.id, 't2', m.id, 'power0'),
    link(t.id, 't3', m.id, 'power1'),
    link(source.id, 'out', m.id, 'in'),
  )
  assert.ok(peak(p, m) > 0)
  t.params.turns = 0.25
  near(peak(p, m), 0)
})
test('unrelated networks do not contaminate the signal dependency graph', () => {
  const p = example('Powered monitor'),
    [source, monitor] = p.nodes,
    other = create('battery')
  p.nodes.push(other)
  const g = compile(p).graph
  assert.ok(!g.trace(P(other.id, 'voltage')).has(monitor.id + ':processed'))
})
test('reverse phantom feed requires a powered console', () => {
  const p = example(),
    [mix, mic] = p.nodes
  mic.params.requires48 = true
  find(mix.inside, 'ch1').params.phantom = true
  setSupply(mix, 'DC')
  near(peak(p, mic), 0)
  const s = create('supply')
  p.nodes.push(s)
  p.edges.push(link(s.id, 't0', mix.id, 'power0'), link(s.id, 't1', mix.id, 'power1'))
  assert.ok(peak(p, mic) > 0)
  s.params.voltage = 8
  near(peak(p, mic), 0)
})
test('legacy console upgrades once without losing gain, tap settings or input IDs', () => {
  const p = example('AUX monitors'),
    m = p.nodes[0],
    expected = peak(p, m)
  m.inside.nodes = m.inside.nodes.filter((n) => n.id === 'sum' || n.op === 'channel')
  m.inside.edges = m.inside.edges.filter((e) => e.a.startsWith('ch') && e.b === 'sum')
  for (const n of m.inside.nodes) {
    delete n.outputs
    delete n.params.attack
  }
  const upgraded = validate(clone(p))
  const again = upgradeProject(clone(upgraded))
  assert.deepEqual(again, upgraded)
  near(peak(upgraded, upgraded.nodes[0]), expected)
  assert.equal(upgraded.nodes[0].inside.nodes.filter((b) => b.outputs).length, 7)
})

test('load power uses RMS at the speaker terminals, independent of listening controls', () => {
  const p = example('Blank project'),
    src = create('generator'),
    amp = create('amp'),
    load = create('passive')
  p.nodes.push(src, amp, load)
  Object.assign(src.params, { frequency: 1000, wave: 'Sine', level: 0 })
  Object.assign(amp.params, { gain: 20, sensitivity: 1 })
  p.edges.push(link(src.id, 'out', amp.id, 'in'), link(amp.id, 'out', load.id, 'in'))
  const watts = load.id + ':delivered'
  const result = render(p, 4800)
  near(result.measurements[load.id + ':rms'], 10)
  near(result.measurements[watts], 12.5)
  near(result.measurements[load.id + ':spl'], 93 + 10 * Math.log10(12.5))
  assert.ok(!result.graph.trace(watts, true).has(P(load.id, 'gain')))
  assert.ok(result.graph.trace(watts, true).has(portKey(amp.id, 'out')))
  load.params.mute = true
  near(render(p, 4800).measurements[watts], 12.5)
  p.edges[1].loss = 6
  near(render(p, 4800).measurements[watts], 12.5 * 10 ** (-6 / 10))
})
test('distributed line delivered power scales quadratically with signal and tap rating', () => {
  for (const [system, volts] of [
    ['100V distribution', 100],
    ['70V distribution', 70],
  ]) {
    const p = example(system),
      [amp, src, a, b, c] = p.nodes
    Object.assign(src.params, { frequency: 1000, wave: 'Sine', level: 0 })
    Object.assign(amp.params, { gain: 20 * Math.log10(volts), sensitivity: 1 })
    b.params.tap = 25
    const rendered = render(p, 4800)
    near(rendered.loads[amp.id].out.z, volts ** 2 / 45)
    for (const load of [a, b, c])
      near(rendered.measurements[load.id + ':delivered'], load.params.tap)
    src.params.level = 20 * Math.log10(0.5)
    near(render(p, 4800).measurements[b.id + ':delivered'], 6.25)
  }
})
test('switch and relay determine power and audio continuity in a solved circuit', () => {
  for (const kind of ['switch', 'relay']) {
    const p = example('Powered monitor'),
      [s, m] = p.nodes,
      contact = create(kind)
    p.nodes.push(contact)
    p.edges[1].b = contact.id
    p.edges[1].bp = 't0'
    p.edges.push(link(contact.id, 't1', m.id, 'power0'))
    contact.params.closed = false
    let r = render(p)
    near(r.electrical[contact.id].current, 0)
    near(r.electrical[contact.id].voltage, 12)
    near(r.meters[m.id][0], 0)
    contact.params.closed = true
    r = render(p)
    near(r.electrical[s.id].current, -12 / 12.001)
    assert.ok(r.meters[m.id][0] > 0)
    const trace = r.graph.trace(m.id + ':processed', true)
    for (const e of p.edges.slice(1)) assert.ok(trace.has(e.b + ':wire:' + e.id + ':connected'))
    assert.ok(trace.has(P(contact.id, 'closed')))
  }
})
test('DC steady state opens capacitors and loads inductors by winding resistance', () => {
  const p = example('Blank project'),
    s = create('battery'),
    cap = create('capacitor'),
    coil = create('inductor')
  p.nodes.push(s, cap, coil)
  for (const load of [cap, coil])
    for (const terminal of ['t0', 't1']) p.edges.push(link(s.id, terminal, load.id, terminal))
  const r = render(p)
  near(r.electrical[cap.id].current, 0)
  near(r.electrical[cap.id].voltage, 9)
  near(r.electrical[coil.id].current, 45)
  near(r.electrical[coil.id].power, 405)
  near(r.electrical[s.id].power, -405)
  assert.ok(!r.graph.trace(P(coil.id, 'inductance')).has(coil.id + ':electrical:current'))
})
test('invalid cables suspend audio and nominally matching protocol labels cannot override domain', () => {
  const p = example(),
    [, mic] = p.nodes
  p.edges[0].kind = 'Balanced XLR'
  p.edges[0].spec = { map: [1, 3, 2] }
  const r = render(p)
  assert.ok(r.checks[p.edges[0].id].errors.length > 0)
  assert.ok(!r.graph.trace(P(mic.id, 'level')).has(portKey(p.nodes[0].id, 'l')))
  const a = port('a', 'A', 'out', 'Line', 'XLR 3', { protocol: 'AES3' })
  assert.match(
    checkConnection(a, { ...a, dir: 'in' }, 'Auto', library({})).errors.join(),
    /Digital port/,
  )
})
test('missing required equation inputs, ambiguous outputs and malformed edge ranges fail on import', () => {
  const p = example(),
    m = p.nodes[0],
    a = find(m.inside, 'ch1')
  delete a.params.fader
  assert.throws(() => validate(p), /Missing graph input/)
  a.params.fader = 0
  find(m.inside, 'aux1bus').outputs = ['l']
  assert.throws(() => validate(p), /Invalid SignalMind/)
  find(m.inside, 'aux1bus').outputs = ['aux']
  p.edges[0].channelStart = -1
  assert.throws(() => validate(p), /Invalid SignalMind/)
})

test('power-lead ratings compare against solved current and voltage and affect the audio gate', () => {
  const p = example('Powered monitor'),
    [s, m] = p.nodes
  const plus = p.edges[1]
  plus.spec = { maxCurrent: 0.9, maxVoltage: 12 }
  let result = render(p)
  assert.equal(result.states[m.id], false)
  assert.ok(result.issues.some((i) => i.edge === plus.id && i.text.includes('current')))
  near(result.meters[m.id][0], 0)
  plus.spec.maxCurrent = 1
  assert.ok(peak(p, m) > 0)
  plus.spec.maxVoltage = 11.5
  result = render(p)
  assert.ok(result.issues.some((i) => i.edge === plus.id && i.text.includes('voltage')))
  s.params.voltage = 11
  assert.ok(peak(p, m) > 0)
})

test('stereo buses expose separate ports, preserve sides through inserts and downmix only for mono destinations', () => {
  const p = example(),
    m = p.nodes[0],
    stereo = addBus(m, 'Archive', { width: 2 }),
    mono = addBus(m, 'Fold')
  const c = find(m.inside, 'ch1')
  c.params.pan = 100
  addRoute(m, c.id, stereo.id, { pan: true })
  addRoute(m, stereo.id, mono.id)
  stereo.inserts = ['Limiter']
  Object.assign(stereo.params, { limiter: true, ceiling: -24 })
  const result = render(validate(clone(p)), 4800)
  const peakAt = (id) => result.peaks[portKey(m.id, id)]
  near(peakAt(stereo.outputs[0]), 0)
  near(peakAt(stereo.outputs[1]), lin(-24))
  near(peakAt(mono.id), lin(-24) / 2)
  assert.ok(!result.graph.trace(P(m.id + '/ch1', 'gain')).has(portKey(m.id, stereo.outputs[0])))
})
test('pass-through panels preserve isolated lanes through a splitter with independent cable loss', () => {
  const p = example('Blank project'),
    src = create('generator'),
    panel = create('patch'),
    split = create('splitter')
  const a = create('active'),
    b = create('active')
  p.nodes.push(src, panel, split, a, b)
  p.edges.push(
    link(src.id, 'out', panel.id, 'i1'),
    link(panel.id, 'o1', split.id, 'in'),
    link(split.id, 'out', a.id, 'in'),
    link(split.id, 'split', b.id, 'in'),
  )
  p.edges.at(-1).loss = 12
  const r = render(p, 4800)
  near(r.meters[a.id][0], lin(-18))
  near(r.meters[b.id][0], lin(-30))
  near(r.peaks[portKey(panel.id, 'o0')], 0)
  assert.ok(!r.graph.trace(P(src.id, 'frequency')).has(portKey(panel.id, 'o0')))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  create,
  example,
  examples,
  find,
  link,
  setMode,
  templates,
  library,
  port,
  clone,
} from '../src/model.js'
import { db, lin, compile, compatibility, response } from '../src/engine.js'
import { solve, series, parallel } from '../src/electrical.js'
import { validate, toGroup } from '../src/project.js'
const near = (a, b, tol = 1e-5) => assert.ok(Math.abs(a - b) < tol, a + ' differs from ' + b)
const run = (p) => compile(p).render(4096)
const strip = (m, i = 1) => find(m.inside, 'ch' + i)
const peak = (p, n) => run(p).meters[n.id][0]
for (const name of examples)
  test('example roundtrip · ' + name, () => {
    const p = validate(JSON.parse(JSON.stringify(example(name))))
    const data = run(p)
    assert.deepEqual(data.issues, [])
    for (const n of p.nodes.filter((t) => t.op === 'sink')) assert.ok(data.meters[n.id][0] > 0)
  })
test('all templates can be instantiated and serialized', () => {
  for (const k in templates) {
    const p = example('Blank project')
    p.nodes.push(create(k))
    assert.doesNotThrow(() => run(validate(p)), k)
  }
})
test('pre-fader AUX survives fader attenuation and follows mute', () => {
  const p = example('AUX monitors'),
    monitor = p.nodes.at(-1),
    c = strip(p.nodes[0]).params
  const pre = peak(p, monitor)
  assert.ok(pre > 0)
  c.fader = -90
  near(peak(p, monitor), pre)
  c.pre = false
  near(peak(p, monitor), 0)
  c.pre = true
  c.mute = true
  near(peak(p, monitor), 0)
})
test('channels apply gain, polarity, high pass, EQ, compression, gate and solo', () => {
  const p = example(),
    m = p.nodes[0],
    c = strip(m).params
  c.solo = true
  const x = peak(p, m)
  near(db(x), -12 - 3.0103, 0.01)
  const first = run(p).waves[m.id][80]
  c.polarity = true
  near(run(p).waves[m.id][80], -first)
  c.pad = true
  near(peak(p, m), x * 0.1)
  c.pad = false
  c.gate = true
  c.gateLevel = -5
  near(peak(p, m), 0)
  c.gate = false
  c.comp = true
  c.threshold = -24
  assert.ok(peak(p, m) < x * 0.5)
  c.comp = false
  c.hpf = true
  c.hp = 1200
  assert.ok(peak(p, m) < x * 0.25)
  c.hpf = false
  c.mid = 6
  near(response(c, 48000, 1000), 6)
  c.mid = 0
  c.limiter = true
  c.ceiling = -24
  near(peak(p, m), lin(-24) / Math.SQRT2)
})
test('phantom power is a reverse dependency over a shared mic cable', () => {
  const p = example(),
    [m, mic] = p.nodes
  mic.params.requires48 = true
  assert.equal(peak(p, mic), 0)
  assert.ok(run(p).issues[0].text.includes('48'))
  strip(m).params.phantom = true
  assert.ok(peak(p, mic) > 0)
})
test('matrix, subgroup, DCA, pan and monitoring follow routing', () => {
  const p = example(),
    m = p.nodes[0],
    c = strip(m).params
  c.solo = true
  c.pan = -100
  near(run(p).meters[m.id][1], 0)
  const val = peak(p, m)
  c.dcaOn = true
  m.params.dca = -6
  near(peak(p, m), val * lin(-6))
  c.main = false
  near(peak(p, m), 0)
  c.group = true
  assert.ok(peak(p, m) > 0)
  c.group = false
  c.matrixOn = true
  p.edges[2].ap = 'matrix'
  assert.ok(peak(p, p.nodes[3]) > 0)
  p.edges[2].ap = 'monitor'
  near(peak(p, p.nodes[3]), 0)
})
test('low impedance and distributed loading, protection and series calculations', () => {
  const p = example('Passive PA'),
    amp = p.nodes[3]
  near(run(p).loads[amp.id].out.z, 8)
  const b = create('passive')
  p.nodes.push(b)
  p.edges.push(link(amp.id, 'out', b.id, 'in'))
  near(run(p).loads[amp.id].out.z, 4)
  b.params.impedance = 4
  assert.ok(run(p).loads[amp.id].out.disabled)
  assert.equal(peak(p, b), 0)
  amp.params.wiring = 'Series'
  near(run(p).loads[amp.id].out.z, 12)
  near(peak(p, b), peak(p, amp) / 3)
  for (const voltage of [70, 100]) {
    const q = example(voltage + 'V distribution'),
      a = q.nodes[0],
      ch = run(q).loads[a.id].out
    near(ch.z, voltage ** 2 / 30)
    near(ch.taps, 30)
    q.nodes.at(-1).params.tap = 90
    assert.ok(run(q).loads[a.id].out.disabled)
  }
})
test('parallel and bridge output modes and clipping', () => {
  const p = example('Passive PA'),
    amp = p.nodes[3]
  p.edges = p.edges.filter((e) => e.bp !== 'b')
  assert.equal(run(p).meters[amp.id][1], 0)
  setMode(amp, 'Parallel')
  const [l, r] = run(p).meters[amp.id]
  near(l, r)
  setMode(amp, 'Bridge')
  amp.params.gain = 72
  const result = run(p)
  assert.equal(result.meters[amp.id][1], 0)
  assert.ok(result.issues.some((i) => i.text.includes('clipping')))
})
test('modified nodal analysis solves a loaded divider and rejects singular systems', () => {
  const p = example('DC voltage divider'),
    [source, a, b, m] = p.nodes
  const data = run(p).electrical
  near(data[m.id].voltage, (9 * parallel([1e7, 1000])) / series([1000, parallel([1e7, 1000])]))
  near(data[a.id].current, data[b.id].current + data[m.id].current)
  near(data[source.id].power + data[a.id].power + data[b.id].power + data[m.id].power, 0)
  assert.throws(
    () =>
      solve(
        [
          [1, 1],
          [2, 2],
        ],
        [1, 3],
      ),
    /Singular/,
  )
})
test('two levels of recursive composition preserve signal identity', () => {
  const p = example(),
    [mix, mic, pc, l, r] = p.nodes
  const before = peak(p, l)
  const group = toGroup(p, [mic.id, mix.id])
  toGroup(p, [group.id, pc.id])
  near(peak(validate(p), l), before)
  near(peak(p, r), before)
})
test('incompatible interfaces are diagnosed and suspended, custom chain and cable loss propagate', () => {
  const p = example('Blank project'),
    a = create('media'),
    b = create('custom'),
    c = create('active')
  p.nodes = [a, b, c]
  p.edges = [link(a.id, 'out', b.id, 'in'), link(b.id, 'out', c.id, 'in')]
  p.edges[0].loss = 3
  b.steps = [
    { op: 'gain', value: 6 },
    { op: 'invert', value: 0 },
  ]
  near(peak(p, c), peak(p, a) * lin(3))
  c.ports[0].signal = 'DC'
  near(peak(p, c), 0)
  assert.ok(run(p).issues.length)
  p.edges.push(link(b.id, 'out', b.id, 'in'))
  assert.ok(run(p).issues.some((x) => x.text.includes('feedback')))
})
test('invalid project imports fail before use', () => {
  const p = example()
  p.edges[0].ap = 'no such socket'
  assert.throws(() => validate(p))
  const q = example()
  q.nodes[0].params.delay = 1e9
  assert.throws(() => validate(q))
})
test('AC transformer conserves power for a resistive meter load', () => {
  const p = example('AC transformer'),
    [s, t, m] = p.nodes,
    r = run(p)
  near(r.electrical[t.id].secondary, 12)
  near(r.electrical[m.id].voltage, 12)
  near(r.electrical[m.id].power, -r.electrical[s.id].power, 1e-10)
})
test('diode blocks reverse bias and follows its piecewise equation under forward bias', () => {
  const p = example('Blank project'),
    s = create('battery'),
    d = create('diode'),
    r = create('resistor')
  p.nodes = [s, d, r]
  p.edges = [
    link(s.id, 't0', d.id, 't0'),
    link(d.id, 't1', r.id, 't0'),
    link(r.id, 't1', s.id, 't1'),
  ]
  near(run(p).electrical[d.id].current, 8.3 / 1001)
  p.edges[0].bp = 't1'
  p.edges[1].ap = 't0'
  near(run(p).electrical[d.id].current, 0)
})
test('NPN switch approximation follows base voltage', () => {
  const p = example('Blank project'),
    s = create('battery'),
    b = create('battery'),
    t = create('transistor'),
    r = create('resistor')
  p.nodes = [s, b, t, r]
  p.edges = [
    link(s.id, 't0', r.id, 't0'),
    link(r.id, 't1', t.id, 't0'),
    link(t.id, 't2', s.id, 't1'),
    link(b.id, 't0', t.id, 't1'),
    link(b.id, 't1', t.id, 't2'),
  ]
  b.params.voltage = 0.2
  near(run(p).electrical[t.id].current, 0)
  b.params.voltage = 0.8
  near(run(p).electrical[t.id].current, 9 / 1001)
})
test('reordering the channel chain changes the DSP, not only the display', () => {
  const p = example(),
    m = p.nodes[0],
    c = strip(m)
  c.params.solo = true
  c.params.limiter = true
  c.params.ceiling = -20
  const before = peak(p, m)
  c.order.unshift(c.order.pop())
  assert.ok(peak(p, m) > before * 2)
})
test('portrait starter keeps all signal routes and avoids overlapping device boxes', () => {
  const p = validate(example('Live Sound System', true))
  for (const a of p.nodes)
    for (const b of p.nodes)
      if (a !== b) {
        const w = a.op === 'mixer' ? 254 : 201,
          h = a.op === 'mixer' ? 296 : 197
        assert.ok(
          a.x + w < b.x ||
            a.y + h < b.y ||
            b.x + (b.op === 'mixer' ? 254 : 201) < a.x ||
            b.y + (b.op === 'mixer' ? 296 : 197) < a.y,
        )
      }
  assert.deepEqual(run(p).issues, [])
  near(peak(p, p.nodes[0]), peakDefault())
  function peakDefault() {
    const q = example()
    return peak(q, q.nodes[0])
  }
})
test('custom connector, cable and source attribution persist in JSON', () => {
  const p = example('Blank project')
  const a = create('media'),
    b = create('active')
  p.registry.connectors = { Patch: { geometry: 'Patch', pins: 2 } }
  p.registry.pinouts = { Patch: ['hot', 'return'] }
  p.registry.cables = { Lead: ['Patch', 'XLR 3'] }
  a.ports[0].connector = 'Patch'
  a.provenance = { level: 'User-defined' }
  a.references = { level: 'test input' }
  p.nodes = [a, b]
  p.edges = [link(a.id, 'out', b.id, 'in', 'Lead')]
  const checked = validate(JSON.parse(JSON.stringify(p)))
  near(peak(checked, b), lin(a.params.level))
  assert.equal(checked.nodes[0].references.level, 'test input')
})

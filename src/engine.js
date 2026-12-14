import { find, socket, library, blocks } from './model.js'
import { dc, loading } from './electrical.js'
export const lin = (x) => (x <= -90 ? 0 : 10 ** (x / 20))
export const db = (x) => 20 * Math.log10(Math.max(1e-6, Math.abs(x)))
const bound = (v, b = 1) => Math.max(-b, Math.min(v, b))
const audio = ['Mic', 'Line', 'Analog', 'Digital', 'Network', 'Speaker', '70V', '100V']
export function compatibility(a, b, kind, reg) {
  if (!a || !b) return 'Missing terminal'
  if (a.dir === 'in' || b.dir === 'out') return reg.rules.direction
  if (a.connector === 'Logical' && b.connector !== 'Logical')
    return 'Use a logical interface for internal routing.'
  if (
    a.signal !== b.signal &&
    !(
      ['Line', 'Mic', 'Analog'].includes(a.signal) &&
      ['Line', 'Mic', 'Analog'].includes(b.signal) &&
      [a.signal, b.signal].includes('Analog')
    )
  )
    return reg.rules.signal
  if (a.protocol !== b.protocol && ![a.protocol, b.protocol].includes('None'))
    return reg.rules.protocol
  const ends = reg.cables[kind]
  if (
    kind === 'Auto'
      ? a.connector !== b.connector
      : !ends ||
        ![ends, ends.slice().reverse()].some(([x, y]) => x === a.connector && y === b.connector)
  )
    return 'Connector mismatch. Select a matching cable or adapter.'
  if (a.maxVoltage && b.maxVoltage && a.maxVoltage > b.maxVoltage)
    return 'Voltage exceeds input rating.'
  return ''
}
export function flatten(g, prefix = '') {
  const nodes = [],
    edges = [],
    ports = {}
  for (const n of g.nodes) {
    const id = prefix + n.id
    if (n.op === 'group') {
      const sub = flatten(n.inside, id + '/')
      nodes.push(...sub.nodes)
      edges.push(...sub.edges)
      for (const p of n.ports) ports[n.id + ':' + p.id] = sub.ports[p.binding]
    } else {
      nodes.push({ ...n, id })
      for (const p of n.ports) ports[n.id + ':' + p.id] = [id, p.id]
    }
  }
  for (const e of g.edges) {
    const from = ports[e.a + ':' + e.ap],
      to = ports[e.b + ':' + e.bp]
    if (from && to) edges.push({ ...e, a: from[0], ap: from[1], b: to[0], bp: to[1] })
  }
  return { nodes, edges, ports }
}
// Normalized RBJ biquads shared by the display and audio thread.
export function filters(p, rate) {
  const list = []
  function add(mode, hz, gain = 0) {
    const w = (2 * Math.PI * Math.min(rate * 0.48, hz)) / rate,
      c = Math.cos(w),
      a = Math.sin(w) / Math.SQRT2,
      A = 10 ** (gain / 40)
    const v =
      mode === 'peak'
        ? [1 + a * A, -2 * c, 1 - a * A, 1 + a / A, -2 * c, 1 - a / A]
        : mode === 'hp'
          ? [(1 + c) / 2, -1 - c, (1 + c) / 2, 1 + a, -2 * c, 1 - a]
          : [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + a, -2 * c, 1 - a]
    list.push(v.map((x) => x / v[3]))
  }
  if (p.hpf) add('hp', p.hp)
  if (p.lpf) add('lp', p.lp)
  if (p.eq) {
    if (p.low) add('peak', 100, p.low)
    if (p.mid) add('peak', 1000, p.mid)
    if (p.high) add('peak', 8000, p.high)
  }
  return list
}
export function response(p, rate, hz) {
  const w = (2 * Math.PI * hz) / rate
  const mag = (a, b, c) =>
    Math.hypot(a + b * Math.cos(w) + c * Math.cos(2 * w), b * Math.sin(w) + c * Math.sin(2 * w))
  return filters(p, rate).reduce((v, [a, b, c, d, e, f]) => v + db(mag(a, b, c) / mag(d, e, f)), 0)
}
function strip(p, rate, order = blocks) {
  const chain = []
  const g = lin((p.gain || 0) + (p.trim || 0) - (p.pad ? 20 : 0)) * (p.polarity ? -1 : 1)
  const decay = Math.exp(-1 / (rate * 0.06))
  for (const name of order) {
    if (name === 'Preamp' && g !== 1) chain.push((x) => x * g)
    if (name === 'Filters' || name === 'EQ') {
      const filterSettings =
        name === 'Filters' ? { ...p, eq: false } : { ...p, hpf: false, lpf: false }
      for (const [a, b, c, , e, f] of filters(filterSettings, rate)) {
        let u = 0,
          v = 0
        chain.push((x) => {
          const y = a * x + u
          u = b * x - e * y + v
          v = c * x - f * y
          return y
        })
      }
    }
    if (name === 'Gate' && p.gate) {
      let env = 0
      const threshold = lin(p.gateLevel)
      chain.push((x) => {
        env = Math.max(Math.abs(x), env * decay)
        return env < threshold ? 0 : x
      })
    }
    if (name === 'Compressor' && p.comp) {
      let env = 0
      chain.push((x) => {
        env = Math.max(Math.abs(x), env * decay)
        return db(env) > p.threshold ? x * lin((p.threshold - db(env)) * (1 - 1 / p.ratio)) : x
      })
    }
    if (name === 'Limiter' && p.limiter) {
      const ceiling = lin(p.ceiling)
      chain.push((x) => bound(x, ceiling))
    }
  }
  return (x) => {
    for (const stage of chain) x = stage(x)
    return x
  }
}
const pan = (x) => [Math.cos(((x + 100) * Math.PI) / 400), Math.sin(((x + 100) * Math.PI) / 400)]
function mixer(n, rate, report) {
  const p = n.params,
    sub = n.inside
  const active = sub.nodes.filter(
    (c) =>
      c.op === 'channel' &&
      sub.edges.some(
        (e) =>
          e.a === c.id && e.b === 'sum' && e.ap === 'out' && e.bp === 'in' && e.kind === 'Auto',
      ),
  )
  const solo = active.some((c) => c.params.solo)
  const channels = active.map((c) => {
    const t = c.params,
      apply = strip(t, rate, c.order),
      [l, r] = pan(t.pan)
    const route = lin(-sub.edges.find((e) => e.a === c.id && e.b === 'sum').loss)
    const f = route * lin(t.fader) * lin(t.dcaOn ? p.dca : 0),
      aux = lin(t.aux),
      aux2 = lin(t.aux2),
      send = lin(t.fx)
    return { id: c.id, apply, t, l, r, f, aux, aux2, send }
  })
  const sum = find(sub, 'sum'),
    gain = lin(p.master) * lin(sum?.params.gain ?? 0)
  const [ml, mr] = pan(p.pan),
    delay = new Float32Array(Math.max(1, Math.round((rate * p.delay) / 1000)))
  let i = 0
  const ret = lin(p.returns),
    bus = lin(p.bus),
    a = lin(p.aux),
    b = lin(p.aux2),
    m = lin(p.matrix),
    mon = lin(p.monitor)
  return (inputs, out, j) => {
    let L = 0,
      R = 0,
      A = 0,
      B = 0,
      fx = 0,
      group = 0,
      matrix = 0
    for (const c of channels) {
      const t = c.t,
        pre = c.apply(inputs[c.id] || 0)
      const post = t.mute || (solo && !t.solo) ? 0 : pre * c.f
      const send = t.mute || (solo && !t.solo) ? 0 : t.pre ? pre : post
      A += send * c.aux
      B += send * c.aux2
      fx += post * c.send
      if (t.group) group += post * bus
      if (t.main) {
        L += post * c.l
        R += post * c.r
      }
      if (t.matrixOn) matrix += post
      report(n.id + '/' + c.id, post, post, j)
    }
    const extra = group + (inputs.return || 0) + delay[i] * ret
    delay[i] = fx
    i = (i + 1) % delay.length
    out.l = p.mute ? 0 : (L + extra) * gain * ml * Math.SQRT2
    out.r = p.mute ? 0 : (R + extra) * gain * mr * Math.SQRT2
    out.aux = A * a
    out.aux2 = B * b
    out.group = group
    out.matrix = matrix * m
    out.monitor = (p.solo ? A : (out.l + out.r) * 0.5) * mon
    report(n.id + '/sum', out.l, out.r, j)
  }
}
function processNode(n, rate, loads, phantom, report, files) {
  const p = n.params
  if (n.op === 'mixer') return mixer(n, rate, report)
  const apply = strip(p, rate),
    level = lin(p.level),
    gain = lin(p.gain),
    loss = lin(-p.loss),
    outputs = n.ports.filter((p) => p.dir !== 'in')
  let phase = 0,
    seed = 127,
    t = 0
  const sample = files[n.id],
    steps = (n.steps || []).map((s) =>
      s.op === 'filter'
        ? strip({ lpf: true, lp: s.value }, rate)
        : s.op === 'limit'
          ? (x) => bound(x, lin(s.value))
          : s.op === 'invert'
            ? (x) => -x
            : s.op === 'offset'
              ? (x) => x + s.value
              : (x) => x * lin(s.value),
    )
  return (inputs, out, j) => {
    let x = 0
    for (const k in inputs) x += inputs[k]
    if (p.enabled === false || p.mute || (p.requires48 && !phantom)) x = 0
    else if (n.op === 'source') {
      phase += (2 * Math.PI * p.frequency) / rate
      const s = Math.sin(phase)
      seed = (seed * 16807) % 2147483647
      x =
        level *
        (sample?.length
          ? sample[t % sample.length]
          : p.wave === 'Triangle'
            ? (2 / Math.PI) * Math.asin(s)
            : p.wave === 'Noise'
              ? seed / 1073741824 - 1
              : p.wave === 'Program'
                ? 0.48 * s + 0.26 * Math.sin(phase * 1.25) + 0.18 * Math.sin(phase * 1.5)
                : s)
      t++
    } else if (n.op === 'amplifier') {
      for (const key in loads) {
        const q = loads[key],
          v = (key === 'outB' && p.mode === 'Stereo' ? inputs.b : inputs.in) || 0
        // Line full scale represents 1 V RMS for a full-scale sine.
        const y = (v * gain) / p.sensitivity
        if (Math.abs(y) > q.voltage && !q.disabled)
          report(n.id, 0, 0, j, 'Amplifier voltage clipping.')
        out[key] = q.disabled ? 0 : bound(y, q.voltage)
      }
      return
    } else if (n.op === 'pass') x *= loss
    else {
      x = apply(x)
      if (n.op === 'channel') x *= lin(p.fader)
      if (n.op === 'custom') for (const fn of steps) x = fn(x)
    }
    for (const o of outputs) out[o.id] = o.from ? (inputs[o.from] || 0) * loss : x
    if (!outputs.length) out.sink = x
  }
}
export function compile(project, rate = project.rate, files = {}) {
  const g = flatten(project),
    reg = library(project),
    issues = [],
    meters = {},
    loads = {},
    waves = {}
  function warn(id, text, edge) {
    if (!issues.some((w) => w.id === id && w.text === text && w.edge === edge))
      issues.push({ id, text, edge })
  }
  const valid = g.edges.filter((e) => {
    const x = socket(find(g, e.a), e.ap),
      y = socket(find(g, e.b), e.bp)
    const problem = compatibility(x, y, e.kind, reg)
    if (problem) warn(e.b, problem, e.id)
    return !problem
  })
  const electrical = dc(
    g.nodes,
    valid.filter((e) => ['AC', 'DC'].includes(socket(find(g, e.a), e.ap).signal)),
    warn,
  )
  for (const e of valid) {
    const s = socket(find(g, e.a), e.ap)
    if (['Sync', 'Control', 'Ground', 'Phantom'].includes(s.signal))
      warn(e.b, 'Wiring only. This signal has no standalone solver.', e.id)
  }
  const edges = valid.filter((e) => audio.includes(socket(find(g, e.a), e.ap).signal))
  const pending = g.nodes.filter((n) => !['network', 'note'].includes(n.op))
  const stages = [],
    done = new Set()
  function report(id, L, R, j, msg) {
    if (msg) {
      warn(id, msg)
      return
    }
    const meter = (meters[id] ??= [0, 0])
    meter[0] = Math.max(meter[0], Math.abs(L))
    meter[1] = Math.max(meter[1], Math.abs(R))
    if (waves[id]) waves[id][j] = L
  }
  while (pending.length) {
    const i = pending.findIndex((n) =>
      edges.filter((e) => e.b === n.id).every((e) => done.has(e.a)),
    )
    if (i < 0) {
      for (const n of pending) warn(n.id, reg.rules.feedback)
      break
    }
    const [n] = pending.splice(i, 1),
      id = n.id
    done.add(id)
    const upstream = edges.filter((e) => e.b === id),
      downstream = edges.filter((e) => e.a === id)
    const phantom = downstream.some((e) => {
      const target = find(g, e.b)
      return (
        socket(n, e.ap).shared === 'Phantom' &&
        socket(target, e.bp).shared === 'Phantom' &&
        (target.params.phantom || find(target.inside, e.bp)?.params.phantom)
      )
    })
    if (n.params.requires48 && !phantom) warn(id, reg.rules.phantom)
    if (n.op === 'amplifier') loads[id] = loading(n, edges, g.nodes, warn)
    if (n.op === 'mixer') {
      for (const e of upstream)
        if (e.bp !== 'return' && !find(n.inside, e.bp))
          warn(id, 'Input has no channel assignment.', e.id)
    }
    if (n.op === 'sink' && n.params.tap && !upstream.some((e) => loads[e.a]))
      warn(id, 'No direct amplifier feed for this tap.')
    if (n.op === 'sink' && !upstream.length) warn(id, 'No compatible incoming signal.')
    if (n.op === 'mixer') {
      for (const e of n.inside.edges)
        if (e.b !== 'sum' || e.ap !== 'out' || e.bp !== 'in' || e.kind !== 'Auto')
          warn(
            id + '/' + e.a,
            'Only logical channel-to-bus paths are supported in the mixer.',
            e.id,
          )
      for (const c of n.inside.nodes.filter((c) => c.op === 'channel'))
        waves[n.id + '/' + c.id] = null
      waves[id + '/sum'] = null
    }
    waves[id] = null
    if (n.op === 'sink' && upstream.filter((e) => loads[e.a]).length > 1)
      warn(id, 'Multiple amplifier feeds cannot share a speaker. Disconnect extra sources.')
    const routes = upstream.map((e) => {
      const stage = stages.find((s) => s.n.id === e.a)
      const q = loads[e.a]?.[e.ap]
      const split = q?.series && q.z ? n.params.impedance / q.z : 1
      return {
        ...e,
        out: stage.out,
        scale:
          n.op === 'sink' && upstream.filter((t) => loads[t.a]).length > 1
            ? 0
            : lin(-e.loss) * split,
      }
    })
    const input = Object.fromEntries(routes.map((e) => [e.bp, 0]))
    const out = Object.fromEntries(n.ports.filter((p) => p.dir !== 'in').map((p) => [p.id, 0]))
    const fn = processNode(n, rate, loads[id], phantom, report, files)
    const keys = Object.keys(out)
    stages.push({
      n,
      input,
      out,
      routes,
      fn,
      keys,
      terminal: !downstream.length && n.op !== 'junction',
      side: routes[0]?.ap,
    })
  }
  const sinks = stages.filter((s) => s.n.op === 'sink' && s.n.art !== 'scope')
  function render(count, collect = true) {
    if (collect) for (const id in waves) waves[id] = new Float32Array(count)
    for (const k in meters) meters[k].fill(0)
    const left = new Float32Array(count),
      right = new Float32Array(count)
    for (let j = 0; j < count; j++) {
      for (const s of stages) {
        const { input, out, n, routes, keys } = s
        for (const key in input) input[key] = 0
        for (const e of routes) input[e.bp] += (e.out[e.ap] || 0) * e.scale
        s.fn(input, out, j)
        const L = out.sink ?? out[keys[0]] ?? 0,
          R = out[keys[1]] ?? L
        report(n.id, L, R, j)
        if (sinks.length ? sinks.includes(s) : s.terminal) {
          const scale = n.params.impedance || n.params.tap ? 1 / 50 : 1
          if (s.side !== 'r' && s.side !== 'outB') left[j] += L * scale
          if (s.side !== 'l' && s.side !== 'out') right[j] += R * scale
        }
      }
    }
    for (const s of stages) {
      const { n } = s
      if (
        ['mixer', 'processor', 'channel', 'custom'].includes(n.op) &&
        Math.max(...meters[n.id]) >= 1
      )
        warn(n.id, reg.rules.clip)
      if (n.params.impedance && meters[n.id][0] ** 2 / n.params.impedance > n.params.watts)
        warn(n.id, 'Estimated sine power exceeds speaker rating.')
    }
    return { left, right, meters, waves, issues, loads, electrical }
  }
  return { render, issues, meters, waves, loads, electrical }
}

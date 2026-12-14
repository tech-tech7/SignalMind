import { find, socket, library } from './model.js'
import { PropertyGraph, parameter as P, portKey, resolveProperties } from './dependencies.js'
import { powerNetwork, operating, amplifierLoads } from './power.js'
import { checkConnection } from './compatibility.js'
import { lin, db, chain, processStage } from './dsp.js'
import { compileMixer } from './routing.js'
export { lin, db, filters, response } from './dsp.js'
export { compatibility, checkConnection } from './compatibility.js'
const bound = (v, b = 1) => Math.max(-b, Math.min(v, b))
const signalUnit = (s) => (['Speaker', '70V', '100V'].includes(s.signal) ? 'V (sine ref.)' : '')
const audio = ['Mic', 'Line', 'Analog', 'Digital', 'Network', 'Speaker', '70V', '100V']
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
import { signalSum, scale } from './routing.js'
function sourceSignal(n, graph, rate, files, enabled, positions) {
  const id = n.id,
    keys = [P(id, 'level'), P(id, 'frequency'), P(id, 'wave')]
  const sample = files[id]
  const key = graph.sample(
    id + ':source',
    sample?.length ? [keys[0]] : keys,
    sample?.length ? 'Loop decoded samples × level' : 'Oscillator at selected frequency × level',
    (level, hz, wave) => {
      const multiplier = lin(level.value)
      const clock = (positions[id] ??= { phase: 0, seed: 127, t: 0 })
      return () => {
        if (sample?.length) return multiplier * sample[clock.t++ % sample.length]
        clock.phase = (clock.phase + (2 * Math.PI * hz.value) / rate) % (8 * Math.PI)
        const phase = clock.phase
        const s = Math.sin(phase)
        clock.seed = (clock.seed * 16807) % 2147483647
        return (
          multiplier *
          (wave.value === 'Triangle'
            ? (2 / Math.PI) * Math.asin(s)
            : wave.value === 'Noise'
              ? clock.seed / 1073741824 - 1
              : wave.value === 'Program'
                ? 0.48 * s + 0.26 * Math.sin(phase * 1.25) + 0.18 * Math.sin(phase * 1.5)
                : s)
        )
      }
    },
    { label: 'Source signal', generator: true },
  )
  return scale(graph, id + ':audible', key, enabled, { label: 'Source after mute and power' })
}
export function compile(project, rate = project.rate, files = {}, positions = {}, previous) {
  const graph = new PropertyGraph(previous),
    reg = library(project),
    resolved = resolveProperties(project, reg, graph)
  const g = flatten(resolved.project),
    issues = [],
    meters = {},
    loads = {},
    waves = {},
    checks = {},
    probes = []
  function warn(id, text, edge) {
    if (!issues.some((w) => w.id === id && w.text === text && w.edge === edge))
      issues.push({ id, text, edge })
  }
  const valid = g.edges.filter((e) => {
    const a = socket(find(g, e.a), e.ap),
      b = socket(find(g, e.b), e.bp)
    const check = checkConnection(a, b, e.kind, reg, e)
    checks[e.id] = check
    for (const error of check.errors) warn(e.b, error, e.id)
    if (['Sync', 'Control', 'Ground', 'Phantom'].includes(a?.signal))
      warn(e.b, 'Wiring only. This signal has no standalone solver.', e.id)
    return !check.errors.length
  })
  const electricalEdges = valid.filter((e) =>
    ['AC', 'DC'].includes(socket(find(g, e.a), e.ap).signal),
  )
  const { electrical, states } = powerNetwork(g, electricalEdges, graph, warn, reg)
  const edges = valid.filter((e) => audio.includes(socket(find(g, e.a), e.ap).signal))
  const pending = g.nodes.filter((n) => !['network', 'note'].includes(n.op))
  const done = new Set(),
    listen = []
  function record(id, keys) {
    if (!keys.length) return
    waves[id] = null
    meters[id] = [0, 0]
    probes.push({ id, l: graph.get(keys[0]), r: graph.get(keys[1] || keys[0]) })
  }
  for (const n of pending)
    if (n.op === 'amplifier') loads[n.id] = amplifierLoads(n, edges, g.nodes, graph, warn)
  const clipping = new Set()
  while (pending.length) {
    const i = pending.findIndex((n) =>
      edges.filter((e) => e.b === n.id).every((e) => done.has(e.a)),
    )
    if (i < 0) {
      for (const n of pending) warn(n.id, reg.rules.feedback)
      break
    }
    const [n] = pending.splice(i, 1),
      { id, params: p } = n
    done.add(id)
    const incoming = edges.filter((e) => e.b === id),
      outgoing = edges.filter((e) => e.a === id)
    const inputs = n.ports.filter((s) => s.dir !== 'out' && audio.includes(s.signal)),
      outputs = n.ports.filter((s) => s.dir !== 'in' && audio.includes(s.signal))
    const multiple = n.op === 'sink' && incoming.filter((e) => loads[e.a]).length > 1
    if (multiple) warn(id, 'Multiple amplifier feeds cannot share a speaker.')
    if (n.op === 'sink' && !incoming.length) warn(id, 'No compatible incoming signal.')
    if (n.op === 'sink' && p.tap && !incoming.some((e) => loads[e.a]))
      warn(id, 'No direct amplifier feed for this tap.')
    const inputKeys = []
    for (const s of inputs) {
      const paths = []
      for (const e of incoming.filter((e) => e.bp === s.id)) {
        const source = portKey(e.a, e.ap)
        if (!graph.nodes.has(source) || multiple) continue
        const q = loads[e.a]?.[e.ap],
          prefix = id + ':wire:' + e.id
        const loss = graph.input(prefix + ':loss', e.loss, {
          unit: 'dB',
          edge: e.id,
          label: 'Cable loss',
        })
        const split = q?.series && q.z
        const factor = graph.derive(
          prefix + ':factor',
          [loss, ...(split ? [P(id, 'impedance'), q.prefix + 'z'] : [])],
          {
            text: split ? '10^(−loss/20) × Z / Ztotal' : '10^(−loss/20)',
            run: (v, z, total) => lin(-v) * (split ? z / total : 1),
          },
          { edge: e.id, label: 'Cable multiplier' },
        )
        paths.push(
          scale(graph, prefix + ':signal', source, factor, {
            edge: e.id,
            label: 'Received signal',
            unit: signalUnit(s),
          }),
        )
      }
      inputKeys.push(
        signalSum(graph, portKey(id, s.id), paths, {
          port: s.id,
          label: s.name + ' input',
          unit: signalUnit(s),
        }),
      )
    }
    let map = {},
      value
    const key = (k) => P(id, k)
    const enabledKeys = [operating(id)]
    if (n.op !== 'mixer' && p.mute !== undefined) enabledKeys.push(key('mute'))
    if (p.requires48 !== undefined) {
      const phantomFeeds = []
      for (const e of outgoing) {
        const target = find(g, e.b)
        if (socket(n, e.ap).shared !== 'Phantom' || socket(target, e.bp).shared !== 'Phantom')
          continue
        const ref = P(target.op === 'mixer' ? e.b + '/' + e.bp : e.b, 'phantom')
        if (graph.nodes.has(ref))
          phantomFeeds.push(
            graph.derive(id + ':phantom:' + e.id, [operating(e.b), ref], 'all', {
              edge: e.id,
              label: 'Reverse phantom feed',
            }),
          )
      }
      const phantom = graph.derive(
        id + ':phantom',
        [key('requires48'), ...(p.requires48 ? phantomFeeds : [])],
        {
          text: 'Phantom unnecessary or provided by an operating input',
          run: (r, ...v) => !r || v.some(Boolean),
        },
        { label: 'Phantom requirement met' },
      )
      if (!graph.value(phantom)) warn(id, reg.rules.phantom)
      enabledKeys.push(phantom)
    }
    const enabled = graph.derive(
      id + ':state:audible',
      enabledKeys,
      {
        text: 'Power and phantom available, mute clear',
        run: (power, ...v) =>
          power && (!(p.mute !== undefined && n.op !== 'mixer') || !v.shift()) && v.every(Boolean),
      },
      { label: 'Audio enabled' },
    )
    if (n.op === 'mixer') {
      map = compileMixer(n, graph, rate, reg, warn, record)
      for (const e of incoming)
        if (!find(n.inside, e.bp) && !n.inside.nodes.some((x) => x.input === e.bp))
          warn(id, 'Input has no channel assignment.', e.id)
    } else if (n.op === 'source') value = sourceSignal(n, graph, rate, files, enabled, positions)
    else if (n.op === 'amplifier') {
      for (const s of outputs) {
        if (!loads[id][s.id] || !['out', 'outB'].includes(s.id)) {
          warn(id, 'Amplifier port ' + s.name + ' has no output stage assigned.')
          continue
        }
        const q = loads[id][s.id],
          src = portKey(id, s.id === 'outB' && p.mode === 'Stereo' ? 'b' : 'in')
        const factor = graph.derive(
          q.prefix + 'gain',
          [key('gain'), key('sensitivity'), enabled, q.prefix + 'disabled'],
          {
            text: 'Active × 10^(gain / 20) / sensitivity',
            run: (g, v, on, off) => (on && !off ? lin(g) / v : 0),
          },
          { label: s.name + ' gain' },
        )
        if (graph.nodes.has(src)) {
          const signal = scale(graph, q.prefix + 'signal', src, factor, {
            label: s.name + ' requested voltage',
          })
          map[s.id] = graph.sample(
            q.prefix + 'limited',
            [signal, q.prefix + 'voltage'],
            'Clamp to voltage ceiling',
            (x, ceiling) => () => {
              if (Math.abs(x.value) > ceiling.value) clipping.add(id)
              return bound(x.value, ceiling.value)
            },
            { unit: 'V', label: s.name + ' limited voltage' },
          )
        }
      }
    } else {
      const input = signalSum(graph, id + ':input', inputKeys, {
        label: 'Summed inputs',
        unit: inputs[0] ? signalUnit(inputs[0]) : '',
      })
      if (n.op === 'pass') {
        const factor = graph.derive(
          id + ':attenuation',
          [key('loss')],
          { text: '10^(−loss / 20)', run: (v) => lin(-v) },
          { label: 'Insertion multiplier' },
        )
        for (const s of outputs) {
          const source = s.from ? portKey(id, s.from) : input
          if (graph.nodes.has(source))
            map[s.id] = scale(graph, id + ':path:' + s.id, source, factor, {
              label: s.name + ' pass-through',
            })
        }
      } else {
        let post = chain(graph, id, n, input, rate)
        for (const [i, step] of (n.steps || []).entries()) {
          const amount = graph.input(id + ':step:' + i, step.value, { label: step.op + ' value' })
          post = graph.sample(
            id + ':stepSignal:' + i,
            [post, amount],
            step.op,
            (x, v) => {
              const fn =
                step.op === 'filter'
                  ? graph.processor(id + ':step:' + i, [rate, v.value], () =>
                      processStage('Filters', { lpf: true, lp: v.value }, rate),
                    )
                  : step.op === 'limit'
                    ? (s) => bound(s, lin(v.value))
                    : step.op === 'invert'
                      ? (s) => -s
                      : step.op === 'offset'
                        ? (s) => s + v.value
                        : (s) => s * lin(v.value)
              return () => fn(x.value)
            },
            { label: step.op, meter: true, generator: step.op === 'offset' },
          )
        }
        value = scale(graph, id + ':processed', post, enabled, {
          label: 'Processed signal',
          unit: inputs[0] ? signalUnit(inputs[0]) : '',
        })
      }
    }
    const outputKeys = outputs.map((s) => {
      const signal = map[s.id] || value
      const k = portKey(id, s.id)
      if (graph.nodes.has(k)) return k
      return signalSum(graph, k, signal ? [signal] : [], {
        port: s.id,
        label: s.name + ' output',
        meter: true,
        unit: signalUnit(s),
      })
    })
    if (!outputKeys.length && value) outputKeys.push(value)
    record(id, outputKeys)
    if (n.op === 'sink' && outputKeys.length) {
      const voltage = !!(p.impedance || p.tap)
      const rms = graph.measure(
        id + ':rms',
        voltage ? id + ':input' : outputKeys[0],
        voltage ? Math.SQRT2 : 1,
        voltage ? 'V' : 'FS',
      )
      const signal = inputs[0]?.signal
      let resistance
      if (p.impedance) resistance = P(id, 'impedance')
      if (p.tap && ['70V', '100V'].includes(signal)) {
        const nominal = graph.input(id + ':line', parseFloat(signal), {
          label: 'Rated line',
          unit: 'V',
        })
        resistance = graph.derive(id + ':tapLoad', [nominal, P(id, 'tap')], 'resistance', {
          label: 'Tap impedance',
          unit: 'Ω',
        })
      }
      if (resistance) {
        const delivered = graph.result(
          id + ':delivered',
          [rms, resistance],
          { text: 'P = Vᵣₘₛ² / Z', run: (v, z) => (v * v) / z },
          { label: 'Mean load power', unit: 'W' },
        )
        if (p.speakerSensitivity)
          graph.result(
            id + ':spl',
            [delivered, P(id, 'speakerSensitivity')],
            {
              text: 'Sensitivity + 10 log₁₀(P / 1 W)',
              run: (w, s) => (w > 0 ? s + 10 * Math.log10(w) : null),
            },
            { label: 'SPL estimate at 1 m', unit: 'dB' },
          )
      }
    }
    if (
      outputKeys.length &&
      ((n.op === 'sink' && n.art !== 'scope') || (!outgoing.length && n.op !== 'sink'))
    ) {
      const side = incoming[0]?.ap
      listen.push({
        sink: n.op === 'sink',
        l: graph.get(outputKeys[0]),
        r: graph.get(outputKeys[1] || outputKeys[0]),
        scale: p.impedance || p.tap ? 1 / 50 : 1,
        left: side !== 'r' && side !== 'outB',
        right: side !== 'l' && side !== 'out',
      })
    }
  }
  graph.previous = null
  const sinks = listen.some((s) => s.sink) ? listen.filter((s) => s.sink) : listen
  const fixed = issues.length
  function render(count, collect = true) {
    issues.length = fixed
    clipping.clear()
    graph.begin()
    for (const probe of probes) if (collect) waves[probe.id] = new Float32Array(count)
    const left = new Float32Array(count),
      right = new Float32Array(count)
    for (let j = 0; j < count; j++) {
      graph.tick()
      if (collect) for (const probe of probes) waves[probe.id][j] = probe.l.value
      for (const s of sinks) {
        if (s.left) left[j] += s.l.value * s.scale
        if (s.right) right[j] += s.r.value * s.scale
      }
    }
    graph.finish(count)
    for (const probe of probes) {
      const { id, l, r } = probe
      meters[id][0] = l.peak
      meters[id][1] = r.peak
      const n = resolved.devices.get(id)
      if (
        ['mixer', 'processor', 'channel', 'custom'].includes(n?.op) &&
        Math.max(l.peak, r.peak) >= 1
      )
        warn(id, reg.rules.clip)
      if (n?.params.impedance && graph.measurements[id + ':delivered'] > n.params.watts)
        warn(id, 'Mean block power exceeds speaker rating.')
    }
    for (const id of clipping) warn(id, 'Amplifier voltage clipping.')
    return {
      left,
      right,
      meters,
      waves,
      measurements: graph.measurements,
      issues,
      loads,
      electrical,
      states,
      checks,
      graph,
      resolved: resolved.project,
      peaks: collect ? graph.peaks() : null,
    }
  }
  return {
    render,
    issues,
    meters,
    waves,
    loads,
    electrical,
    states,
    graph,
    checks,
    resolved: resolved.project,
  }
}

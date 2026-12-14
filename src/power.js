import { dc } from './electrical.js'
import { cableSpec } from './compatibility.js'
import { parameter as P } from './dependencies.js'
const units = { current: 'A', voltage: 'V', secondary: 'V', power: 'W' }
export const operating = (id) => id + ':state:operating'
const terminals = (n) => n.ports.filter((p) => p.supply)
export function powerNetwork(g, edges, graph, warn, reg) {
  const values = {},
    devices = new Map(),
    states = {}
  for (const n of g.nodes) {
    if (n.op === 'network') {
      devices.set(n.id, n)
      continue
    }
    if (!n.params.powerMode || n.params.powerMode === 'Internal') continue
    const ports = terminals(n)
    const r = graph.derive(
      n.id + ':power:load',
      [P(n.id, 'nominal'), P(n.id, 'demand')],
      'resistance',
      { label: 'Equivalent load', unit: 'Ω' },
    )
    devices.set(n.id, {
      ...n,
      op: 'network',
      element: 'resistor',
      ports,
      params: { resistance: graph.value(r) },
      load: r,
    })
  }
  const links = edges.filter(
    (e) =>
      devices.has(e.a) &&
      devices.has(e.b) &&
      devices.get(e.a).ports.some((p) => p.id === e.ap) &&
      devices.get(e.b).ports.some((p) => p.id === e.bp),
  )
  const unseen = new Set(devices.keys())
  // Keep unrelated circuits out of the simultaneous solution and causal graph.
  for (const start of unseen) {
    const ids = new Set([start])
    for (const id of ids) {
      unseen.delete(id)
      for (const e of links) if (id === e.a || id === e.b) ids.add(id === e.a ? e.b : e.a)
    }
    const parts = [...ids].map((id) => devices.get(id)),
      wires = links.filter((e) => ids.has(e.a))
    const inputs = []
    for (const n of parts) {
      if (n.load) inputs.push(n.load)
      else
        for (const k of Object.keys(n.params))
          if (!['maxCurrent', 'capacitance', 'inductance'].includes(k)) inputs.push(P(n.id, k))
    }
    const connected = wires.map((e) =>
      graph.input(e.b + ':wire:' + e.id + ':connected', true, {
        label: 'Connected conductor',
        edge: e.id,
        port: e.bp,
      }),
    )
    const solution = graph.derive(
      start + ':network:solution',
      [...inputs, ...connected],
      {
        text: 'Solve Gv + Bi = j and Bᵀv = e simultaneously',
        run: (...v) => {
          let i = 0
          const changed = parts.map((n) => {
            const params = { ...n.params }
            if (n.load) params.resistance = v[i++]
            else
              for (const k of Object.keys(params))
                if (!['maxCurrent', 'inductance', 'capacitance'].includes(k)) params[k] = v[i++]
            return { ...n, params }
          })
          return dc(
            changed,
            wires.filter((e, j) => v[i + j]),
            warn,
          )
        },
      },
      { label: 'Circuit solution', edges: wires.map((e) => e.id) },
    )
    const result = graph.value(solution),
      limits = []
    for (const n of parts) {
      const id = n.id
      if (!result[id]) continue
      values[id] = result[id]
      for (const k of Object.keys(result[id])) {
        const key = id + ':electrical:' + k
        if (k === 'power')
          graph.derive(key, [id + ':electrical:voltage', id + ':electrical:current'], 'power', {
            unit: 'W',
            label: 'Electrical power',
          })
        else
          graph.derive(
            key,
            [solution],
            { text: 'Read ' + k + ' from solved branch', run: (r) => r[id]?.[k] },
            { unit: units[k], label: 'Branch ' + k },
          )
      }
      if ('maxCurrent' in n.params) {
        const ok = graph.derive(
          id + ':power:capacity',
          [id + ':electrical:current', P(id, 'maxCurrent')],
          { text: 'Limit unknown or |I| ≤ limit', run: (i, l) => !l || Math.abs(i) <= l + 1e-9 },
          { label: 'Source within limit' },
        )
        if (!graph.value(ok))
          warn(id, 'Source current limit exceeded. Loads in this circuit are inhibited.')
        limits.push(ok)
      }
    }
    for (const n of parts.filter((n) => n.load)) {
      const id = n.id
      const wired =
        n.ports.length === 2 &&
        n.ports.every((p) =>
          wires.some((e) => (e.a === id && e.ap === p.id) || (e.b === id && e.bp === p.id)),
        )
      const ok = id + ':power:valid'
      if (!wired || !values[id]) {
        graph.input(ok, false, { label: 'Missing or unsolved power connection' })
        warn(id, 'Supply incomplete. Wire both power terminals.')
      } else {
        const constraints = [...limits]
        for (const terminal of n.ports) {
          const attached = wires.filter(
            (e) => (e.a === id && e.ap === terminal.id) || (e.b === id && e.bp === terminal.id),
          )
          for (const e of attached) {
            const spec = cableSpec(e.kind, reg, e)
            // Only a single lead on this terminal has a known branch current.
            for (const field of ['voltage', 'current']) {
              if (field === 'current' && attached.length !== 1) continue
              const key = field === 'voltage' ? 'maxVoltage' : 'maxCurrent'
              const ratings = [spec[key], terminal[key]].filter((r) => r > 0)
              if (!ratings.length) continue
              const prefix = id + ':wire:' + e.id + ':' + terminal.id + ':' + field
              const control = graph.input(prefix + ':limit', Math.min(...ratings), {
                edge: e.id,
                port: terminal.id,
                unit: units[field],
                label: 'Lead and terminal ' + field + ' limit',
              })
              const check = graph.derive(
                prefix + ':ok',
                [id + ':electrical:' + field, control],
                {
                  text: 'Absolute solved branch value ≤ declared limit',
                  run: (x, rating) => Math.abs(x) <= rating + 1e-9,
                },
                { label: 'Supply ' + field + ' within rating', edge: e.id, port: terminal.id },
              )
              constraints.push(check)
              if (!graph.value(check))
                warn(id, 'Solved ' + field + ' exceeds supply cable or terminal rating.', e.id)
            }
          }
        }
        graph.derive(
          ok,
          [id + ':electrical:voltage', P(id, 'nominal'), P(id, 'tolerance'), ...constraints],
          {
            text: '|V − nominal| ≤ nominal × tolerance / 100 and supply ratings respected',
            run: (v, nom, t, ...flags) =>
              Math.abs(v - nom) <= (nom * t) / 100 + 1e-9 && flags.every(Boolean),
          },
          { label: 'Power accepted' },
        )
        if (!graph.value(ok))
          warn(
            id,
            values[id].voltage < 0
              ? 'Reversed DC polarity. Device inhibited.'
              : 'Supply outside operating range or overloaded. Audio inhibited.',
          )
      }
    }
  }
  for (const n of g.nodes.filter((n) => n.op !== 'network')) {
    const keys = []
    if (n.params.enabled !== undefined) keys.push(P(n.id, 'enabled'))
    if (graph.nodes.has(n.id + ':power:valid')) keys.push(n.id + ':power:valid')
    const mode = P(n.id, 'powerMode')
    if (graph.nodes.has(mode)) keys.push(mode)
    graph.derive(operating(n.id), keys, 'all', { label: 'Operating state' })
    states[n.id] = graph.value(operating(n.id))
  }
  return { electrical: values, states }
}
// Load and protection equations produce the same slots the amplifier reads.
export function amplifierLoads(n, edges, nodes, graph, warn) {
  const { params: p, id } = n,
    dist = p.mode.endsWith('V'),
    bridge = p.mode === 'Bridge',
    out = {}
  const key = (k) => P(id, k)
  for (const port of n.ports.filter((a) => a.dir === 'out')) {
    const prefix = id + ':load:' + port.id + ':'
    const loads = edges
      .filter((e) => e.a === id && e.ap === port.id)
      .map((e) => nodes.find((t) => t.id === e.b))
    const voltage = graph.derive(
      prefix + 'voltage',
      dist ? [key('mode')] : [key('mode'), key('watts'), key('minimum')],
      {
        text: dist ? 'Nominal distributed line voltage' : '√(P × Rmin) × bridge factor',
        run: (m, w, r) =>
          m.endsWith('V') ? parseFloat(m) : Math.sqrt(w * r) * (m === 'Bridge' ? 2 : 1),
      },
      { label: port.name + ' ceiling', unit: 'V' },
    )
    const loadKeys = loads.map((a) => P(a.id, dist ? 'tap' : 'impedance'))
    const known = loadKeys.every((k) => graph.nodes.has(k) && graph.value(k) > 0)
    const series = !dist && p.wiring === 'Series'
    const z = prefix + 'z',
      taps = prefix + 'taps'
    if (dist && known)
      graph.derive(taps, loadKeys, 'sum', { label: port.name + ' total demand', unit: 'W' })
    if (!known) warn(id, 'Unknown load impedance or power tap.')
    if (known && loadKeys.length) {
      if (dist)
        graph.derive(z, [voltage, taps], 'resistance', { label: port.name + ' load', unit: 'Ω' })
      else
        graph.derive(
          z,
          [key('wiring'), ...loadKeys],
          {
            text: series ? 'R = Σ Rᵢ' : 'R = 1 / Σ(1/Rᵢ)',
            run: (w, ...r) =>
              w === 'Series' ? r.reduce((a, b) => a + b, 0) : 1 / r.reduce((a, b) => a + 1 / b, 0),
          },
          { label: port.name + ' load', unit: 'Ω' },
        )
    } else graph.input(z, null, { label: 'Load unknown' })
    const overload = prefix + 'overload'
    if (!known) graph.input(overload, true, { label: 'Unspecified load' })
    else if (dist)
      graph.derive(
        overload,
        [taps, key('watts')],
        { text: 'Total demand > rated power', run: (t, w) => t > w },
        { label: 'Excess demand' },
      )
    else
      graph.derive(
        overload,
        [z, key('minimum'), key('mode')],
        {
          text: 'Z < minimum × bridge factor',
          run: (z, r, m) => z !== null && z < r * (m === 'Bridge' ? 2 : 1),
        },
        { label: 'Low impedance' },
      )
    const disabled = graph.derive(
      prefix + 'disabled',
      [overload, key('protection'), key('mode')],
      {
        text: 'Protected overload or unavailable output',
        run: (o, b, m) => (o && b) || (port.id === 'outB' && !['Stereo', 'Parallel'].includes(m)),
      },
      { label: port.name + ' inhibited' },
    )
    if ((bridge || dist) && port.id === 'outB' && loads.length)
      warn(id, 'Output B is inactive in this mode.')
    if (known && graph.value(overload))
      warn(id, dist ? 'Tap sum exceeds line rating.' : 'Load below minimum impedance.')
    out[port.id] = {
      voltage: graph.value(voltage),
      z: graph.value(z),
      taps: graph.nodes.get(taps)?.value ?? null,
      disabled: graph.value(disabled),
      series,
      prefix,
    }
  }
  return out
}

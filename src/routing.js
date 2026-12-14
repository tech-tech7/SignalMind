import { parameter as P, portKey } from './dependencies.js'
import { chain, lin } from './dsp.js'
import { find, socket } from './model.js'
import { compatibility } from './compatibility.js'
import { operating } from './power.js'

export const taps = [
  'Pre',
  'Post',
  'Input',
  'Preamp',
  'Filters',
  'EQ',
  'Gate',
  'Compressor',
  'Limiter',
]
export function signalSum(graph, key, sources, meta = {}) {
  return graph.sample(
    key,
    sources,
    sources.length ? 'Σ active signal inputs' : 'No active inputs · silence',
    (...inputs) => {
      if (inputs.length === 1) return () => inputs[0].value
      return () => {
        let y = 0
        for (let i = 0; i < inputs.length; i++) y += inputs[i].value
        return y
      }
    },
    meta,
  )
}
export function scale(graph, key, input, gain, meta = {}) {
  const active = !!graph.value(gain)
  return graph.sample(
    key,
    active ? [input, gain] : [gain],
    active ? 'sample × amplitude' : 'Zero gain · path closed',
    (x, g) => (g ? () => x.value * g.value : () => 0),
    meta,
  )
}
function tapFor(edge, from) {
  const tap = edge.send?.tap || 'Post'
  return tap === 'Linked' ? (from.params.pre ? 'Pre' : 'Post') : tap
}
// No named buses or channel count are assumed here. The same scheduler
// handles a direct output, a matrix of bus feeds or an arbitrary send.
export function compileMixer(n, graph, rate, reg, warn, record) {
  const id = n.id,
    sub = n.inside,
    active = graph.value(operating(id))
  const sources = new Map(),
    outputs = {}
  const channels = sub.nodes.filter((x) => x.op === 'channel')
  const solos = channels.map((c) => P(id + '/' + c.id, 'solo'))
  const anySolo = graph.derive(id + ':solo', solos, 'any', { label: 'Solo active' })
  for (const c of channels) {
    const owner = id + '/' + c.id,
      key = (k) => P(owner, k)
    const input = portKey(id, c.id)
    if (!graph.nodes.has(input)) {
      warn(owner, 'Strip input has no mapped mixer port.')
      continue
    }
    const raw = graph.sample(
      owner + ':stage:Input',
      active ? [input, operating(id)] : [operating(id)],
      'Console input gated by power',
      (x, on) => () => (on ? x.value : 0),
      { label: 'Input', meter: true },
    )
    const processed = chain(graph, owner, c, raw, rate)
    const enabled = graph.derive(
      owner + ':open',
      [key('mute'), key('solo'), anySolo],
      {
        text: 'Unmuted and included in solo selection',
        run: (mute, solo, any) => !mute && (!any || solo),
      },
      { label: 'Channel open' },
    )
    const pre = scale(graph, owner + ':stage:Pre', processed, enabled, {
      label: 'Pre-fader',
      meter: true,
    })
    const fader = graph.derive(
      owner + ':level',
      [key('fader'), key('dcaOn'), ...(c.params.dcaOn ? [P(id, 'dca')] : [])],
      {
        text: 'Fader amplitude × assigned DCA amplitude',
        run: (f, on, d) => lin(f) * (on ? lin(d) : 1),
      },
      { label: 'Fader multiplier', unit: '×' },
    )
    const post = scale(graph, owner + ':stage:Post', pre, fader, {
      label: 'Post-fader',
      meter: true,
    })
    sources.set(c.id, { Pre: [pre], Post: [post], enabled })
    record(owner, [post])
  }
  for (const c of sub.nodes.filter((x) => x.op === 'inlet')) {
    const input = portKey(id, c.input)
    if (graph.nodes.has(input)) {
      sources.set(c.id, { Pre: [input], Post: [input] })
      record(id + '/' + c.id, [input])
    }
  }
  const pending = sub.nodes.filter((c) => c.op === 'junction')
  const routes = sub.edges.filter((e) => {
    const a = find(sub, e.a),
      b = find(sub, e.b)
    const issue = compatibility(socket(a, e.ap), socket(b, e.bp), e.kind, reg, e)
    if (issue || b?.op !== 'junction') {
      warn(id + '/' + e.b, issue || 'Internal signals must terminate on a mix bus.', e.id)
      return false
    }
    return true
  })
  while (pending.length) {
    const index = pending.findIndex((b) =>
      routes
        .filter((e) => e.b === b.id && e.send?.enabled !== false)
        .every((e) => sources.has(e.a)),
    )
    if (index < 0) {
      for (const b of pending) warn(id + '/' + b.id, reg.rules.feedback)
      break
    }
    const [bus] = pending.splice(index, 1),
      owner = id + '/' + bus.id
    const width = Math.max(1, bus.outputs?.length || 1)
    const incoming = routes.filter((e) => e.b === bus.id)
    const channelsOut = Array.from({ length: width }, (_, side) => {
      const suffix = width === 1 ? '' : side ? ' R' : ' L',
        busKey = owner + ':bus:' + side
      const paths = []
      for (const e of incoming) {
        const from = find(sub, e.a),
          src = sources.get(e.a),
          send = e.send || {},
          routeID = id + ':route:' + e.id
        const key = (k) => P(id + '/' + from.id, k)
        const ensure = (k, v) =>
          graph.nodes.has(routeID + ':' + k)
            ? routeID + ':' + k
            : graph.input(routeID + ':' + k, v, { label: from.name + ' · ' + k, owner, edge: e.id })
        const enabled = ensure('enabled', send.enabled !== false)
        const gain = ensure('gain', send.gain ?? 0)
        const loss = ensure('loss', e.loss)
        const tapKey = ensure('tap', send.tap || 'Post')
        const tap = tapFor(e, from)
        const guardKeys = [enabled]
        if (send.when) guardKeys.push(key(send.when))
        if (send.whenMixer) guardKeys.push(P(id, send.whenMixer))
        if (send.unlessMixer) guardKeys.push(P(id, send.unlessMixer))
        if (guardKeys.some((k) => !graph.nodes.has(k))) {
          warn(owner, 'Missing route control.', e.id)
          continue
        }
        const on = graph.derive(
          routeID + ':active:' + side,
          guardKeys,
          {
            text: 'All send switches open',
            run: (...v) => {
              if (send.unlessMixer) v[v.length - 1] = !v.at(-1)
              return v.every(Boolean)
            },
          },
          { owner, label: from.name + ' send open' + suffix, edge: e.id },
        )
        const routeKey = routeID + ':signal:' + side
        const meta = {
          label: from.name + ' to ' + bus.name + suffix,
          owner,
          edge: e.id,
          meter: true,
        }
        if (!graph.value(on) || !active) {
          graph.sample(routeKey, [on, operating(id)], 'Route disabled', () => () => 0, meta)
          paths.push(routeKey)
          continue
        }
        const keys = src?.[tap] || [id + '/' + from.id + ':stage:' + tap]
        if (!keys.every((k) => graph.nodes.has(k))) {
          warn(owner, 'Unavailable tap ' + tap, e.id)
          continue
        }
        const isPan = send.pan && width === 2 && from.op === 'channel'
        const level = send.level ? key(send.level) : null
        if (level && !graph.nodes.has(level)) {
          warn(owner, 'Missing send level.', e.id)
          continue
        }
        const amp = graph.derive(
          routeID + ':multiplier:' + side,
          [gain, loss, ...(level ? [level] : []), ...(isPan ? [key('pan')] : [])],
          {
            text: 'Amplitude(send) × amplitude(−loss) × level × pan coefficient',
            run: (g, l, ...values) => {
              const volume = level ? lin(values.shift()) : 1
              const angle = (((values[0] ?? 0) + 100) * Math.PI) / 400
              const coeff = isPan ? (side ? Math.sin(angle) : Math.cos(angle)) : 1
              return lin(g) * lin(-l) * volume * (coeff < 1e-12 ? 0 : coeff)
            },
          },
          { owner, edge: e.id, label: 'Send multiplier' + suffix, unit: '×' },
        )
        const chosen = keys.length > 1 && width > 1 ? [keys[side]] : keys
        const gate = !src[tap] && src.enabled ? src.enabled : null
        const audible = graph.value(amp) !== 0 && (!gate || graph.value(gate))
        const controls = [
          on,
          amp,
          tapKey,
          ...(send.tap === 'Linked' ? [key('pre')] : []),
          ...(gate ? [gate] : []),
        ]
        graph.sample(
          routeKey,
          [...controls, ...(audible ? chosen : [])],
          audible ? tap + ' tap × send multiplier' : 'Silent tap',
          (...parents) => {
            const inputs = parents.slice(controls.length)
            return () => {
              let sum = 0
              for (let j = 0; j < inputs.length; j++) sum += inputs[j].value
              return inputs.length ? (sum * parents[1].value) / inputs.length : 0
            }
          },
          meta,
        )
        paths.push(routeKey)
      }
      let pre = signalSum(graph, busKey + ':sum', paths, {
        owner,
        label: 'Bus sum' + suffix,
        meter: true,
      })
      if (bus.delayKey) {
        pre = graph.sample(
          busKey + ':delay',
          [pre, P(id, bus.delayKey)],
          'y[n] = x[n − round(fs × delay / 1000)]',
          (src, ms) => {
            const delay = graph.processor(busKey + ':delay', [rate, ms.value], () => {
              const ring = new Float32Array(
                Math.max(1, Math.min(rate * 2, Math.round((rate * ms.value) / 1000))),
              )
              let i = 0
              return (x) => {
                const y = ring[i]
                ring[i] = x
                i = (i + 1) % ring.length
                return y
              }
            })
            return () => delay(src.value)
          },
          { owner, label: 'Delay' + suffix, meter: true },
        )
      }
      if (bus.inserts?.length)
        pre = chain(graph, owner, bus, pre, rate, bus.inserts, busKey, suffix)
      const params = [P(owner, 'gain'), P(owner, 'mute'), operating(id)]
      for (const k of ['level', 'muteKey', 'balance']) if (bus[k]) params.push(P(id, bus[k]))
      const level = graph.derive(
        busKey + ':amplitude',
        params,
        {
          text: 'Unmuted bus gain × output level × balance',
          run: (g, mute, power, ...v) => {
            const gain = bus.level ? lin(v.shift()) : 1,
              off = bus.muteKey ? v.shift() : false
            const angle = (((v[0] ?? 0) + 100) * Math.PI) / 400
            const coeff = bus.balance ? (side ? Math.sin(angle) : Math.cos(angle)) * Math.SQRT2 : 1
            return mute || off || !power || coeff < 1e-12 ? 0 : lin(g) * gain * coeff
          },
        },
        { owner, label: 'Bus gain' + suffix },
      )
      const post = scale(graph, busKey + ':post', pre, level, {
        owner,
        label: 'Post-fader' + suffix,
        meter: true,
      })
      if (bus.outputs?.[side]) outputs[bus.outputs[side]] = post
      return { pre, post }
    })
    const Post = channelsOut.map((a) => a.post),
      Pre = channelsOut.map((a) => a.pre)
    sources.set(bus.id, { Pre, Post })
    record(owner, Post)
  }
  return outputs
}

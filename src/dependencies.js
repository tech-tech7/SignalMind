// A graph of scalar equations and sample equations. The edges used by the
// evaluator are also the edges exposed to the inspector. No script evaluation.
export const parameter = (id, key) => id + ':param:' + key
export const portKey = (id, key) => id + ':port:' + key
export const equations = {
  identity: { text: 'y = x', run: (x) => x },
  amplitude: {
    text: 'a = 10^(dB / 20), off at −90 dB',
    run: (db) => (db <= -90 ? 0 : 10 ** (db / 20)),
  },
  sum: { text: 'y = Σ x', run: (...v) => v.reduce((a, b) => a + b, 0) },
  multiply: { text: 'y = Π x', run: (...v) => v.reduce((a, b) => a * b, 1) },
  ratio: {
    text: 'y = a / b',
    run: (a, b) => {
      if (!b) throw Error('Division by zero')
      return a / b
    },
  },
  power: { text: 'P = V × I', run: (v, i) => v * i },
  resistance: { text: 'R = V² / P', run: (v, p) => v ** 2 / p },
  parallel: { text: 'R = 1 / Σ (1 / Rᵢ)', run: (...z) => 1 / z.reduce((a, b) => a + 1 / b, 0) },
  scale: { text: 'y = x × factor + offset', run: (v, f, b) => v * f + b },
  all: { text: 'All requirements must hold', run: (...values) => values.every(Boolean) },
  any: { text: 'At least one input is active', run: (...values) => values.some(Boolean) },
}
export class PropertyGraph {
  constructor(previous) {
    this.previous = previous
    this.memory = new Map()
    this.nodes = new Map()
    this.program = []
    this.signals = []
    this.observers = []
    this.results = []
    this.measurements = {}
  }
  // Reuse only the processor state, never graph nodes from a prior snapshot.
  processor(key, config, make) {
    const signature = JSON.stringify(config)
    const cached = this.previous?.get(key)
    const state = cached?.signature === signature ? cached : { signature, apply: make() }
    this.memory.set(key, state)
    return state.apply
  }
  get(key) {
    const node = this.nodes.get(key)
    if (!node) throw Error('Missing graph input ' + key)
    return node
  }
  value(key) {
    return this.get(key).value
  }
  add(id, inputs, meta) {
    if (this.nodes.has(id)) throw Error('Duplicate graph output ' + id)
    const parents = inputs.map((key) => this.get(key))
    const node = {
      id,
      owner: id.split(':')[0],
      label: id.split(':').at(-1),
      unit: '',
      inputs,
      outputs: [],
      parents,
      index: this.nodes.size,
      ...meta,
    }
    this.nodes.set(id, node)
    for (const p of new Set(parents)) p.outputs.push(id)
    return node
  }
  input(id, value, meta = {}) {
    this.add(id, [], { kind: 'input', value, ...meta })
    return id
  }
  derive(id, inputs, operation, meta = {}) {
    const op = typeof operation === 'string' ? equations[operation] : operation
    if (!op?.run) throw Error('Unknown operation ' + operation)
    const node = this.add(id, inputs, { kind: 'equation', formula: op.text, ...meta })
    node.compute = () => op.run(...node.parents.map((p) => p.value))
    node.value = node.compute()
    return id
  }
  // Signal equations are compiled once per topology. The returned closure reads
  // the same parent slots every frame. Scalar coefficients stay outside the loop.
  sample(id, inputs, text, prepare, meta = {}) {
    const node = this.add(id, inputs, { kind: 'signal', formula: text, value: 0, peak: 0, ...meta })
    node.prepare = () => prepare(...node.parents)
    node.tick = node.prepare()
    node.silent = !meta.generator && !node.parents.some((n) => n.kind === 'signal' && !n.silent)
    this.signals.push(node)
    if (!node.silent) this.program.push(node)
    return id
  }
  trace(roots, back = false) {
    const seen = new Set((Array.isArray(roots) ? roots : [roots]).filter((k) => this.nodes.has(k)))
    for (const id of seen) for (const to of this.get(id)[back ? 'inputs' : 'outputs']) seen.add(to)
    return seen
  }
  // For scalar-only clients. The system compiler rebuilds structural switches
  // from a new project snapshot so disabled edges also disappear from traces.
  set(id, value) {
    const node = this.get(id)
    if (node.kind !== 'input') throw Error('Only independent inputs are writable')
    const affected = [...this.trace(id)].map((k) => this.get(k)).sort((a, b) => a.index - b.index)
    const old = affected.map((n) => [n, n.value, n.tick])
    try {
      node.value = value
      for (const n of affected) {
        if (n.compute) n.value = n.compute()
        if (n.prepare) n.tick = n.prepare()
      }
    } catch (e) {
      for (const [n, v, t] of old) {
        n.value = v
        n.tick = t
      }
      throw e
    }
    return affected.map((n) => n.id)
  }
  measure(id, input, factor = 1, unit = '') {
    const source = this.get(input)
    const n = this.add(id, [input], {
      kind: 'measurement',
      value: 0,
      label: 'Block RMS',
      unit,
      formula: factor === 1 ? '√mean(x²)' : '√(2 × mean(x²)) for sine-normalized voltage',
    })
    this.observers.push({ source, n, factor, sum: 0 })
    return id
  }
  result(id, inputs, op, meta) {
    this.derive(id, inputs, op, { ...meta, kind: 'measurement' })
    this.results.push(this.get(id))
    return id
  }
  begin() {
    for (const n of this.program) n.peak = 0
    for (const o of this.observers) o.sum = 0
  }
  finish(count) {
    for (const o of this.observers)
      this.measurements[o.n.id] = o.n.value = o.factor * Math.sqrt(o.sum / Math.max(1, count))
    for (const n of this.results) this.measurements[n.id] = n.value = n.compute()
  }

  tick() {
    const program = this.program
    for (let i = 0; i < program.length; i++) {
      const n = program[i]
      n.value = n.tick()
      const peak = Math.abs(n.value)
      if (peak > n.peak) n.peak = peak
    }
    for (const o of this.observers) o.sum += o.source.value * o.source.value
  }
  peaks() {
    return Object.fromEntries(this.signals.map((n) => [n.id, n.peak]))
  }
}
export function indexDevices(g, prefix = '', index = new Map()) {
  for (const n of g.nodes) {
    const id = prefix + n.id
    index.set(id, n)
    indexDevices(n.inside, id + '/', index)
  }
  return index
}
// Formula bindings are allowlisted and dimension checked. They live in JSON
// separately from the stored fallback values, which are restored on unlink.
export function resolveProperties(project, reg, graph) {
  const copy = structuredCloneSafe(project),
    devices = indexDevices(copy),
    pending = new Set()
  const refs = new Map()
  for (const [id, n] of devices)
    for (const [key, v] of Object.entries(n.params)) {
      refs.set(parameter(id, key), { id, n, key, v, def: reg.properties[key] || {} })
    }
  const bindings = project.bindings || {}
  function resolve(k) {
    if (graph.nodes.has(k)) return k
    if (pending.has(k)) throw Error('Circular property binding at ' + k)
    const record = refs.get(k)
    if (!record) throw Error('Missing property ' + k)
    const { id, n, key, v, def } = record
    const meta = { owner: id, key, label: def.title || key, unit: def.unit || '' }
    const bind = bindings[k]
    if (!bind) return graph.input(k, v, meta)
    pending.add(k)
    const src = refs.get(bind.source)
    if (!src || typeof src.v !== 'number' || typeof v !== 'number' || src.def.unit !== def.unit)
      throw Error('Binding requires numeric properties with matching units')
    if (!Number.isFinite(bind.factor) || !Number.isFinite(bind.offset))
      throw Error('Invalid binding coefficients')
    const f = graph.input(k + ':factor', bind.factor, { label: 'Factor' }),
      b = graph.input(k + ':offset', bind.offset, { label: 'Offset', unit: meta.unit })
    graph.derive(
      k,
      [resolve(bind.source), f, b],
      {
        text: 'y = clamp(x × factor + offset, min, max)',
        run: (...args) =>
          Math.max(def.min ?? -1e7, Math.min(def.max ?? 1e7, equations.scale.run(...args))),
      },
      meta,
    )
    n.params[key] = graph.value(k)
    pending.delete(k)
    return k
  }
  for (const k of refs.keys()) resolve(k)
  for (const k of Object.keys(bindings))
    if (!refs.has(k)) throw Error('Missing binding target ' + k)
  return { project: copy, devices }
}
function structuredCloneSafe(p) {
  // Worklets receive their own structured clone via postMessage.
  return p.bindings && Object.keys(p.bindings).length ? JSON.parse(JSON.stringify(p)) : p
}

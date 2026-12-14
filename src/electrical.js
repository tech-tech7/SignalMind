// Resistive steady-state analysis. Each isolated network gets its own reference.
export const parallel = (loads) => 1 / loads.reduce((s, r) => s + 1 / r, 0)
export const series = (loads) => loads.reduce((s, r) => s + r, 0)
export function solve(A, b) {
  const m = A.map((row, i) => [...row, b[i]])
  for (let k = 0; k < m.length; k++) {
    let pivot = k
    for (let i = k + 1; i < m.length; i++) if (Math.abs(m[i][k]) > Math.abs(m[pivot][k])) pivot = i
    ;[m[pivot], m[k]] = [m[k], m[pivot]]
    let d = m[k][k]
    if (Math.abs(d) < 1e-12)
      throw Error('Singular circuit. Check floating terminals or conflicting sources.')
    m[k] = m[k].map((v) => v / d)
    m.forEach((r, i) => {
      if (i !== k) {
        const c = r[k]
        for (let j = k; j <= m.length; j++) r[j] -= c * m[k][j]
      }
    })
  }
  return m.map((r) => r.at(-1))
}
function unions() {
  const p = new Map()
  const root = (x) => {
    if (!p.has(x)) p.set(x, x)
    while (x !== p.get(x)) x = p.get(x)
    return x
  }
  return { root, join: (a, b) => p.set(root(a), root(b)) }
}
// Separate equations per galvanically connected island. A transformer
// adds a voltage constraint and a common current unknown across islands.
export function dc(nodes, edges, warn) {
  const nets = unions(),
    islands = unions(),
    result = {},
    branches = [],
    open = []
  for (const e of edges) nets.join(e.a + ':' + e.ap, e.b + ':' + e.bp)
  const link = (n, a, b, fields = {}) => {
    islands.join(a, b)
    branches.push({ n, a, b, ...fields })
  }
  for (const n of nodes.filter((x) => x.op === 'network')) {
    const [a, b, c, d] = n.ports.map((p) => nets.root(n.id + ':' + p.id)),
      { params: t, element: k } = n
    if (!a || !b) {
      warn(n.id, 'Two terminals are required.')
      continue
    }
    const ac = n.ports[0].signal === 'AC'
    if (
      n.ports.some((p) => p.signal !== n.ports[0].signal) ||
      !['AC', 'DC'].includes(n.ports[0].signal)
    ) {
      warn(n.id, 'Select one electrical domain for all terminals.')
      continue
    }
    if (k === 'transformer') {
      if (!ac || !c || !d) {
        warn(n.id, 'Transformer requires four AC terminals.')
        continue
      }
      islands.join(c, d)
      link(n, a, b, { c, d, ratio: t.turns })
      continue
    }
    if (
      (ac && ['capacitor', 'inductor', 'diode', 'transistor', 'battery', 'supply'].includes(k)) ||
      (!ac && k === 'ac')
    ) {
      warn(n.id, 'This element is outside the resistive RMS solver.')
      continue
    }
    if (k === 'capacitor' || (['switch', 'relay'].includes(k) && !t.closed)) {
      open.push({ a, b, n })
      continue
    }
    if (['battery', 'supply', 'ac'].includes(k)) {
      if (a === b) {
        warn(n.id, 'Shorted ideal voltage source.')
        continue
      }
      link(n, a, b, { source: true })
    } else if (k === 'diode')
      link(n, a, b, { nonlinear: true, on: false, r: t.onResistance, vf: t.drop })
    else if (k === 'transistor') {
      // Threshold switch approximation. Base and collector are referenced to E.
      link(n, b, c, { base: true, nonlinear: true, on: false, r: 100, vf: t.drop })
      link(n, a, c, { control: b, nonlinear: true, on: false, r: t.onResistance, vf: 0 })
    } else link(n, a, b, { r: k === 'meter' ? 1e7 : (t.resistance ?? 0.001) })
  }
  const refs = new Set(
    branches.flatMap((q) => [islands.root(q.a), ...(q.c ? [islands.root(q.c)] : [])]),
  )
  const ids = [
    ...new Set(branches.flatMap((q) => [q.a, q.b, q.c, q.d].filter((s) => s && !refs.has(s)))),
  ]
  const sources = branches.filter((q) => q.source || q.ratio)
  const size = ids.length + sources.length
  if (size > 300) {
    warn(branches[0].n.id, 'Circuit exceeds 300 simultaneous unknowns.')
    return result
  }
  for (let iteration = 0; iteration < 32; iteration++) {
    const A = Array.from({ length: size }, () => Array(size).fill(0)),
      rhs = Array(size).fill(0)
    const stamp = (a, b, v) => {
      if (a >= 0 && b >= 0) A[a][b] += v
    }
    for (const q of branches) {
      const i = ids.indexOf(q.a),
        j = ids.indexOf(q.b)
      if (q.source || q.ratio) {
        const k = ids.length + sources.indexOf(q)
        const pin = (i, v) => {
          stamp(i, k, v)
          stamp(k, i, v)
        }
        if (q.ratio) {
          pin(i, -q.ratio)
          pin(j, q.ratio)
          pin(ids.indexOf(q.c), 1)
          pin(ids.indexOf(q.d), -1)
        } else {
          pin(i, 1)
          pin(j, -1)
          rhs[k] = q.n.params.voltage
        }
      } else {
        q.g = q.nonlinear && !q.on ? 1e-10 : 1 / q.r
        const offset = q.on ? q.vf * q.g : 0
        stamp(i, i, q.g)
        stamp(j, j, q.g)
        stamp(i, j, -q.g)
        stamp(j, i, -q.g)
        if (i >= 0) rhs[i] += offset
        if (j >= 0) rhs[j] -= offset
      }
    }
    let sol
    try {
      sol = solve(A, rhs)
    } catch (e) {
      warn(branches[0]?.n.id, e.message)
      return {}
    }
    const voltage = (a, b) => (sol[ids.indexOf(a)] ?? 0) - (sol[ids.indexOf(b)] ?? 0)
    let changed = false
    for (const q of branches.filter((x) => x.nonlinear)) {
      const on = voltage(q.control || q.a, q.b) > q.n.params.drop
      if (q.on !== on) {
        q.on = on
        changed = true
      }
    }
    if (changed) continue
    for (const q of branches) {
      if (q.base) continue
      const v = voltage(q.a, q.b),
        u = sol[ids.length + sources.indexOf(q)]
      const current = q.source ? u : q.ratio ? -u * q.ratio : (v - (q.on ? q.vf : 0)) * q.g
      result[q.n.id] = {
        voltage: v,
        current,
        power: v * current,
        ...(q.ratio ? { secondary: voltage(q.c, q.d) } : {}),
      }
    }
    for (const { a, b, n } of open)
      result[n.id] = {
        current: 0,
        ...(islands.root(a) === islands.root(b) ? { voltage: voltage(a, b) } : {}),
      }
    return result
  }
  warn(
    branches.find((q) => q.nonlinear).n.id,
    'Piecewise model did not converge. All circuit results withheld.',
  )
  return {}
}
export function loading(amp, edges, nodes, warn) {
  const p = amp.params,
    dist = p.mode.endsWith('V'),
    bridge = p.mode === 'Bridge'
  const out = {}
  for (const port of amp.ports.filter((a) => a.dir === 'out')) {
    const loads = edges
      .filter((e) => e.a === amp.id && e.ap === port.id)
      .map((e) => nodes.find((n) => n.id === e.b)?.params)
    const voltage = dist ? parseFloat(p.mode) : Math.sqrt(p.watts * p.minimum) * (bridge ? 2 : 1)
    const total = loads.reduce((s, x) => s + (x?.tap || 0), 0)
    const list = loads.map((x) => (dist ? voltage ** 2 / x.tap : x.impedance))
    const known = list.every((x) => x > 0 && isFinite(x))
    const z =
      known && list.length
        ? dist || p.wiring === 'Parallel'
          ? parallel(list)
          : series(list)
        : null
    if (!known) warn(amp.id, 'Unknown load impedance or power tap.')
    const overload = dist ? total > p.watts : z !== null && z < p.minimum * (bridge ? 2 : 1)
    const disabled = (bridge || dist) && port.id === 'outB'
    if (disabled && loads.length) warn(amp.id, 'Output B is inactive in this mode.')
    if (overload)
      warn(amp.id, dist ? 'Tap sum exceeds line rating.' : 'Load below minimum impedance.')
    out[port.id] = {
      voltage,
      z,
      taps: dist ? total : null,
      disabled: disabled || !!(overload && p.protection),
      series: !dist && p.wiring === 'Series',
    }
  }
  return out
}

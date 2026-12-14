import { uid, find, socket, clone, library, blocks } from './model.js'
export function toGroup(g, ids) {
  const nodes = g.nodes.filter((n) => ids.includes(n.id))
  const edges = g.edges.filter((e) => ids.includes(e.a) && ids.includes(e.b))
  const n = {
    id: uid(),
    name: 'Device group',
    op: 'group',
    art: 'group',
    type: 'Composite',
    category: 'Custom',
    params: {},
    ports: [],
    panel: [],
    inside: { nodes, edges },
    x: Math.min(...nodes.map((x) => x.x)),
    y: Math.min(...nodes.map((x) => x.y)),
  }
  g.nodes = g.nodes.filter((x) => !nodes.includes(x))
  g.edges = g.edges.filter((e) => !edges.includes(e))
  for (const child of nodes) {
    child.x -= n.x
    child.y -= n.y
    for (const p of child.ports) {
      const id = uid()
      for (const e of g.edges) {
        if (e.a === child.id && e.ap === p.id) {
          e.a = n.id
          e.ap = id
        }
        if (e.b === child.id && e.bp === p.id) {
          e.b = n.id
          e.bp = id
        }
      }
      n.ports.push({ ...p, id, name: child.name + ' · ' + p.name, binding: child.id + ':' + p.id })
    }
  }
  g.nodes.push(n)
  return n
}
export function validate(p) {
  const fail = () => {
    throw Error('Invalid SignalMind project. Check devices, ports, registry and routing.')
  }
  if (
    !p ||
    typeof p.name !== 'string' ||
    ![44100, 48000, 96000].includes(p.rate) ||
    !Array.isArray(p.events) ||
    !p.custom ||
    !p.registry
  )
    fail()
  const reg = library(p)
  const safe = (x, depth = 0) => {
    if (depth > 45) fail()
    if (x && typeof x === 'object')
      for (const [k, v] of Object.entries(x)) {
        if (['__proto__', 'prototype', 'constructor'].includes(k)) fail()
        safe(v, depth + 1)
      }
  }
  safe(p)
  for (const [k, v] of Object.entries(p.registry)) {
    if (!Object.hasOwn(reg, k) || typeof v !== 'object' || !v) fail()
    for (const [id, a] of Object.entries(v)) {
      if (!id || id.length > 80 || id in Object.prototype) fail()
      if (['cables', 'pinouts', 'operations'].includes(k)) {
        if (!Array.isArray(a) || !a.every((x) => typeof x === 'string')) fail()
      } else if (k === 'connectors') {
        if (
          typeof a.geometry !== 'string' ||
          !Number.isInteger(a.pins) ||
          a.pins < 1 ||
          a.pins > 512
        )
          fail()
      } else if (k === 'properties') {
        if (
          typeof a.title !== 'string' ||
          (a.options &&
            (!Array.isArray(a.options) || a.options.some((x) => typeof x !== 'string'))) ||
          (a.unit != null && typeof a.unit !== 'string')
        )
          fail()
      } else if (typeof a !== 'string') fail()
    }
  }
  let count = 0
  const str = (x) => typeof x === 'string'
  const id = (x) => str(x) && /^[\w-]+$/.test(x) && !(x in Object.prototype)
  function check(g) {
    if (
      !Array.isArray(g.nodes) ||
      !Array.isArray(g.edges) ||
      new Set(g.nodes.map((n) => n.id)).size !== g.nodes.length
    )
      fail()
    for (const n of g.nodes) {
      if (
        ++count > 400 ||
        !id(n.id) ||
        ![n.name, n.op, n.type, n.art, n.category].every(str) ||
        !Number.isFinite(n.x) ||
        !Number.isFinite(n.y) ||
        !n.params ||
        !Array.isArray(n.panel) ||
        !Array.isArray(n.ports)
      )
        fail()
      if (
        ![...Object.keys(reg.operations), 'group'].includes(n.op) ||
        n.panel.some((x) => !str(x)) ||
        !id(n.art)
      )
        fail()
      for (const attr of ['references', 'provenance'])
        if (n[attr] && Object.values(n[attr]).some((v) => !str(v))) fail()
      if (n.op === 'amplifier' && typeof n.params.mode !== 'string') fail()
      for (const [k, v] of Object.entries(n.params))
        if (
          !['number', 'boolean', 'string'].includes(typeof v) ||
          (typeof v === 'number' &&
            (!isFinite(v) ||
              v < (reg.properties[k]?.min ?? -1e7) ||
              v > (reg.properties[k]?.max ?? 1e7)))
        )
          fail()
      if (
        n.op === 'mixer' &&
        (!Number.isFinite(n.params.delay) ||
          n.params.delay > 500 ||
          n.params.delay < 1 ||
          !find(n.inside, 'sum'))
      )
        fail()
      if (
        n.order &&
        (!Array.isArray(n.order) ||
          n.order.length !== blocks.length ||
          !blocks.every((b) => n.order.includes(b)))
      )
        fail()
      if (
        n.steps &&
        (!Array.isArray(n.steps) || n.steps.some((s) => !Number.isFinite(s.value) || !str(s.op)))
      )
        fail()
      for (const s of n.ports)
        if (
          !id(s.id) ||
          ![s.name, s.connector, s.signal, s.dir, s.protocol, s.gender, s.role].every(str) ||
          (s.binding != null && !str(s.binding)) ||
          !Number.isFinite(s.channels) ||
          !Object.hasOwn(reg.signals, s.signal) ||
          !Object.hasOwn(reg.connectors, s.connector)
        )
          fail()
      if (new Set(n.ports.map((a) => a.id)).size !== n.ports.length) fail()
      check(n.inside)
    }
    for (const e of g.edges)
      if (
        !socket(find(g, e.a), e.ap) ||
        !socket(find(g, e.b), e.bp) ||
        !id(e.id) ||
        !str(e.kind) ||
        (e.kind !== 'Auto' && !Object.hasOwn(reg.cables, e.kind)) ||
        !Number.isFinite(e.loss) ||
        e.loss < 0 ||
        e.loss > 90
      )
        fail()
  }
  check(p)
  for (const n of Object.values(p.custom)) check({ nodes: [n], edges: [] })
  for (const ev of p.events)
    if (
      (ev.k === 'delay' && (!Number.isFinite(ev.value) || ev.value > 500 || ev.value < 1)) ||
      ev.k === 'mode' ||
      !id(ev.id) ||
      !Number.isFinite(ev.time) ||
      !Array.isArray(ev.path) ||
      !ev.path.every(id) ||
      !id(ev.node) ||
      !id(ev.k) ||
      !['number', 'boolean', 'string'].includes(typeof ev.value)
    )
      fail()
  return p
}

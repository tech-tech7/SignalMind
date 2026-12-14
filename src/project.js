import { compile } from './engine.js'
import { upgradeProject, uid, find, socket, clone, library, blocks } from './model.js'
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
// Rebase references by whole path segments. Stable local IDs can appear at
// multiple nesting depths, so a global string replacement would be unsafe.
export function rebaseReferences(project, moves) {
  function rebase(key) {
    for (const [before, after] of moves) {
      if (key === before || key.startsWith(before + '/') || key.startsWith(before + ':'))
        return after + key.slice(before.length)
    }
    return key
  }
  if (project.bindings)
    project.bindings = Object.fromEntries(
      Object.entries(project.bindings).map(([key, b]) => [
        rebase(key),
        { ...b, source: rebase(b.source) },
      ]),
    )
  for (const ev of project.events) {
    const parts = rebase([...ev.path, ev.node].join('/')).split('/')
    ev.node = parts.pop()
    ev.path = parts
  }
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
  upgradeProject(p)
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
      } else if (k === 'cableSpecs') {
        checkSpec(a)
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
  function checkSpec(spec) {
    if (!spec || typeof spec !== 'object') fail()
    if (
      spec.map &&
      (!Array.isArray(spec.map) || !spec.map.every(Number.isInteger) || spec.map.length > 512)
    )
      fail()
    for (const key of ['protocols', 'genders'])
      if (
        spec[key] &&
        (!Array.isArray(spec[key]) || !spec[key].every((x) => typeof x === 'string'))
      )
        fail()
    for (const key of ['maxCurrent', 'maxVoltage', 'channels'])
      if (spec[key] != null && (!Number.isFinite(spec[key]) || spec[key] < 0)) fail()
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
      if (n.outputs && (!Array.isArray(n.outputs) || n.outputs.length > 2 || !n.outputs.every(id)))
        fail()
      for (const k of ['bypass', 'inserts'])
        if (
          n[k] &&
          (!Array.isArray(n[k]) ||
            !n[k].every((s) => blocks.includes(s)) ||
            new Set(n[k]).size !== n[k].length)
        )
          fail()
      if (n.params.powerMode && !['Internal', 'AC', 'DC'].includes(n.params.powerMode)) fail()
      if (
        ['AC', 'DC'].includes(n.params.powerMode) &&
        (!Number.isFinite(n.params.nominal) ||
          !Number.isFinite(n.params.demand) ||
          !Number.isFinite(n.params.tolerance))
      )
        fail()
      if (n.op === 'mixer') {
        const routed = new Set()
        for (const b of n.inside.nodes.filter((c) => c.op === 'junction')) {
          if (!Array.isArray(b.inserts) || !Array.isArray(b.outputs)) fail()
          for (const out of b.outputs) {
            if (routed.has(out)) fail()
            routed.add(out)
          }
          for (const k of ['level', 'muteKey', 'balance', 'delayKey'])
            if (b[k] && !Object.hasOwn(n.params, b[k])) fail()
        }
      }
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
          (s.pinout && (!Array.isArray(s.pinout) || s.pinout.some((x) => !str(x)))) ||
          !id(s.id) ||
          ![s.name, s.connector, s.signal, s.dir, s.protocol, s.gender, s.role].every(str) ||
          (s.binding != null && !str(s.binding)) ||
          !Number.isInteger(s.channels) ||
          s.channels < 1 ||
          !['in', 'out', 'io'].includes(s.dir) ||
          ['sampleRate', 'maxVoltage', 'maxCurrent', 'currentDraw', 'impedance'].some(
            (k) => s[k] != null && (!Number.isFinite(s[k]) || s[k] < 0),
          ) ||
          !Object.hasOwn(reg.signals, s.signal) ||
          !Object.hasOwn(reg.connectors, s.connector)
        )
          fail()
      if (new Set(n.ports.map((a) => a.id)).size !== n.ports.length) fail()
      check(n.inside)
    }
    if (new Set(g.edges.map((e) => e.id)).size !== g.edges.length) fail()
    for (const e of g.edges) {
      if (e.spec) checkSpec(e.spec)
      if (
        ['channels', 'channelStart'].some(
          (k) => e[k] != null && (!Number.isInteger(e[k]) || e[k] < 1),
        )
      )
        fail()
      if (
        e.send &&
        (!['Input', 'Pre', 'Post', 'Linked', ...blocks].includes(e.send.tap) ||
          !Number.isFinite(e.send.gain) ||
          e.send.gain < -90 ||
          e.send.gain > 24)
      )
        fail()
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
  // Validate required equation inputs before the editor adopts a snapshot.
  compile(p)
  return p
}

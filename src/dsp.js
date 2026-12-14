import { blocks, stageFields } from './model.js'
import { parameter as P } from './dependencies.js'
export const lin = (x) => (x <= -90 ? 0 : 10 ** (x / 20))
export const db = (x) => 20 * Math.log10(Math.max(1e-6, Math.abs(x)))
const bound = (v, b = 1) => Math.max(-b, Math.min(v, b))
// Normalized RBJ biquads shared by the display and audio thread.
export function filters(p, rate) {
  const list = []
  function add(mode, hz, gain = 0, q = Math.SQRT1_2) {
    const w = (2 * Math.PI * Math.min(rate * 0.48, hz)) / rate,
      c = Math.cos(w),
      a = Math.sin(w) / (2 * q),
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
    if (p.low) add('peak', p.lowHz ?? 100, p.low, p.lowQ)
    if (p.mid) add('peak', p.midHz ?? 1000, p.mid, p.midQ)
    if (p.high) add('peak', p.highHz ?? 8000, p.high, p.highQ)
  }
  return list
}
export function response(p, rate, hz) {
  const w = (2 * Math.PI * hz) / rate
  const mag = (a, b, c) =>
    Math.hypot(a + b * Math.cos(w) + c * Math.cos(2 * w), b * Math.sin(w) + c * Math.sin(2 * w))
  return filters(p, rate).reduce((v, [a, b, c, d, e, f]) => v + db(mag(a, b, c) / mag(d, e, f)), 0)
}
export const smoothing = (ms, rate) => (ms <= 0 ? 0 : Math.exp(-1000 / (ms * rate)))
export function processStage(name, p, rate) {
  if (name === 'Preamp') {
    const g = lin((p.gain || 0) + (p.trim || 0) - (p.pad ? 20 : 0)) * (p.polarity ? -1 : 1)
    return (x) => x * g
  }
  if (name === 'Filters' || name === 'EQ') {
    const stages = filters(p, rate).map(([a, b, c, , e, f]) => {
      let u = 0,
        v = 0
      return (x) => {
        const y = a * x + u
        u = b * x - e * y + v
        v = c * x - f * y
        return y
      }
    })
    return (x) => {
      for (const stage of stages) x = stage(x)
      return x
    }
  }
  if (name === 'Gate' && p.gate) {
    const open = 10 ** (p.gateLevel / 20),
      close = 10 ** ((p.gateLevel - (p.hysteresis || 0)) / 20)
    const attack = smoothing(p.gateAttack, rate),
      release = smoothing(p.gateRelease, rate)
    const hold = Math.round((p.gateHold * rate) / 1000),
      floor = lin(-p.gateRange)
    let remaining = 0,
      opened = false,
      gain = floor
    return (x) => {
      if (Math.abs(x) >= open) {
        opened = true
        remaining = hold
      } else if (Math.abs(x) < close) {
        if (remaining > 0) remaining--
        else opened = false
      }
      const goal = opened ? 1 : floor
      gain = goal + (gain - goal) * (opened ? attack : release)
      return x * gain
    }
  }
  if (name === 'Compressor' && p.comp) {
    const attack = smoothing(p.attack, rate),
      release = smoothing(p.release, rate)
    let reduction = 0
    return (x) => {
      const target = Math.max(0, db(x) - p.threshold) * (1 - 1 / p.ratio)
      reduction = target + (reduction - target) * (target > reduction ? attack : release)
      return x * lin(p.makeup - reduction)
    }
  }
  if (name === 'Limiter' && p.limiter) {
    const ceiling = lin(p.ceiling)
    return (x) => bound(x, ceiling)
  }
  return (x) => x
}
const description = {
  Preamp: 'x × polarity × 10^((gain + trim − pad) / 20)',
  Filters: 'Cascaded second-order high-pass and low-pass filters',
  EQ: 'Three peaking biquads with independent frequency, Q and gain',
  Gate: 'Hysteretic peak gate with sample hold and smoothed gain',
  Compressor:
    'Reduction = smooth(max(0, dB(x) − threshold) × (1 − 1/ratio)). Apply makeup − reduction in dB.',
  Limiter: 'Clamp x to ±10^(ceiling / 20)',
}
function relevant(name, p) {
  const fields = stageFields[name] || []
  const toggle = { Gate: 'gate', Compressor: 'comp', EQ: 'eq', Limiter: 'limiter' }[name]
  if (toggle && !p[toggle]) return [toggle]
  if (name === 'EQ')
    return fields.filter((k) => !/(Hz|Q)$/.test(k) || p[k.replace(/(Hz|Q)$/, '')] !== 0)
  if (name === 'Filters')
    return fields.filter((k) => (k === 'hp' ? p.hpf : k === 'lp' ? p.lpf : true))
  return fields
}
// Compose named stages as first-class graph outputs. An insert can point
// at a separate parameter owner (for example a bus processor).
export function chain(
  graph,
  id,
  n,
  source,
  rate,
  order = n.order || blocks,
  prefix = id,
  suffix = '',
) {
  let key = source
  for (const name of order) {
    const fields = relevant(name, n.params).filter(
      (k) => k in n.params && !(n.op === 'junction' && k === 'gain'),
    )
    if (!fields.length) continue
    const bypass = n.bypass?.includes(name)
    const disabled =
      (fields.length === 1 && n.params[fields[0]] === false) ||
      (name === 'Filters' && !n.params.hpf && !n.params.lpf)
    const label = name + suffix + (bypass ? ' · bypass' : disabled ? ' · off' : '')
    const args = bypass ? [] : fields.map((k) => P(id, k))
    const stageID = prefix + ':stage:' + name
    key = graph.sample(
      stageID,
      [key, ...args],
      bypass || disabled ? 'y = x' : description[name],
      (input, ...params) => {
        const config = Object.fromEntries(params.map((p) => [p.key, p.value]))
        const apply = bypass
          ? (x) => x
          : graph.processor(stageID, [input.id, rate, config], () =>
              processStage(name, config, rate),
            )
        return () => apply(input.value)
      },
      { owner: id, label, meter: true, stage: name, unit: graph.get(key).unit },
    )
  }
  return key
}

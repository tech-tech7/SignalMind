// Cable endpoints describe mating plugs, in source-to-destination order.
// Unspecified facts remain unknown. Only definite conflicts block propagation.
export const mating = {
  Male: 'Female',
  Female: 'Male',
  Socket: 'Plug',
  Plug: 'Socket',
  Neutral: 'Neutral',
  None: 'None',
}
export const conductors = {
  'Balanced XLR': { genders: ['Female', 'Male'], map: [1, 2, 3], channels: 1 },
  'USB-C': { genders: ['Plug', 'Plug'], protocols: ['USB Audio'] },
  'Speaker lead': { genders: ['Plug', 'Plug'], map: [1, 2, 3, 4], channels: 2 },
  'Line pair': { map: [1, 2], channels: 1 },
  'Twisted pair': { genders: ['Plug', 'Plug'], protocols: ['Dante', 'AES67'] },
  Wire: { map: [1] },
  'XLR to TRS': { genders: ['Female', 'Plug'], map: [3, 1, 2] },
  'Patch cord': { genders: ['Plug', 'Plug'], map: [1, 2, 3] },
}
const transports = {
  AES3: ['XLR 3', 'BNC'],
  'USB Audio': ['USB C', 'USB A', 'USB B', 'Micro USB'],
  'S/PDIF': ['BNC', 'TOSLINK', 'RCA'],
  ADAT: ['TOSLINK'],
  Dante: ['RJ45', 'etherCON'],
  AES67: ['RJ45', 'etherCON'],
  MIDI: ['DIN 5', 'TRS 3.5', 'USB C', 'USB B', 'USB A'],
  'Word clock': ['BNC'],
}
const canonical = (label) =>
  ({ 'Tip +': 'Hot +', 'Ring −': 'Cold −', Sleeve: 'Shield' })[label] || label
export const cableSpec = (kind, reg, edge) => ({
  ...conductors[kind],
  ...reg.cableSpecs?.[kind],
  ...edge.spec,
})
export function checkConnection(a, b, kind, reg, edge = {}) {
  const errors = [],
    notes = []
  const fail = (msg) => errors.push(msg)
  if (!a || !b) return { errors: ['Missing terminal'], notes }
  const geom = (c) => reg.connectors[c]?.geometry
  if (a.dir === 'in' || b.dir === 'out') fail(reg.rules.direction)
  if ((a.connector === 'Logical') !== (b.connector === 'Logical'))
    fail('Logical terminals require an internal connection.')
  if (
    a.signal !== b.signal &&
    !(
      ['Line', 'Mic', 'Analog'].includes(a.signal) &&
      ['Line', 'Mic', 'Analog'].includes(b.signal) &&
      [a.signal, b.signal].includes('Analog')
    )
  )
    fail(reg.rules.signal)
  if (a.protocol !== b.protocol) fail(reg.rules.protocol)
  for (const t of [a, b]) {
    const supported = transports[t.protocol]
    if (supported && !supported.includes(geom(t.connector)) && t.connector !== 'Logical')
      fail(t.protocol + ' is not supported on ' + t.connector + ' by this model.')
    if (t.signal === 'Network' && ['None', 'Analog'].includes(t.protocol))
      fail('Define a network audio protocol.')
    if (supported) {
      const domain = ['Dante', 'AES67'].includes(t.protocol)
        ? 'Network'
        : t.protocol === 'Word clock'
          ? 'Sync'
          : t.protocol === 'MIDI'
            ? 'Control'
            : 'Digital'
      if (t.signal !== domain) fail(t.protocol + ' requires a ' + domain + ' port.')
    }
    if (t.signal === 'Digital' && ['None', 'Analog'].includes(t.protocol))
      fail('Define a digital audio protocol.')
    if (!Number.isInteger(t.channels) || t.channels < 1) fail('Invalid channel capacity.')
  }
  const ends = kind === 'Auto' ? [a.connector, a.connector] : reg.cables[kind]
  const matches = ([x, y]) =>
    geom(x) && geom(x) === geom(a.connector) && geom(y) === geom(b.connector)
  const reverse = ends && !matches(ends) && matches([...ends].reverse())
  if (!ends || (!matches(ends) && !reverse))
    fail('Connector geometry mismatch. Choose a matching cable or adapter.')
  const details = cableSpec(kind, reg, edge)
  const genders = details.genders
  if (genders) {
    for (const [i, t] of [a, b].entries()) {
      const g = genders[reverse ? 1 - i : i]
      if (g && g !== 'Auto' && mating[g] !== t.gender)
        fail('Cable end ' + (i + 1) + ' (' + g + ') cannot mate with ' + t.gender + '.')
    }
  } else notes.push('Cable end genders assumed to mate.')
  if (details.protocols?.length && !details.protocols.includes(a.protocol))
    fail('Cable does not support ' + a.protocol + '.')
  const n = reg.connectors[a.connector]?.pins,
    m = reg.connectors[b.connector]?.pins
  const unspecified = !details.map && a.connector !== b.connector && kind !== 'Auto'
  const map = details.map || Array.from({ length: n }, (_, i) => i + 1)
  const pinsA = a.pinout || reg.pinouts[a.connector],
    pinsB = b.pinout || reg.pinouts[b.connector]
  if (
    !n ||
    !m ||
    (!unspecified &&
      (map.length !== (reverse ? m : n) ||
        new Set(map).size !== map.length ||
        map.some((p) => !Number.isInteger(p) || p < 1 || p > (reverse ? n : m))))
  )
    fail('Contact map is incomplete, shorted or out of range.')
  if ((pinsA && pinsA.length !== n) || (pinsB && pinsB.length !== m))
    fail('Pinout does not match the connector contact count.')
  const paths = []
  if (unspecified)
    notes.push('Custom adapter wiring is unspecified. Confirm contact mapping before use.')
  if (!pinsA || !pinsB) notes.push('Pin functions are not specified for both ends.')
  for (let i = 0; !unspecified && i < map.length; i++) {
    const ai = reverse ? map[i] - 1 : i,
      bi = reverse ? i : map[i] - 1
    const source = pinsA?.[ai],
      target = pinsB?.[bi]
    paths.push({ ai: ai + 1, bi: bi + 1, source, target })
    if (source && target && canonical(source) !== canonical(target))
      fail(
        'Pin ' +
          (ai + 1) +
          ' (' +
          source +
          ') maps to incompatible pin ' +
          (bi + 1) +
          ' (' +
          target +
          ').',
      )
  }
  const count = edge.channels ?? a.channels,
    start = edge.channelStart ?? 1
  if (
    !Number.isInteger(count) ||
    !Number.isInteger(start) ||
    count < 1 ||
    start < 1 ||
    start + count - 1 > a.channels ||
    count > b.channels ||
    (details.channels && count > details.channels)
  )
    fail('Logical channel range exceeds source, cable or destination capacity.')
  if (a.sampleRate && b.sampleRate && a.sampleRate !== b.sampleRate)
    fail('Sample rates differ. Insert a sample-rate converter.')
  if (
    a.maxVoltage &&
    ((b.maxVoltage && a.maxVoltage > b.maxVoltage) ||
      (details.maxVoltage && a.maxVoltage > details.maxVoltage))
  )
    fail('Voltage exceeds input or cable rating.')
  if (
    b.currentDraw &&
    ((a.maxCurrent && b.currentDraw > a.maxCurrent) ||
      (details.maxCurrent && b.currentDraw > details.maxCurrent))
  )
    fail('Current exceeds source or cable rating.')
  if (
    ['Line', 'Analog', 'Mic'].includes(a.signal) &&
    a.impedance &&
    b.impedance &&
    b.impedance < 10 * a.impedance
  )
    notes.push('Input impedance is less than 10× the source. Check loading.')
  if (a.shared === 'Phantom' && b.shared === 'Phantom' && (Math.min(n, m) < 3 || unspecified))
    fail('Phantom power requires separate balanced conductors and return.')
  return { errors: [...new Set(errors)], notes, paths }
}
export function compatibility(a, b, kind, reg, edge) {
  return checkConnection(a, b, kind, reg, edge).errors[0] || ''
}

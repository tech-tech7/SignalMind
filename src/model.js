// Registry entries are JSON data. Project overrides travel with the project.
export const uid = () =>
  globalThis.crypto?.randomUUID?.().slice(0, 10) ?? Math.random().toString(36).slice(2)
export const seq = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
export const clone = (v) => structuredClone(v)
export const connectorCounts = {
  'XLR 3': 3,
  'XLR 4': 4,
  'XLR 5': 5,
  'XLR 7': 7,
  'Mini XLR': 3,
  'TS 6.35': 2,
  'TRS 6.35': 3,
  'TRS 3.5': 3,
  'TRRS 3.5': 4,
  RCA: 2,
  'SpeakON NL2': 2,
  'SpeakON NL4': 4,
  'SpeakON NL8': 8,
  'Euroblock 2': 2,
  'Euroblock 3': 3,
  'Binding posts': 2,
  RJ45: 8,
  etherCON: 8,
  'USB A': 4,
  'USB B': 4,
  'USB C': 24,
  'Micro USB': 5,
  BNC: 2,
  TOSLINK: 1,
  'DIN 5': 5,
  'DIN 8': 8,
  'IEC C13/C14': 3,
  'IEC C19/C20': 3,
  powerCON: 3,
  'DC barrel': 2,
  Terminal: 1,
  Banana: 1,
  'Terminal pair': 2,
  Logical: 1,
}
export const connectors = Object.fromEntries(
  Object.entries(connectorCounts).map(([k, pins]) => [k, { pins, geometry: k }]),
)
export const pinouts = {
  'XLR 3': ['Shield', 'Hot +', 'Cold −'],
  'TRS 6.35': ['Tip +', 'Ring −', 'Sleeve'],
  RCA: ['Signal', 'Return'],
  'TS 6.35': ['Tip', 'Sleeve'],
  'SpeakON NL4': ['1+', '1−', '2+', '2−'],
  'SpeakON NL2': ['1+', '1−'],
  'Euroblock 2': ['+', '−'],
  'DC barrel': ['Center', 'Sleeve'],
  'Terminal pair': ['+', '−'],
}
export const signals = {
  Mic: '#41d8c8',
  Line: '#41d8c8',
  Digital: '#ae90ff',
  Network: '#7da4ff',
  Speaker: '#ffa060',
  '70V': '#ffb661',
  '100V': '#ffb661',
  AC: '#ff7878',
  DC: '#ff7878',
  Phantom: '#ffc560',
  Ground: '#abb4bc',
  Control: '#e985c7',
  Sync: '#fcdf73',
  Analog: '#41d8c8',
}
export const protocols = {
  Analog: 'Continuous voltage',
  AES3: 'Digital audio',
  'USB Audio': 'Digital audio',
  Dante: 'Network audio',
  AES67: 'Network audio',
  'S/PDIF': 'Digital audio',
  ADAT: 'Digital audio',
  MIDI: 'Control',
  'Word clock': 'Sync',
  None: 'Unspecified',
}
export const cables = {
  'Balanced XLR': ['XLR 3', 'XLR 3'],
  'USB-C': ['USB C', 'USB C'],
  'Speaker lead': ['SpeakON NL4', 'SpeakON NL4'],
  'Line pair': ['Euroblock 2', 'Euroblock 2'],
  'Twisted pair': ['RJ45', 'RJ45'],
  Wire: ['Terminal', 'Terminal'],
  'XLR to TRS': ['XLR 3', 'TRS 6.35'],
  'Patch cord': ['TRS 6.35', 'TRS 6.35'],
}
export const equations = {
  gain: 'out = in × 10^(gain / 20)',
  mix: 'bus[n] = Σ routed channels[n]',
  pan: 'L = cos((pan + 1)π/4), R = sin((pan + 1)π/4)',
  power: 'P = Vᵣₘₛ² / R',
  current: 'I = V / R',
  series: 'R = Σ Rᵢ',
  parallel: 'R = 1 / Σ(1 / Rᵢ)',
  distributed: 'Rtap = Vline² / Ptap',
  kcl: 'Σ currents at each junction = 0',
  filter: 'y[n] = b₀x[n] + b₁x[n−1] + b₂x[n−2] − a₁y[n−1] − a₂y[n−2]',
  compressor: 'Above threshold T, output dB ≈ T + (input dB − T) / ratio',
  source: 'x[n] = A sin(2πfn/fs)',
  loss: 'gain = −loss (dB)',
  amplify: 'Vout = (Vin / sensitivity) × 1 V × 10^(gain / 20), limited by rated voltage',
  turns: 'Vs = Vp × (Ns / Np), Ip = −Is × (Ns / Np)',
  diode: 'I ≈ max(0, (V − Vf) / Ron)',
  custom: 'Operations execute in listed order',
}
export const operations = {
  source: ['source', 'gain'],
  mixer: ['mix', 'pan', 'gain'],
  channel: ['gain', 'filter', 'compressor', 'pan'],
  group: ['mix'],
  processor: ['gain', 'filter', 'compressor'],
  amplifier: ['amplify', 'parallel', 'series', 'distributed', 'power'],
  sink: ['gain', 'power'],
  pass: ['loss'],
  network: ['kcl', 'current', 'power'],
  custom: ['custom', 'gain'],
  inlet: ['gain'],
  junction: ['mix'],
  note: [],
}
export const rules = {
  direction: 'An output feeds an input. Bidirectional terminals accept either end.',
  signal: 'Match the signal domain and voltage class. Analog inputs accept mic or line.',
  protocol: 'Digital transports must use the same protocol.',
  power: 'Distributed tap power must stay within the amplifier rating.',
  load: 'Equivalent impedance must meet the amplifier minimum.',
  phantom: 'Condenser sources require a +48 V feed.',
  feedback: 'Directed feedback needs an explicit delay solver. Cyclic paths are suspended.',
  clip: 'Values at full scale can clip.',
}
export const properties = {}
function range(k, title, min, max, unit = 'dB', step = 1) {
  properties[k] = { title, min, max, unit, step }
}
for (const [key, label] of Object.entries({
  gain: 'Gain',
  level: 'Source level',
  trim: 'Trim',
  fader: 'Fader',
  master: 'Master level',
  aux: 'AUX 1 send',
  aux2: 'AUX 2 send',
  fx: 'FX send',
  returns: 'FX return',
  bus: 'Subgroup level',
  dca: 'DCA level',
  matrix: 'Matrix level',
  monitor: 'Monitor level',
  low: 'Low EQ',
  mid: 'Mid EQ',
  high: 'High EQ',
  threshold: 'Compressor threshold',
  gateLevel: 'Gate threshold',
  ceiling: 'Limiter ceiling',
  loss: 'Insertion loss',
}))
  range(
    key,
    label,
    ...(['low', 'mid', 'high'].includes(key)
      ? [-15, 15]
      : key === 'gain'
        ? [-24, 72]
        : key === 'loss'
          ? [0, 60]
          : key === 'level' || key === 'threshold' || key === 'gateLevel' || key === 'ceiling'
            ? [-90, 0]
            : [-90, 12]),
  )
range('pan', 'Pan', -100, 100, '%')
range('frequency', 'Frequency', 20, 20000, 'Hz')
range('hp', 'HPF cutoff', 20, 1500, 'Hz')
range('lp', 'LPF cutoff', 100, 20000, 'Hz')
range('ratio', 'Ratio', 1, 30, ':1', 0.5)
range('watts', 'Rated power', 1, 5000, 'W')
range('tap', 'Power tap', 0.5, 500, 'W', 0.5)
range('impedance', 'Impedance', 0.5, 128, 'Ω', 0.5)
range('minimum', 'Minimum load', 0.5, 32, 'Ω', 0.5)
range('sensitivity', 'Input sensitivity', 0.1, 10, 'V RMS', 0.1)
range('resistance', 'Resistance', 0.01, 1e7, 'Ω', 0.01)
range('voltage', 'Voltage', 0, 250, 'V', 0.1)
range('drop', 'Forward voltage', 0, 3, 'V', 0.01)
range('onResistance', 'On resistance', 0.01, 100, 'Ω', 0.01)
range('turns', 'Secondary / primary', 0.01, 100, '×', 0.01)
range('capacitance', 'Capacitance', 0.01, 1e6, 'µF', 0.01)
range('inductance', 'Inductance', 0.01, 1e6, 'mH', 0.01)
range('delay', 'Delay', 1, 500, 'ms')
range('speakerSensitivity', 'Sensitivity', 50, 130, 'dB @ 1 W / 1 m')
for (const [key, title] of Object.entries({
  mute: 'Mute',
  solo: 'Solo',
  polarity: 'Invert polarity',
  pad: '−20 dB pad',
  phantom: '+48 V phantom',
  hpf: 'High-pass filter',
  lpf: 'Low-pass filter',
  gate: 'Gate',
  comp: 'Compressor',
  limiter: 'Limiter',
  pre: 'Pre-fader sends',
  group: 'Subgroup 1',
  dcaOn: 'DCA 1',
  closed: 'Closed',
  requires48: 'Requires phantom',
  protection: 'Load protection',
  enabled: 'Power',
  main: 'Route to main',
  matrixOn: 'Send to matrix',
  eq: 'Equalizer',
}))
  properties[key] = { title }
for (const [k, v] of Object.entries({
  mode: ['Stereo', 'Parallel', 'Bridge', '70V', '100V'],
  wiring: ['Parallel', 'Series'],
  wave: ['Sine', 'Triangle', 'Noise', 'Program'],
  assign: ['Input 1', 'Input 2', 'Mix'],
}))
  properties[k] = { title: k[0].toUpperCase() + k.slice(1), options: v }
export const registry = {
  cableSpecs: {},
  connectors,
  pinouts,
  signals,
  protocols,
  cables,
  properties,
  operations,
  equations,
  rules,
}
export const library = (p) =>
  Object.fromEntries(Object.entries(registry).map(([k, v]) => [k, { ...v, ...p.registry?.[k] }]))
export function port(id, name, dir = 'in', signal = 'Line', connector = 'XLR 3', extra = {}) {
  return {
    id,
    name,
    dir,
    signal,
    connector,
    gender: connector.startsWith('XLR')
      ? dir === 'in'
        ? 'Female'
        : 'Male'
      : connector === 'Logical'
        ? 'None'
        : 'Socket',
    protocol: ['Line', 'Analog', 'Mic', 'Speaker', '70V', '100V'].includes(signal)
      ? 'Analog'
      : 'None',
    channels: 1,
    role: name,
    ...extra,
  }
}
const input = (name = 'In', ...args) => port('in', name, 'in', ...args)
const output = (name = 'Out', ...args) => port('out', name, 'out', ...args)
const block = (nodes = [], edges = []) => ({ nodes, edges })
export function link(a, ap, b, bp, kind = 'Auto') {
  return { id: uid(), a, ap, b, bp, kind, loss: 0 }
}
function template(type, category, art, op, ports, params = {}, extra = {}) {
  return {
    type,
    category,
    art,
    op,
    ports,
    params,
    inside: block(),
    panel: Object.keys(params),
    ...extra,
  }
}
const dynamics = {
  gain: 0,
  trim: 0,
  polarity: false,
  pad: false,
  hpf: false,
  hp: 80,
  lpf: false,
  lp: 16000,
  eq: true,
  low: 0,
  mid: 0,
  high: 0,
  gate: false,
  gateLevel: -55,
  comp: false,
  threshold: -18,
  ratio: 4,
  limiter: false,
  ceiling: -1,
}
export const stageFields = {
  Preamp: ['gain', 'trim', 'pad', 'polarity'],
  Filters: ['hpf', 'hp', 'lpf', 'lp'],
  EQ: ['eq', 'low', 'lowHz', 'lowQ', 'mid', 'midHz', 'midQ', 'high', 'highHz', 'highQ'],
  Gate: ['gate', 'gateLevel', 'gateAttack', 'gateHold', 'gateRelease', 'gateRange', 'hysteresis'],
  Compressor: ['comp', 'threshold', 'ratio', 'attack', 'release', 'makeup'],
  Limiter: ['limiter', 'ceiling'],
}
export const blocks = Object.keys(stageFields)
export const extraDSP = {
  lowHz: 100,
  midHz: 1000,
  highHz: 8000,
  lowQ: 0.7071,
  midQ: 0.7071,
  highQ: 0.7071,
  attack: 0,
  release: 60,
  makeup: 0,
  gateAttack: 0,
  gateHold: 0,
  gateRelease: 60,
  gateRange: 90,
  hysteresis: 0,
}
Object.assign(dynamics, extraDSP)
for (const band of ['low', 'mid', 'high']) {
  const title = band[0].toUpperCase() + band.slice(1)
  range(band + 'Hz', title + ' frequency', 20, 20000, 'Hz')
  range(band + 'Q', title + ' Q', 0.1, 20, '', 0.01)
}
for (const [k, label, max] of [
  ['attack', 'Attack', 200],
  ['release', 'Release', 3000],
  ['gateAttack', 'Gate attack', 200],
  ['gateHold', 'Gate hold', 2000],
  ['gateRelease', 'Gate release', 3000],
])
  range(k, label, 0, max, 'ms', 0.1)
range('makeup', 'Makeup gain', -24, 36, 'dB', 0.1)
range('hysteresis', 'Gate hysteresis', 0, 30, 'dB', 0.1)
range('gateRange', 'Closed attenuation', 0, 90, 'dB', 0.1)
range('nominal', 'Nominal voltage', 0.1, 400, 'V', 0.1)
range('demand', 'Nominal demand', 0.01, 20000, 'W', 0.01)
range('tolerance', 'Voltage tolerance', 0, 50, '%')
range('maxCurrent', 'Current limit', 0, 1000, 'A', 0.01)
properties.powerMode = { title: 'Supply', options: ['Internal', 'DC', 'AC'] }
export function setSupply(n, mode) {
  n.params.powerMode = mode
  n.ports = n.ports.filter((p) => !p.supply)
  if (mode === 'Internal') return
  n.params.nominal ??= mode === 'AC' ? 120 : 12
  n.params.demand ??= 12
  n.params.tolerance ??= 10
  for (const [i, label] of (mode === 'AC' ? ['L', 'N'] : ['+', '−']).entries())
    n.ports.push(
      port('power' + i, mode + ' ' + label, 'in', mode, 'Terminal', {
        supply: true,
        gender: 'Neutral',
      }),
    )
}
export const powered = (n) =>
  ['mixer', 'amplifier', 'processor', 'custom'].includes(n.op) ||
  (n.op === 'source' && n.params.requires48 === undefined) ||
  (n.op === 'sink' && n.params.enabled !== undefined)
export function channel(i) {
  const params = {
    ...dynamics,
    phantom: false,
    pan: 0,
    fader: 0,
    mute: false,
    solo: false,
    aux: -90,
    aux2: -90,
    pre: true,
    fx: -90,
    main: true,
    group: false,
    dcaOn: false,
    matrixOn: false,
  }
  return {
    ...template(
      'Channel strip',
      'Processing',
      'strip',
      'channel',
      [input('In', 'Analog', 'Logical'), output('Out', 'Line', 'Logical')],
      params,
    ),
    order: [...blocks],
    name: 'Channel ' + i,
    id: 'ch' + i,
    x: 0,
    y: (i - 1) * 232,
  }
}
export function addChannel(n, usb = false) {
  let i = 1
  while (n.inside.nodes.some((a) => a.id === 'ch' + i)) i++
  const ch = channel(i)
  n.inside.nodes.push(ch)
  const inlet = n.inside.nodes.find((x) => x.op === 'inlet')
  if (inlet) inlet.y = Math.max(inlet.y, i * 232)
  n.ports.splice(
    i - 1,
    0,
    port(
      ch.id,
      'CH ' + i,
      'in',
      usb ? 'Digital' : 'Analog',
      usb ? 'USB C' : 'XLR 3',
      usb ? { protocol: 'USB Audio', channels: 2 } : { shared: 'Phantom' },
    ),
  )
  for (const bus of n.inside.nodes.filter((b) => b.sendDefault))
    addRoute(n, ch.id, bus.id, bus.sendDefault)
  return ch
}
export function addRoute(mix, source, target, settings = {}) {
  const route = link(source, 'out', target, 'in')
  route.send = { tap: 'Post', enabled: true, gain: 0, ...settings }
  mix.inside.edges.push(route)
  return route
}
export function addBus(mix, name, config = {}) {
  const id = config.id || uid()
  const bus = {
    ...template(
      'Mix bus',
      'Processing',
      'rack',
      'junction',
      [input('Sum', 'Line', 'Logical'), output('Out', 'Line', 'Logical')],
      { gain: 0, mute: false },
    ),
    id,
    name,
    x: 360,
    y: mix.inside.nodes.filter((n) => n.op === 'junction').length * 240,
    outputs: [id],
    inserts: [],
    ...config,
  }
  if (!config.id) {
    if (config.width === 2) bus.outputs = [id + 'L', id + 'R']
    bus.outputs.forEach((out, i) =>
      mix.ports.push(port(out, name + (bus.outputs.length === 2 ? (i ? ' R' : ' L') : ''), 'out')),
    )
  }
  mix.inside.nodes.push(bus)
  return bus
}
// These are presets, not runtime routing code. Each send is a normal internal
// edge. A project can disconnect, replace or redirect any of them.
function defaultBuses(n) {
  addBus(n, 'Main', {
    id: 'sum',
    outputs: ['l', 'r'],
    level: 'master',
    balance: 'pan',
    muteKey: 'mute',
    sendDefault: { when: 'main', pan: true },
  })
  addBus(n, 'AUX 1', {
    id: 'aux1bus',
    outputs: ['aux'],
    level: 'aux',
    sendDefault: { level: 'aux', tap: 'Linked' },
  })
  addBus(n, 'AUX 2', {
    id: 'aux2bus',
    outputs: ['aux2'],
    level: 'aux2',
    sendDefault: { level: 'aux2', tap: 'Linked' },
  })
  addBus(n, 'Subgroup', {
    id: 'subgroup',
    outputs: ['group'],
    level: 'bus',
    sendDefault: { when: 'group' },
  })
  addBus(n, 'Matrix', {
    id: 'matrixBus',
    outputs: ['matrix'],
    level: 'matrix',
    sendDefault: { when: 'matrixOn' },
  })
  addBus(n, 'Delay', {
    id: 'fxBus',
    outputs: [],
    level: 'returns',
    delayKey: 'delay',
    sendDefault: { level: 'fx' },
  })
  addBus(n, 'Monitor', { id: 'monitorBus', outputs: ['monitor'], level: 'monitor' })
  n.inside.nodes.push({
    ...template('Return', 'Routing', 'box', 'inlet', [output('Out', 'Line', 'Logical')]),
    name: 'Return',
    id: 'returnInput',
    input: 'return',
    x: 0,
    y: 8 * 232,
  })
  for (const id of ['subgroup', 'fxBus', 'returnInput']) addRoute(n, id, 'sum')
  addRoute(n, 'sum', 'monitorBus', { unlessMixer: 'solo' })
  addRoute(n, 'aux1bus', 'monitorBus', { whenMixer: 'solo', tap: 'Pre' })
}
function mixer(kind, digital) {
  const n = template(
    kind,
    'Mixers',
    'mixer',
    'mixer',
    [
      port('return', 'Return', 'in'),
      ...['Main L', 'Main R', 'AUX 1', 'AUX 2', 'Group', 'Matrix', 'Monitor'].map((name, i) =>
        port(['l', 'r', 'aux', 'aux2', 'group', 'matrix', 'monitor'][i], name, 'out'),
      ),
    ],
    {
      master: 0,
      pan: 0,
      mute: false,
      solo: false,
      aux: 0,
      aux2: 0,
      returns: -9,
      delay: 155,
      bus: 0,
      dca: 0,
      matrix: 0,
      monitor: -6,
    },
  )
  defaultBuses(n)
  seq(digital ? 8 : 4, (i) => addChannel(n, digital && i === 1))
  return n
}
export function upgrade(n) {
  if (n.op === 'mixer' && !n.inside.nodes.some((x) => x.outputs)) {
    const old = n.inside,
      main = old.nodes.find((x) => x.id === 'sum')
    n.inside = block()
    defaultBuses(n)
    Object.assign(n.inside.nodes[0].params, main?.params)
    for (const node of old.nodes.filter((x) => x.id !== 'sum')) {
      n.inside.nodes.push(node)
      if (node.op !== 'channel') continue
      const original = old.edges.find((e) => e.a === node.id && e.b === 'sum')
      if (!original) continue
      for (const bus of n.inside.nodes.filter((x) => x.sendDefault)) {
        const e = addRoute(n, node.id, bus.id, bus.sendDefault)
        if (bus.id === 'sum') {
          e.loss = original.loss
          e.id = original.id
        }
      }
    }
    const usb = n.ports.find((p) => p.id === 'ch2' && p.protocol === 'USB Audio')
    if (usb && usb.channels === 1) usb.channels = 2
  }
  if (n.params.eq !== undefined)
    for (const [k, v] of Object.entries(extraDSP)) {
      if (k.includes('Hz') || k.endsWith('Q') || n.params.comp !== undefined) n.params[k] ??= v
    }
  if (powered(n)) n.params.powerMode ??= 'Internal'
  if (['supply', 'battery', 'ac'].includes(n.element)) n.params.maxCurrent ??= 0
  for (const child of n.inside.nodes) upgrade(child)
  return n
}
export function upgradeProject(p) {
  for (const n of [...p.nodes, ...Object.values(p.custom)]) upgrade(n)
  return p
}
const devices = {}
const put = (id, ...args) => (devices[id] = template(...args))
const src = (level, frequency = 220) => ({ level, frequency, wave: 'Sine', mute: false })
put(
  'dynamic',
  'Dynamic Mic',
  'Microphones',
  'mic',
  'source',
  [output('Out', 'Mic', 'XLR 3', { shared: 'Phantom' })],
  { ...src(-42), requires48: false },
)
put(
  'condenser',
  'Condenser Mic',
  'Microphones',
  'condenser',
  'source',
  [output('Out', 'Mic', 'XLR 3', { shared: 'Phantom' })],
  { ...src(-36, 330), requires48: true },
)
devices.digital = mixer('Digital Mixer', true)
devices.analog = mixer('Analog Mixer', false)
put(
  'amp',
  'Power Amplifier',
  'Amplifiers',
  'amp',
  'amplifier',
  [
    input('In A'),
    port('b', 'In B'),
    output('Out A', 'Speaker', 'SpeakON NL4'),
    port('outB', 'Out B', 'out', 'Speaker', 'SpeakON NL4'),
  ],
  {
    enabled: true,
    mode: 'Stereo',
    gain: 32,
    sensitivity: 1.2,
    watts: 400,
    minimum: 4,
    wiring: 'Parallel',
    protection: true,
  },
)
put(
  'pre',
  'Preamplifier',
  'Amplifiers',
  'pre',
  'processor',
  [input('In', 'Analog', 'XLR 3', { shared: 'Phantom' }), output()],
  { ...dynamics, gain: 28, phantom: false },
)
for (const [key, name] of Object.entries({
  active: 'Active Speaker',
  passive: 'Passive Speaker',
  sub: 'Subwoofer',
  monitor: 'Studio Monitor',
  ceiling: '100V Speaker',
  seventy: '70V Speaker',
})) {
  const dist = ['ceiling', 'seventy'].includes(key),
    passive = dist || key === 'passive'
  put(
    key,
    name,
    'Speakers',
    dist ? 'ceiling' : key === 'sub' ? 'sub' : key === 'monitor' ? 'monitor' : 'speaker',
    'sink',
    [
      dist
        ? input('Line', key === 'seventy' ? '70V' : '100V', 'Euroblock 2')
        : passive
          ? input('In', 'Speaker', 'SpeakON NL4')
          : input('In'),
    ],
    {
      gain: 0,
      mute: false,
      ...(dist
        ? { tap: 10 }
        : passive
          ? { impedance: 8, watts: 300, speakerSensitivity: 93 }
          : { enabled: true }),
      ...(key === 'sub' ? { lpf: true, lp: 120 } : {}),
    },
  )
}
put('dsp', 'DSP Processor', 'Processing', 'rack', 'processor', [input(), output()], dynamics)
put('eq', 'Equalizer', 'Processing', 'pre', 'processor', [input(), output()], {
  gain: 0,
  eq: true,
  low: 0,
  mid: 0,
  high: 0,
})
put('limiter', 'Compressor / Limiter', 'Processing', 'rack', 'processor', [input(), output()], {
  ...dynamics,
  comp: true,
  limiter: true,
})
const usb = { protocol: 'USB Audio', channels: 2 }
put(
  'computer',
  'Computer',
  'Sources',
  'laptop',
  'source',
  [output('USB', 'Digital', 'USB C', usb)],
  { ...src(-20, 440), wave: 'Program' },
)
put('media', 'Media Player', 'Sources', 'media', 'source', [output('Out')], src(-18, 440))
put('generator', 'Signal Generator', 'Sources', 'rack', 'source', [output()], src(-18, 1000))
put(
  'interface',
  'Audio Interface',
  'Routing',
  'interface',
  'processor',
  [input('USB', 'Digital', 'USB C', usb), output()],
  { gain: 0, mute: false },
)
put(
  'di',
  'DI Box',
  'Routing',
  'box',
  'pass',
  [input('In', 'Line', 'TS 6.35'), output('Out', 'Mic')],
  { loss: 20 },
)
put(
  'splitter',
  'Splitter',
  'Routing',
  'box',
  'pass',
  [input(), output('A'), port('split', 'B', 'out')],
  { loss: 0 },
)
put('adapter', 'Adapter', 'Routing', 'box', 'pass', [input(), output('Out', 'Line', 'TRS 6.35')], {
  loss: 0,
})
for (const [id, name] of [
  ['stage', 'Stage Box'],
  ['patch', 'Patch Panel'],
])
  put(
    id,
    name,
    'Routing',
    'rack',
    'pass',
    seq(4, (i) => [
      port('i' + i, 'In ' + (i + 1), 'in', 'Analog'),
      port('o' + i, 'Out ' + (i + 1), 'out', 'Analog', 'XLR 3', { from: 'i' + i }),
    ]).flat(),
    { loss: 0 },
  )
put(
  'network',
  'Network Interface',
  'Routing',
  'rack',
  'processor',
  [input(), output('Net', 'Network', 'etherCON', { protocol: 'Dante', channels: 8 })],
  { gain: 0 },
)
put(
  'receiver',
  'Network Receiver',
  'Routing',
  'interface',
  'processor',
  [input('Net', 'Network', 'etherCON', { protocol: 'Dante', channels: 8 }), output()],
  { gain: 0 },
)
const terminals = (...names) =>
  names.map((n, i) => port('t' + i, n, 'io', 'DC', 'Terminal', { gender: 'Neutral' }))
for (const [key, name, params, pins] of [
  ['supply', 'Power Supply', { voltage: 12 }],
  ['battery', 'Battery', { voltage: 9 }],
  ['resistor', 'Resistor', { resistance: 1000 }],
  ['capacitor', 'Capacitor', { capacitance: 10 }],
  ['inductor', 'Inductor', { inductance: 1, resistance: 0.2 }],
  ['diode', 'Diode', { drop: 0.7, onResistance: 1 }],
  ['transistor', 'Transistor', { drop: 0.65, onResistance: 1 }, ['C', 'B', 'E']],
  ['switch', 'Switch', { closed: true }],
  ['relay', 'Relay', { closed: false }],
  ['meter', 'Voltmeter', {}],
  ['ac', 'AC Supply', { voltage: 24 }],
  ['transformer', 'Transformer', { turns: 0.5 }, ['P+', 'P−', 'S+', 'S−']],
])
  put(
    key,
    name,
    ['supply', 'battery', 'ac', 'transformer'].includes(key) ? 'Power' : 'Electronics',
    key,
    'network',
    terminals(...(pins || ['+', '−'])).map((p) =>
      ['transformer', 'ac'].includes(key) ? { ...p, signal: 'AC' } : p,
    ),
    params,
    { element: key },
  )
put('scope', 'Oscilloscope', 'Electronics', 'scope', 'sink', [input('Probe', 'Analog')], {})
put(
  'custom',
  'Custom Device',
  'Custom',
  'box',
  'custom',
  [input(), output()],
  { gain: 0 },
  { steps: [] },
)
for (const t of Object.values(devices)) upgrade(t)
export const templates = devices
export const create = (key, x = 0, y = 0, name, custom = {}) => {
  const t = clone(custom[key] || devices[key])
  return { ...t, id: uid(), name: name || t.type, x, y }
}
export function example(kind = 'Live Sound System', portrait = false) {
  const p = { id: uid(), name: kind, rate: 48000, registry: {}, custom: {}, events: [], ...block() }
  const add = (...args) => {
    const n = create(...args)
    p.nodes.push(n)
    return n
  }
  const wire = (a, b, bp = 'in', ap = 'out') => p.edges.push(link(a.id, ap, b.id, bp))
  if (kind === 'Blank project') return p
  if (kind === 'Powered monitor') {
    const supply = add('supply', 0, 270),
      monitor = add('monitor', 375, 115)
    setSupply(monitor, 'DC')
    supply.params.maxCurrent = 2
    wire(add('media'), monitor)
    wire(supply, monitor, 'power0', 't0')
    wire(supply, monitor, 'power1', 't1')
    return p
  }
  if (kind === 'AC transformer') {
    const source = add('ac'),
      t = add('transformer', 320),
      m = add('meter', 650)
    for (const port of m.ports) port.signal = 'AC'
    wire(source, t, 't0', 't0')
    wire(source, t, 't1', 't1')
    wire(t, m, 't0', 't2')
    wire(t, m, 't1', 't3')
    return p
  }
  if (kind === 'DC voltage divider') {
    const bat = add('battery'),
      a = add('resistor', 280, 0),
      b = add('resistor', 280, 260),
      m = add('meter', 570, 260)
    wire(bat, a, 't0', 't0')
    wire(a, b, 't0', 't1')
    wire(b, bat, 't1', 't1')
    wire(b, m, 't0', 't0')
    wire(b, m, 't1', 't1')
    return p
  }
  if (kind === '100V distribution' || kind === '70V distribution') {
    const amp = add('amp', 305, 126),
      mode = kind.split(' ')[0]
    setMode(amp, mode)
    amp.params.watts = 100
    wire(add('media', 0, 126), amp)
    seq(3, (i) =>
      wire(amp, add(mode === '70V' ? 'seventy' : 'ceiling', 630, i * 235, 'Zone ' + (i + 1))),
    )
    return p
  }
  const mix = add('digital', 318, 84, 'Main Mixer')
  const ch = mix.inside.nodes.find((n) => n.id === 'ch1')
  ch.params.gain = 30
  wire(add('dynamic', 0, 0, 'Vocal Mic'), mix, 'ch1')
  wire(add('computer', 0, 274, 'Playback'), mix, 'ch2')
  if (kind === 'Passive PA') {
    const amp = add('amp', 650, 80)
    wire(mix, amp, 'in', 'l')
    wire(mix, amp, 'b', 'r')
    wire(amp, add('passive', 950, 0, 'Speaker L'))
    wire(amp, add('passive', 950, 274, 'Speaker R'), 'in', 'outB')
  } else {
    wire(mix, add('active', 680, 0, 'Speaker L'), 'in', 'l')
    wire(mix, add('active', 680, 274, 'Speaker R'), 'in', 'r')
    if (kind === 'AUX monitors') {
      ch.params.aux = -5
      wire(mix, add('monitor', 680, 548, 'Stage Monitor'), 'in', 'aux')
    }
  }
  if (portrait && kind === 'Live Sound System') {
    const positions = [
      [0, 274],
      [-110, 0],
      [163, 0],
      [-110, 650],
      [163, 650],
    ]
    p.nodes.forEach((n, i) => {
      ;[n.x, n.y] = positions[i]
    })
  }
  return p
}
export const examples = [
  'Live Sound System',
  'Passive PA',
  'AUX monitors',
  '100V distribution',
  '70V distribution',
  'DC voltage divider',
  'Powered monitor',
  'AC transformer',
  'Blank project',
]
export function setMode(n, mode) {
  n.params.mode = mode
  for (const a of n.ports.filter((a) => a.dir === 'out')) {
    a.signal = mode.endsWith('V') ? mode : 'Speaker'
    a.connector = mode.endsWith('V') ? 'Euroblock 2' : 'SpeakON NL4'
  }
}
export const find = (g, id) => g?.nodes.find((n) => n.id === id)
export const socket = (n, id) => n?.ports.find((p) => p.id === id)
export const at = (g, path) => path.reduce((sub, id) => find(sub, id)?.inside, g)
export function trace(g, id, back = false) {
  const set = new Set([id])
  for (const key of set)
    for (const e of g.edges) {
      if ((back ? e.b : e.a) === key) set.add(back ? e.a : e.b)
      if (find(g, e.a)?.op === 'network' && (e.a === key || e.b === key)) {
        set.add(e.a)
        set.add(e.b)
      }
    }
  return set
}
export function layout(g) {
  const ranks = {},
    columns = []
  for (let i = 0; i < g.nodes.length; i++)
    for (const n of g.nodes) {
      const ins = g.edges.filter((e) => e.b === n.id)
      if (ins.every((e) => ranks[e.a] !== undefined))
        ranks[n.id] = Math.max(0, ...ins.map((e) => ranks[e.a] + 1))
    }
  for (const n of g.nodes) {
    const col = ranks[n.id] ?? 0
    ;(columns[col] ??= []).push(n)
  }
  for (const [x, arr] of columns.entries())
    arr?.forEach((n, i) => {
      n.x = x * 365
      n.y = (i - (arr.length - 1) / 2) * 365
    })
}

import { parameter } from './dependencies.js'
import React, { useState, useRef, useEffect } from 'react'
import * as I from 'lucide-react'
import { art } from './art.js'
import { templates, seq, signals, find, socket, properties, trace } from './model.js'
import { db, response } from './engine.js'
export const icons = {
  mic: I.MicVocal,
  condenser: I.Mic,
  mixer: I.SlidersVertical,
  speaker: I.Speaker,
  monitor: I.Speaker,
  sub: I.Speaker,
  ceiling: I.Speaker,
  laptop: I.Laptop,
  rack: I.AudioLines,
  media: I.Disc,
  amp: I.Ampersand,
  pre: I.AudioWaveform,
  box: I.Box,
  strip: I.SlidersVertical,
  group: I.Boxes,
  note: I.Type,
  scope: I.Activity,
}
const categories = {
  Microphones: I.MicVocal,
  Mixers: I.SlidersVertical,
  Amplifiers: I.AudioWaveform,
  Speakers: I.Speaker,
  Processing: I.Cpu,
  Sources: I.Laptop,
  Routing: I.Cable,
  Power: I.Zap,
  Electronics: I.CircuitBoard,
  Custom: I.Box,
}
const accents = {
  Microphones: '#53d7c6',
  Mixers: '#ff8349',
  Speakers: '#56d7bf',
  Amplifiers: '#ffbc69',
  Sources: '#b99bff',
  Routing: '#86aefe',
  Power: '#ff9090',
  Electronics: '#60c9e7',
}
export function DeviceIcon({ n, size = 17 }) {
  let Icon = icons[n.art] || categories[n.category] || I.Box
  return <Icon color={accents[n.category] || '#aab5ff'} size={size} />
}
export function Btn({ title, active, Icon, children, className = '', ...rest }) {
  return (
    <button
      title={title}
      aria-label={title}
      className={'btn ' + className + (active ? ' active' : '')}
      {...rest}
    >
      {Icon && <Icon size={17} />}
      {children}
    </button>
  )
}
export function Tabs({ items, value, set }) {
  return (
    <div className="tabs">
      {items.map((s) => (
        <button key={s} onClick={() => set(s)} className={value === s ? 'on' : ''}>
          {s}
        </button>
      ))}
    </div>
  )
}
export function Section({ title, children, closed = false, right }) {
  const [open, set] = useState(!closed)
  return (
    <section>
      <div className="sectionHead">
        <button onClick={() => set(!open)}>
          {open ? <I.ChevronDown /> : <I.ChevronRight />}
          {title}
        </button>
        {right}
      </div>
      {open && children}
    </section>
  )
}
const cache = {}
export function Picture({ n }) {
  const key = n.art
  if (n.op === 'network' || n.op === 'group' || key === 'strip')
    return (
      <div className="symbol">
        <DeviceIcon n={n} size={42} />
      </div>
    )
  return <img draggable={false} src={(cache[key] ??= art(key))} alt="" />
}
export function Library({ ctx }) {
  const { reg, p, add, toggleLib, show, cable, setCable } = ctx
  const [search, setSearch] = useState(''),
    [tab, setTab] = useState('Devices'),
    [collapse, setCollapse] = useState({
      Processing: true,
      Sources: true,
      Routing: true,
      Power: true,
      Electronics: true,
    })
  const hit = (s) => s.toLowerCase().includes(search.toLowerCase())
  const all = Object.entries({ ...templates, ...p.custom })
  return (
    <aside className="library">
      <h2>
        Library
        <span className="grow" />
        <Btn title="Create custom item" Icon={I.Plus} onClick={() => show('Builder')} />
        <Btn title="Hide library" Icon={I.PanelLeftClose} onClick={toggleLib} />
      </h2>
      <label className="search">
        <I.Search />
        <input
          placeholder="Search library..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search ? (
          <Btn title="Clear search" Icon={I.X} onClick={() => setSearch('')} />
        ) : (
          <kbd>/</kbd>
        )}
      </label>
      <Tabs
        value={tab}
        set={(v) => {
          setTab(v)
          setSearch('')
        }}
        items={['Devices', 'Cables', 'Ports']}
      />
      <div className="list scroll">
        {tab === 'Devices' ? (
          Object.entries(categories).map(([cat, Icon]) => {
            const items = all.filter(
              ([key, t]) =>
                (p.custom[key] ? 'Custom' : t.category) === cat &&
                hit(t.type + ' ' + cat + ' ' + key),
            )
            if (!items.length) return null
            const open = search || !collapse[cat]
            return (
              <div key={cat} className="category">
                <button onClick={() => setCollapse({ ...collapse, [cat]: open })} className="cat">
                  {open ? <I.ChevronDown /> : <I.ChevronRight />}
                  {cat}
                  <span className="grow" />
                  <small>{items.length}</small>
                </button>
                {open &&
                  items.map(([key, n]) => (
                    <button
                      key={key}
                      className="item"
                      title={'Add ' + n.type}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('application/signal', key)}
                      onClick={() => add(key)}
                    >
                      <span>
                        <Picture n={n} />
                      </span>
                      {n.type}
                      <I.GripVertical />
                    </button>
                  ))}
              </div>
            )
          })
        ) : tab === 'Cables' ? (
          <>
            <p className="hint">Choose a cable, then connect two ports on the canvas.</p>
            {Object.entries({ Auto: [], ...reg.cables })
              .filter(([k, v]) => hit(k + ' ' + v))
              .map(([k, v]) => (
                <button
                  className={'linkrow ' + (cable === k ? 'current' : '')}
                  key={k}
                  onClick={() => setCable(k)}
                >
                  <I.Cable />
                  <div>
                    {k}
                    <small>{v.join(' · ') || 'Match connectors'}</small>
                  </div>
                  {cable === k && <I.Check />}
                </button>
              ))}
          </>
        ) : (
          Object.entries(reg.connectors)
            .filter(([k]) => hit(k))
            .map(([k, v]) => (
              <button className="linkrow" key={k} onClick={() => show('Connector', k)}>
                <I.Plug />
                <div>
                  {k}
                  <small>{v.pins} contacts</small>
                </div>
                <I.ChevronRight />
              </button>
            ))
        )}
        {search &&
          !(
            tab === 'Devices'
              ? all.map(([k, t]) => t.type + ' ' + t.category + ' ' + k)
              : Object.keys(tab === 'Cables' ? reg.cables : reg.connectors)
          ).some(hit) && <p className="hint">No matching items</p>}
      </div>
      <div className="footpad">
        <Btn className="wide" Icon={I.Plus} onClick={() => show('Builder')}>
          Create custom
        </Btn>
      </div>
    </aside>
  )
}
export function Wave({ samples, color = '#49d4bf', responseData }) {
  const data = responseData || samples
  if (!data) return null
  let peak = Math.max(0.0001, ...data.map(Math.abs))
  const d = seq(235, (i) => {
    let val = data[Math.floor((i * (data.length - 1)) / 234)] || 0
    return (i ? 'L' : 'M') + i + ' ' + (32 - (28 * val) / (responseData ? 24 : peak)).toFixed(2)
  }).join('')
  return (
    <svg className="wave" viewBox="0 0 234 64" preserveAspectRatio="none">
      {seq(11, (i) => (
        <path key={i} stroke="#292c31" d={'M' + i * 23.4 + ' 0v64'} />
      ))}
      {seq(5, (i) => (
        <path key={i} stroke="#292c31" d={'M0 ' + i * 16 + 'h234'} />
      ))}
      <path stroke={color} fill="none" strokeWidth="1.45" d={d} />
    </svg>
  )
}
export const fmt = (x) => (x == null ? 'Unknown' : Number(x.toPrecision(4)).toString())
export function Meter({ values, unit = 'dBFS' }) {
  return (
    <div className="meter">
      {['L', 'R'].map((k, i) => {
        const x = values?.[i] || 0,
          v = db(x)
        return (
          <div key={k}>
            <small>{k}</small>
            <span>
              <i style={{ width: 100 - Math.max(0, Math.min(100, ((v + 60) / 60) * 100)) + '%' }} />
            </span>
            <small>{x ? v.toFixed(1) : '−∞'}</small>
          </div>
        )
      })}
      <div className="scale">
        <small>−60</small>
        <small>−36</small>
        <small>−18</small>
        <small>−6</small>
        <small>0</small>
        <small>{unit}</small>
      </div>
    </div>
  )
}
function NumberField({ v, set, min, max, step, label }) {
  const [draft, update] = useState(null)
  function commit() {
    if (draft !== null && draft !== '' && Number.isFinite(Number(draft)))
      set(Math.min(max, Math.max(min, +draft)))
    update(null)
  }
  return (
    <input
      type="number"
      aria-label={label + ' value'}
      min={min}
      max={max}
      step={step}
      value={draft ?? v}
      onChange={(e) => update(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') update(null)
      }}
    />
  )
}
export function Control({ ctx, n, k, edit, info = true, owner = ctx.full(n.id) }) {
  const { reg, show } = ctx
  const desc = reg.properties[k] || { title: k },
    v = n.params[k]
  const set = (x) => edit(k, x)
  const label = desc.title
  if (v === undefined) return null
  const head = (
    <button
      className="controlName"
      disabled={!info}
      onClick={() => show('Dependency', parameter(owner, k))}
    >
      {label}
      {ctx.p.bindings?.[parameter(owner, k)] && <I.Link2 />}
      {info && <I.Info size={13} />}
    </button>
  )
  if (typeof v === 'boolean')
    return (
      <div className="control line">
        {head}
        <button
          role="switch"
          aria-label={label}
          aria-checked={v}
          className={'switch ' + (v ? 'checked' : '')}
          onClick={() => set(!v)}
        >
          <i />
        </button>
      </div>
    )
  if (desc.options)
    return (
      <div className="control line">
        {head}
        <select value={v} aria-label={label} onChange={(e) => set(e.target.value)}>
          {desc.options.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </div>
    )
  const min = desc.min ?? -100,
    max = desc.max ?? 100
  return (
    <div className="control">
      <div className="line">
        {head}
        <label className="number">
          <NumberField {...{ v, set, min, max, label }} step={desc.step} />
          {desc.unit}
        </label>
      </div>
      <input
        type="range"
        aria-label={label}
        style={{ '--pct': (100 * (v - min)) / (max - min) + '%' }}
        value={v}
        min={min}
        max={max}
        step={desc.step}
        onChange={(e) => set(+e.target.value)}
      />
    </div>
  )
}
export function Related({ ctx, n, portId }) {
  const { g, select, show } = ctx
  const list = g.edges.filter(
    (e) =>
      (e.a === n.id && (!portId || e.ap === portId)) ||
      (e.b === n.id && (!portId || e.bp === portId)),
  )
  return list.length ? (
    list.map((e) => {
      const out = e.a === n.id,
        other = find(g, out ? e.b : e.a)
      return (
        <div key={e.id} className="related">
          <button onClick={() => select(other.id)}>
            <DeviceIcon n={other} />
            <div>
              {other.name}
              <small>
                {out ? 'To ' : 'From '}
                {socket(other, out ? e.bp : e.ap)?.name}
              </small>
            </div>
          </button>
          <Btn title="Inspect cable" Icon={I.Cable} onClick={() => show('Cable', e.id)} />
        </div>
      )
    })
  ) : (
    <p className="hint">No connections</p>
  )
}
export function Issues({ ctx, all = false }) {
  const { issues, n, goIssue } = ctx
  const list = issues.filter(
    (w) => all || w.id === ctx.full(n?.id) || w.id.startsWith(ctx.full(n?.id) + '/'),
  )
  return list.length ? (
    list.map((w, i) => (
      <button className="warning" key={i} onClick={() => goIssue(w)}>
        <I.TriangleAlert />
        {w.text}
      </button>
    ))
  ) : (
    <p className="ok">
      <I.CircleCheck /> No issues detected
    </p>
  )
}
export function Results({ ctx, n }) {
  const { analysis, full, live, p, show } = ctx,
    id = full(n?.id),
    loads = analysis.loads[id],
    elec = analysis.electrical[id],
    meter = live.meters[id],
    samples = live.waves[id]
  const param = n.params
  const amps = n.op === 'amplifier' || param.impedance || param.tap
  const measured = live.measurements || analysis.measurements
  return (
    <>
      {meter && (
        <Section
          title={amps ? 'Signal voltage' : ctx.playing ? 'Live output levels' : 'Output preview'}
          right={
            <Btn title="Open analyzer" Icon={I.Expand} onClick={() => show('Analyzer', n.id)} />
          }
        >
          {amps ? (
            measured[id + ':rms'] != null ? (
              <button className="linkrow" onClick={() => show('Dependency', id + ':rms')}>
                {fmt(measured[id + ':rms'])} V RMS · block
              </button>
            ) : (
              <p>{fmt(meter[0])} V · sine-equivalent peak</p>
            )
          ) : (
            <Meter values={meter} />
          )}
          <Wave samples={samples} />
        </Section>
      )}
      {elec && (
        <Section
          title={
            n.params.powerMode === 'AC' || n.ports[0]?.signal === 'AC'
              ? 'Calculated AC · RMS'
              : 'Calculated DC'
          }
        >
          {Object.entries(elec).map(([k, v]) => (
            <button
              className="linkrow"
              key={k}
              onClick={() => show('Dependency', id + ':electrical:' + k)}
            >
              {k} · {fmt(v)} {{ voltage: 'V', secondary: 'V', current: 'A', power: 'W' }[k]}
            </button>
          ))}
        </Section>
      )}
      {loads && (
        <Section title="Calculated loads">
          {Object.entries(loads).map(([k, q]) => (
            <button key={k} className="linkrow" onClick={() => show('Dependency', q.prefix + 'z')}>
              {socket(n, k)?.name} · {q.z ? fmt(q.z) + ' Ω' : 'No known load'}
              {q.taps != null ? ' · ' + q.taps + ' W' : ''}
              {q.disabled ? ' · Off' : ''}
            </button>
          ))}
        </Section>
      )}
      {measured[id + ':delivered'] != null && (
        <Section title="Load results">
          <button className="linkrow" onClick={() => show('Dependency', id + ':delivered')}>
            {fmt(measured[id + ':delivered'])} W · block mean
          </button>
          {measured[id + ':spl'] != null && (
            <button className="linkrow" onClick={() => show('Dependency', id + ':spl')}>
              {fmt(measured[id + ':spl'])} dB SPL · estimated at 1 m
            </button>
          )}
        </Section>
      )}
    </>
  )
}
export function Response({ ctx, n }) {
  const params = { ...n.params }
  if (n.bypass?.includes('EQ') || (n.inserts && !n.inserts.includes('EQ'))) params.eq = false
  if (n.bypass?.includes('Filters') || (n.inserts && !n.inserts.includes('Filters')))
    params.hpf = params.lpf = false
  const data = seq(235, (i) => response(params, ctx.p.rate, 20 * 1000 ** (i / 234)))
  return (
    <>
      <h4>Filter response · ±24 dB</h4>
      <Wave responseData={data} color="#fc8449" />
      <div className="line">
        <small>20 Hz</small>
        <small>1 kHz</small>
        <small>20 kHz</small>
      </div>
    </>
  )
}
export function PortList({ ctx, n }) {
  return (
    <>
      {n.ports.map((s) => (
        <button
          className="linkrow"
          key={s.id}
          onClick={() => ctx.show('Port', { id: n.id, port: s.id })}
        >
          <b className="dot" style={{ color: ctx.reg.signals[s.signal] }} />
          <div>
            {s.name}
            <small>
              {s.dir} · {s.signal} · {s.connector}
            </small>
          </div>
          <I.ChevronRight />
        </button>
      ))}
      <Btn Icon={I.Plus} className="wide" onClick={() => ctx.show('New port', n.id)}>
        Add port
      </Btn>
    </>
  )
}
function analysisState(ctx, n) {
  return ctx.analysis.states[ctx.full(n.id)] !== false
}
export function Inspector({ ctx }) {
  const {
    n,
    hideInspector,
    show,
    editNode,
    param,
    enter,
    traceMode,
    setTrace,
    reg,
    p,
    setProject,
  } = ctx
  const [tab, setTab] = useState('Properties')
  if (!n)
    return (
      <aside className="inspector">
        <h2>
          Inspector
          <span className="grow" />
          <Btn title="Close inspector" Icon={I.X} onClick={hideInspector} />
        </h2>
        <section>
          <h3>{p.name}</h3>
          <p>Select a component, port or cable to inspect its behavior.</p>
          <Issues ctx={ctx} all />
        </section>
      </aside>
    )
  const isMixer = n.op === 'mixer',
    edit = (k, v) => param(n.id, k, v)
  const controls = (keys) => keys.map((k) => <Control key={k} {...{ ctx, n, k, edit }} />)
  return (
    <aside className="inspector" key={n.id}>
      <h2>
        Inspector
        <span className="grow" />
        <Btn title="Device actions" Icon={I.Ellipsis} onClick={() => show('Device', n.id)} />
        <Btn title="Close inspector" Icon={I.X} onClick={hideInspector} />
      </h2>
      <div className="identity">
        <span>
          <DeviceIcon n={n} size={23} />
        </span>
        <div>
          <h3>{n.name}</h3>
          <small>
            {n.type}
            {isMixer
              ? ' · ' + n.inside.nodes.filter((x) => x.op === 'channel').length + ' channels'
              : ''}
          </small>
        </div>
      </div>
      <Tabs items={['Properties', 'Ports', 'Model']} value={tab} set={setTab} />
      <div className="scroll detail">
        {tab === 'Properties' ? (
          <>
            <Section title="General" closed={isMixer && window.innerHeight < 870}>
              <label className="field">
                Name
                <input
                  value={n.name}
                  onChange={(e) => editNode(n.id, (d) => (d.name = e.target.value))}
                />
              </label>
              {isMixer && (
                <label className="field">
                  Sample rate
                  <select
                    value={p.rate}
                    onChange={(e) => setProject((d) => (d.rate = +e.target.value))}
                  >
                    {[44100, 48000, 96000].map((r) => (
                      <option value={r} key={r}>
                        {r / 1000} kHz
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {n.op === 'source' && (
                <Btn className="wide" Icon={I.AudioLines} onClick={() => show('Audio file', n.id)}>
                  Load audio file
                </Btn>
              )}
            </Section>
            {isMixer ? (
              <Section title="Master controls">
                {controls(['master', 'pan'])}
                <div className="split">
                  {['mute', 'solo'].map((k) => (
                    <Btn
                      key={k}
                      title={k === 'solo' ? 'Solo AUX 1 on monitor out' : 'Mute main bus'}
                      className={'wide ' + k}
                      active={n.params[k]}
                      onClick={() => edit(k, !n.params[k])}
                    >
                      {k === 'solo' ? 'Solo' : 'Mute'}
                    </Btn>
                  ))}
                </div>
              </Section>
            ) : null}
            <Results ctx={ctx} n={n} />
            {n.params.powerMode && (
              <Section
                title="Power"
                closed={n.params.powerMode === 'Internal'}
                right={
                  <small className={analysisState(ctx, n) ? 'powerOn' : 'bad'}>
                    {analysisState(ctx, n)
                      ? n.params.powerMode === 'Internal'
                        ? 'Internal'
                        : 'Powered'
                      : 'Offline'}
                  </small>
                }
              >
                {controls([
                  'powerMode',
                  ...(n.params.powerMode !== 'Internal' ? ['nominal', 'demand', 'tolerance'] : []),
                ])}
                {n.params.powerMode !== 'Internal' && (
                  <p>
                    Connect both supply terminals. Nominal voltage and demand define a resistive
                    load.
                  </p>
                )}
              </Section>
            )}

            {isMixer ? (
              <Section title="Bus controls" closed>
                {controls(
                  Object.keys(n.params)
                    .slice(4)
                    .filter((k) => !['nominal', 'powerMode', 'demand', 'tolerance'].includes(k)),
                )}
              </Section>
            ) : (
              Object.keys(n.params).length > 0 && (
                <Section title="Parameters">
                  {controls(
                    Object.keys(n.params).filter(
                      (k) => !['nominal', 'powerMode', 'demand', 'tolerance'].includes(k),
                    ),
                  )}
                </Section>
              )
            )}
            <Section title="Connections" closed>
              <Related ctx={ctx} n={n} />
            </Section>
            <Section title="Diagnostics">
              <Issues ctx={ctx} />
            </Section>
            <div className="hint">
              Generic model · editable assumptions. Results are calculated estimates.
            </div>
          </>
        ) : tab === 'Ports' ? (
          <section>
            <PortList ctx={ctx} n={n} />
          </section>
        ) : (
          <>
            <Section title="Dependencies">
              <Btn
                className="wide"
                Icon={I.GitBranch}
                onClick={() => show('Dependencies', ctx.full(n.id))}
              >
                Explore properties
              </Btn>
            </Section>
            <Section title="Signal trace">
              <div className="split">
                {['Upstream', 'Downstream'].map((mode) => (
                  <Btn
                    key={mode}
                    className="wide"
                    active={traceMode === mode}
                    onClick={() => setTrace(traceMode === mode ? '' : mode)}
                  >
                    {mode}
                  </Btn>
                ))}
              </div>
              <Related ctx={ctx} n={n} />
            </Section>
            <Section title="Behavior">
              <button className="linkrow" onClick={() => show('Operation', n.id)}>
                <I.Workflow />
                {n.op}
                <I.ChevronRight />
              </button>
              {Array.from(ctx.analysis.graph.nodes.values())
                .filter((x) => x.owner === ctx.full(n.id) && x.formula && !x.edge)
                .map((x) => (
                  <button key={x.id} className="linkrow" onClick={() => show('Calculation', x.id)}>
                    <I.Sigma />
                    {x.label}
                    <I.ChevronRight />
                  </button>
                ))}
              <Response ctx={ctx} n={n} />
            </Section>
            <Section title="Structure">
              <Btn className="wide" Icon={I.Boxes} onClick={() => enter(n.id)}>
                {n.op === 'channel'
                  ? 'Processing chain'
                  : n.op === 'group' || n.op === 'mixer'
                    ? 'Open internals'
                    : n.op === 'junction'
                      ? 'Bus operation'
                      : 'Create composite'}
              </Btn>
              <Btn className="wide" Icon={I.PanelsTopLeft} onClick={() => show('Panel', n.id)}>
                Edit panel
              </Btn>
              <Btn className="wide" Icon={I.Timer} onClick={() => show('Events')}>
                Scheduled events
              </Btn>
            </Section>
          </>
        )}
      </div>
      <div className="footpad">
        <Btn
          className="wide"
          Icon={isMixer ? I.SlidersVertical : I.PanelsTopLeft}
          onClick={() => show(isMixer ? 'Mixer' : 'Panel', n.id)}
        >
          {isMixer ? 'Open mixer' : 'Device panel'}
        </Btn>
      </div>
    </aside>
  )
}

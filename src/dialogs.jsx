import React, { useState, useRef } from 'react'
import {
  X,
  ChevronLeft,
  ChevronRight,
  SlidersVertical,
  Plus,
  Copy,
  Save,
  Trash2,
  Boxes,
  PanelTop,
  AudioLines,
  Download,
  Upload,
  Folder,
  CheckCircle2,
  Plug,
  Cable,
  Activity,
  Play,
  Info,
  Timer,
  ArrowUp,
  ArrowDown,
  Settings2,
  Search,
  Waypoints,
  GitBranch,
} from 'lucide-react'
import {
  Btn,
  DeviceIcon,
  Picture,
  Control,
  Wave,
  Meter,
  Tabs,
  PortList,
  Results,
  Related,
  Issues,
  Response,
  Section,
  fmt,
} from './ui.jsx'
import {
  templates,
  example,
  examples,
  find,
  socket,
  create,
  port,
  seq,
  uid,
  clone,
  addChannel,
  trace,
  at,
  link,
} from './model.js'
import { compatibility, db, lin } from './engine.js'
const field = (label, value, set, options = null, type = 'text') => (
  <label className="field">
    {label}
    {options ? (
      <select value={value} onChange={(e) => set(e.target.value)}>
        {options.map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </select>
    ) : (
      <input
        type={type}
        value={value}
        onChange={(e) => set(type === 'number' ? +e.target.value : e.target.value)}
      />
    )}
  </label>
)
function Row({ Icon = ChevronRight, label, sub, onClick }) {
  return (
    <button className="linkrow" onClick={onClick}>
      <Icon />
      <div>
        {label}
        {sub && <small>{sub}</small>}
      </div>
      <ChevronRight />
    </button>
  )
}
const safeName = (s) => s.trim() && s.length <= 60 && !(s in Object.prototype)
function Projects({ ctx }) {
  const { p, setProject, projects, load, exportFile, importFile } = ctx
  const file = useRef()
  return (
    <>
      <h3>Current project</h3>
      {field('Project name', p.name, (name) => setProject((d) => (d.name = name), 'name'))}
      <div className="split actions">
        <Btn className="wide" Icon={Upload} onClick={() => file.current.click()}>
          Import JSON
        </Btn>
        <input
          type="file"
          hidden
          ref={file}
          accept=".json"
          onChange={(e) => importFile(e.target.files[0])}
        />
        <Btn className="wide" Icon={Download} onClick={exportFile}>
          Export JSON
        </Btn>
      </div>
      <h4>Saved on this browser</h4>
      {projects.map((d) => (
        <Row
          key={d.id}
          label={d.name || 'Untitled'}
          Icon={p.id === d.id ? CheckCircle2 : Folder}
          sub={d.nodes.length + ' devices'}
          onClick={() => (p.id === d.id ? ctx.close() : load(d))}
        />
      ))}
      <h4>New project</h4>
      {examples
        .slice()
        .reverse()
        .map((k) => (
          <Row
            key={k}
            label={k}
            Icon={Plus}
            onClick={() => load(example(k, window.innerWidth < 640))}
          />
        ))}
      <p>
        Projects autosave in this browser. Export JSON to move them between computers. Loaded sound
        files stay in memory for this session only.
      </p>
    </>
  )
}
function Device({ ctx, n }) {
  const { show, graph, select, dismiss, setProject, remove, enter, notice, refit } = ctx
  const [name, setName] = useState(n.name)
  return (
    <>
      <h3>{n.name}</h3>
      <p>
        {n.type} · {n.id}
      </p>
      {n.op === 'mixer' && (
        <Row Icon={SlidersVertical} label="Open mixer" onClick={() => show('Mixer', n.id)} />
      )}
      <Row Icon={PanelTop} label="Front and rear panels" onClick={() => show('Panel', n.id)} />
      <Row
        Icon={Boxes}
        label={
          n.op === 'channel'
            ? 'Processing chain'
            : n.op === 'group' || n.op === 'mixer'
              ? 'Open internal architecture'
              : 'Compose with other devices'
        }
        onClick={() => enter(n.id)}
      />
      <Row Icon={Plug} label="All ports" onClick={() => show('Ports', n.id)} />
      <Row Icon={Activity} label="Analyze signal" onClick={() => show('Analyzer', n.id)} />
      <Row Icon={Waypoints} label="Inspect behavior" onClick={() => show('Operation', n.id)} />
      {n.op !== 'channel' && n.op !== 'junction' && (
        <>
          <Row
            Icon={Copy}
            label="Duplicate device"
            onClick={() => {
              const a = { ...clone(n), id: uid(), name: n.name + ' copy', x: n.x + 50, y: n.y + 65 }
              graph((d) => d.nodes.push(a))
              select(a.id)
              dismiss()
              refit()
            }}
          />
          {field('Template name', name, setName)}
          <Btn
            className="wide"
            Icon={Save}
            disabled={!safeName(name)}
            onClick={() => {
              setProject((d) => (d.custom[uid()] = { ...clone(n), id: uid(), type: name }))
              dismiss()
              notice('Saved to Custom in this project')
            }}
          >
            Save reusable template
          </Btn>
        </>
      )}
      {n.op !== 'junction' && <Row Icon={Trash2} label="Delete device" onClick={remove} />}
    </>
  )
}
function Order({ c, reorder }) {
  const order = c.order || []
  return (
    <div className="stageOrder">
      {order.map((name, i) => (
        <div className="line" key={name}>
          {name}
          <div className="split">
            {[-1, 1].map((j) => (
              <Btn
                key={j}
                title={(j < 0 ? 'Move up ' : 'Move down ') + name}
                disabled={!order[i + j]}
                Icon={j < 0 ? ArrowUp : ArrowDown}
                onClick={() => {
                  const next = [...order]
                  ;[next[i], next[i + j]] = [next[i + j], next[i]]
                  reorder(next)
                }}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
function Mixer({ ctx, n }) {
  const { editNode, param, show, enter, live, full } = ctx
  const channels = n.inside.nodes.filter((a) => a.op === 'channel')
  const [focus, setFocus] = useState(channels[0]?.id || 'master'),
    [tab, setTab] = useState('Input')
  const c = find(n.inside, focus)
  const keysets = {
    Input: ['gain', 'trim', 'phantom', 'polarity', 'pad', 'hpf', 'hp', 'lpf', 'lp'],
    EQ: ['eq', 'low', 'mid', 'high'],
    Dynamics: ['gate', 'gateLevel', 'comp', 'threshold', 'ratio', 'limiter', 'ceiling'],
    Routing: ['pan', 'aux', 'aux2', 'pre', 'fx', 'main', 'group', 'dcaOn', 'matrixOn'],
  }
  const edit = (id, k, v) =>
    editNode(
      n.id,
      (d) => {
        const ch = find(d.inside, id)
        ch.params[k] = v
        ;(ch.provenance ??= {})[k] = 'User-defined'
      },
      id + k,
    )
  function strip(a, i) {
    const master = a === n,
      k = master ? 'master' : 'fader',
      v = a.params[k],
      enabled = master || n.inside.edges.some((e) => e.a === a.id && e.b === 'sum')
    const set = (k, v) => (master ? param(a.id, k, v) : edit(a.id, k, v))
    const id = master ? 'master' : a.id,
      values = live.meters[full(n.id) + (master ? '' : '/' + id)]
    const level = db(values?.[0] || 0)
    return (
      <div className={'strip ' + (id === focus ? 'chosen' : '')} key={id}>
        <button
          className="stripname"
          onClick={() => {
            setFocus(id)
            setTab('Input')
          }}
        >
          {master ? 'Main' : socket(n, a.id)?.name}
        </button>
        <small>{!enabled ? 'Offline' : master ? 'Stereo' : socket(n, a.id)?.signal}</small>
        <div className="vert">
          <input
            type="range"
            min="-90"
            max="12"
            value={v}
            aria-label={a.name + ' level'}
            onChange={(e) => set(k, +e.target.value)}
          />
          <span>
            <i style={{ height: Math.min(100, Math.max(0, (level + 60) / 0.6)) + '%' }} />
          </span>
        </div>
        <small>{v} dB</small>
        <div className="split">
          {['mute', 'solo'].map((x) => (
            <Btn
              title={a.name + ' ' + x}
              key={x}
              active={a.params[x]}
              onClick={() => set(x, !a.params[x])}
            >
              {x[0].toUpperCase()}
            </Btn>
          ))}
        </div>
        <Btn
          title={'Edit ' + a.name}
          Icon={Settings2}
          onClick={() => {
            setFocus(id)
            setTab('Input')
          }}
        />
      </div>
    )
  }
  return (
    <>
      <div className="line">
        <h3>{n.name}</h3>
        <div className="split">
          <Btn
            className="wide"
            Icon={Plus}
            disabled={channels.length >= 32}
            onClick={() => editNode(n.id, (d) => addChannel(d))}
          >
            Add channel
          </Btn>
          <Btn Icon={Boxes} title="Open internal architecture" onClick={() => enter(n.id)} />
        </div>
      </div>
      <div className="console">
        {channels.map(strip)}
        {strip(n)}
      </div>
      <div className="line">
        <h3>{c ? c.name : 'Main bus'}</h3>
        {c && (
          <Btn onClick={() => show('Port', { id: n.id, port: c.id })} Icon={Plug}>
            Input port
          </Btn>
        )}
      </div>
      {c && <Tabs items={[...Object.keys(keysets), 'Chain']} value={tab} set={setTab} />}
      {c && tab === 'Chain' && (
        <Order
          c={c}
          reorder={(order) => editNode(n.id, (d) => (find(d.inside, c.id).order = order))}
        />
      )}
      <div className="controlGrid">
        {(c ? keysets[tab] || [] : Object.keys(n.params)).map((k) => (
          <Control
            key={k}
            ctx={ctx}
            n={c || n}
            k={k}
            info={!c}
            edit={(k, v) => (c ? edit(c.id, k, v) : param(n.id, k, v))}
          />
        ))}
      </div>
      {c && (
        <>
          <Response ctx={ctx} n={c} />
          <p>
            Use Chain to reorder the six processing stages before the fader. Pre-fader sends follow
            mute. Inspect individual controls inside the channel node.
          </p>
        </>
      )}
      <p>
        Subgroup 1 feeds both mains. DCA 1 adjusts assigned post-fader levels. FX uses a delayed
        return. Main Solo switches the monitor output to AUX 1.
      </p>
    </>
  )
}
function Panel({ ctx, n }) {
  const [tab, setTab] = useState('Front')
  const { param, editNode, show } = ctx
  return (
    <>
      <h3>{n.name}</h3>
      <Tabs value={tab} set={setTab} items={['Front', 'Rear', 'Customize']} />
      {tab === 'Rear' ? (
        <PortList ctx={ctx} n={n} />
      ) : tab === 'Front' ? (
        <>
          <div className="panelArt">
            <Picture n={n} />
          </div>
          <div className="controlGrid">
            {n.panel.map((k) => (
              <Control ctx={ctx} n={n} k={k} key={k} edit={(k, v) => param(n.id, k, v)} />
            ))}
          </div>
          {n.op === 'mixer' && (
            <Row
              Icon={SlidersVertical}
              label="Channel strips"
              onClick={() => show('Mixer', n.id)}
            />
          )}
          <Results ctx={ctx} n={n} />
        </>
      ) : (
        <>
          <p>
            Choose a faceplate and arrange the controls in reading order. Save a reusable copy from
            device actions.
          </p>
          {field('Illustration', n.art, (v) => editNode(n.id, (d) => (d.art = v)), [
            ...new Set([n.art, ...Object.values(templates).map((t) => t.art)]),
          ])}
          {[...n.panel, ...Object.keys(n.params).filter((k) => !n.panel.includes(k))].map(
            (k, i) => (
              <div key={k} className="line paneledit">
                <label>
                  <input
                    type="checkbox"
                    checked={n.panel.includes(k)}
                    onChange={() =>
                      editNode(
                        n.id,
                        (d) =>
                          (d.panel = d.panel.includes(k)
                            ? d.panel.filter((x) => x !== k)
                            : [...d.panel, k]),
                      )
                    }
                  />
                  {ctx.reg.properties[k]?.title || k}
                </label>
                {n.panel.includes(k) && (
                  <div className="split">
                    {[-1, 1].map((j) => (
                      <Btn
                        title={j < 0 ? 'Move up' : 'Move down'}
                        Icon={j < 0 ? ArrowUp : ArrowDown}
                        key={j}
                        disabled={!n.panel[i + j]}
                        onClick={() =>
                          editNode(
                            n.id,
                            (d) => ([d.panel[i + j], d.panel[i]] = [d.panel[i], d.panel[i + j]]),
                          )
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            ),
          )}
        </>
      )}
    </>
  )
}
function Builder({ ctx }) {
  const { reg, setProject, notice, add, graph, select, dismiss, refit } = ctx
  const [tab, T] = useState('Device'),
    [name, N] = useState(''),
    [a, A] = useState('XLR 3'),
    [b, B] = useState('TRS 6.35'),
    [pins, P] = useState('Hot, Cold, Shield'),
    [steps, S] = useState([{ op: 'gain', value: 0 }]),
    [model, M] = useState('custom')
  const connectors = Object.keys(reg.connectors)
  function save() {
    if (!safeName(name)) return notice('Choose a valid name')
    if (tab === 'Connector') {
      if (reg.connectors[name]) return notice('This connector already exists')
      const list = pins.split(',').map((x) => x.trim())
      if (list.length > 512 || list.some((x) => !x)) return notice('Enter each contact name')
      setProject((d) => {
        ;(d.registry.connectors ??= {})[name] = { geometry: name, pins: list.length }
        ;(d.registry.pinouts ??= {})[name] = list
      })
    } else if (tab === 'Cable') {
      if (reg.cables[name] || name === 'Auto') return notice('This cable already exists')
      setProject((d) => ((d.registry.cables ??= {})[name] = [a, b]))
    } else {
      if (
        steps.some(
          (s) =>
            !Number.isFinite(s.value) ||
            Math.abs(s.value) > 20000 ||
            (s.op === 'filter' && s.value < 1),
        )
      )
        return notice('Check operation values')
      const d = create(tab === 'Adapter' ? 'adapter' : model, 0, 0, name)
      d.type = name
      if (d.op === 'custom') d.steps = steps
      if (tab === 'Adapter' || d.op === 'custom') {
        d.ports[0].connector = a
        d.ports[1].connector = b
      }
      setProject((p) => {
        p.custom[uid()] = clone(d)
        const sub = at(p, ctx.path)
        d.x = Math.max(-310, ...sub.nodes.map((x) => x.x)) + 310
        sub.nodes.push(d)
      })
      select(d.id)
      refit()
    }
    dismiss()
    notice('Saved ' + name + ' in this project')
  }
  return (
    <>
      <Tabs items={['Device', 'Connector', 'Cable', 'Adapter']} value={tab} set={T} />
      {field('Name', name, N)}
      {tab === 'Device' && (
        <label className="field">
          Base model
          <select value={model} onChange={(e) => M(e.target.value)}>
            {Object.entries(templates)
              .reverse()
              .map(([k, d]) => (
                <option key={k} value={k}>
                  {d.type}
                </option>
              ))}
          </select>
        </label>
      )}
      {tab === 'Connector' ? (
        <>
          {field('Pins in order', pins, P)}
          <p>Separate contact labels with commas. The name identifies the physical geometry.</p>
        </>
      ) : tab !== 'Device' || model === 'custom' ? (
        <>
          {field('End A', a, A, connectors)}
          {field('End B', b, B, connectors)}
        </>
      ) : null}
      {tab === 'Device' && model === 'custom' && (
        <>
          <h4>Processing chain</h4>
          <p>
            Operations run in sequence after the device gain. Gain and limit use dB, filter sets a
            low-pass in Hz, and offset adds a sample value.
          </p>
          {steps.map((s, i) => (
            <div key={i} className="split step">
              <select
                aria-label="Operation"
                value={s.op}
                onChange={(e) =>
                  S(
                    steps.map((a, j) =>
                      j === i
                        ? { op: e.target.value, value: e.target.value === 'filter' ? 1000 : 0 }
                        : a,
                    ),
                  )
                }
              >
                {['gain', 'invert', 'limit', 'filter', 'offset'].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <input
                type="number"
                aria-label="Operation value"
                disabled={s.op === 'invert'}
                value={s.value}
                onChange={(e) =>
                  S(steps.map((a, j) => (j === i ? { ...s, value: +e.target.value } : a)))
                }
              />
              <Btn
                title="Remove step"
                Icon={Trash2}
                onClick={() => S(steps.filter((_, j) => i !== j))}
              />
            </div>
          ))}
          <Btn className="wide" Icon={Plus} onClick={() => S([...steps, { op: 'gain', value: 0 }])}>
            Add operation
          </Btn>
        </>
      )}
      <div className="actions">
        <Btn className="primary" onClick={save}>
          Create {tab.toLowerCase()}
        </Btn>
      </div>
    </>
  )
}
function PortCard({ ctx, n, keyId }) {
  const { reg, show, editNode, close, g, graph, notice } = ctx
  const s = socket(n, keyId)
  const [fresh, F] = useState(() => port(uid(), 'New port'))
  const value = s || fresh
  const edit = (key, v) =>
    s ? editNode(n.id, (d) => (socket(d, s.id)[key] = v)) : F({ ...fresh, [key]: v })
  const fields = {
    name: 'Port name',
    role: 'Functional role',
    dir: 'Direction',
    connector: 'Connector',
    gender: 'Gender',
    signal: 'Signal',
    protocol: 'Protocol',
    channels: 'Logical channels',
    shared: 'Shared flow',
    maxVoltage: 'Max voltage (V)',
    impedance: 'Impedance (Ω)',
  }
  const opts = {
    dir: ['in', 'out', 'io'],
    connector: Object.keys(reg.connectors),
    gender: ['Male', 'Female', 'Neutral', 'Socket', 'Plug', 'None'],
    signal: Object.keys(reg.signals),
    protocol: Object.keys(reg.protocols),
    shared: ['None', 'Phantom', 'Ground', 'DC', 'Control', 'Sync'],
  }
  const [dest, setDest] = useState('')
  const targets = g.nodes
    .filter((t) => t.id !== n.id)
    .flatMap((t) =>
      t.ports
        .filter((a) => value.dir === 'io' || a.dir !== value.dir)
        .map((a) => [t.id + ':' + a.id, t.name + ' · ' + a.name]),
    )
  const bind = n.inside.nodes.flatMap((t) =>
    t.ports.map((a) => [t.id + ':' + a.id, t.name + ' · ' + a.name]),
  )
  return (
    <>
      <h3>
        {n.name} · {s?.name || 'New port'}
      </h3>
      {Object.entries(fields).map(([k, label]) => (
        <React.Fragment key={k}>
          {field(
            label,
            value[k] ?? (k === 'shared' ? 'None' : ''),
            (v) => edit(k, k === 'channels' ? Math.max(1, Math.floor(v)) : v),
            opts[k],
            ['channels', 'maxVoltage', 'impedance'].includes(k) ? 'number' : 'text',
          )}
        </React.Fragment>
      ))}
      {n.op === 'group' && (
        <label className="field">
          Internal terminal
          <select value={value.binding || ''} onChange={(e) => edit('binding', e.target.value)}>
            <option value="">Unassigned</option>
            {bind.map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        </label>
      )}
      <Row
        Icon={Plug}
        label="Connector and pinout"
        sub={value.connector}
        onClick={() => show('Connector', value.connector)}
      />
      {s ? (
        <>
          <h4>Connections</h4>
          <Related ctx={ctx} n={n} portId={s.id} />
          <div className="split">
            <select value={dest} aria-label="Connect to" onChange={(e) => setDest(e.target.value)}>
              <option value="">Connect to…</option>
              {targets.map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <Btn
              className="primary"
              disabled={!dest}
              onClick={() => {
                const [id, key] = dest.split(':'),
                  e =
                    s.dir === 'in'
                      ? link(id, key, n.id, s.id, ctx.cable)
                      : link(n.id, s.id, id, key, ctx.cable)
                if (
                  g.edges.some((a) => a.a === e.a && a.ap === e.ap && a.b === e.b && a.bp === e.bp)
                )
                  return notice('Already connected')
                graph((d) => d.edges.push(e))
                setDest('')
              }}
            >
              Connect
            </Btn>
          </div>
          <p>
            {reg.rules.direction} {reg.rules.signal} Port ratings are user inputs. Blank values are
            unknown.
          </p>
          {n.op === 'mixer' && (
            <p>
              Input routing uses the matching channel strip ID. Use Add channel to create a
              processed input.
            </p>
          )}
        </>
      ) : (
        <Btn
          className="primary"
          onClick={() => {
            editNode(n.id, (d) => d.ports.push(fresh))
            close()
          }}
        >
          Add port
        </Btn>
      )}
    </>
  )
}
function EdgeCard({ ctx, id }) {
  const { g, reg, graph, show, dismiss } = ctx,
    e = g.edges.find((a) => a.id === id),
    a = find(g, e.a),
    b = find(g, e.b),
    from = socket(a, e.ap),
    to = socket(b, e.bp)
  const problem = compatibility(from, to, e.kind, reg)
  const edit = (k, v) => graph((d) => (d.edges.find((a) => a.id === id)[k] = v))
  return (
    <>
      <h3>
        {from.signal} · {from.connector}
      </h3>
      <p>
        {from.protocol} · {from.channels} channel(s) · {id}
      </p>
      <Row
        label={a.name}
        sub={from.name + ' · ' + from.connector}
        Icon={Plug}
        onClick={() => show('Port', { id: a.id, port: e.ap })}
      />
      <Row
        label={b.name}
        sub={to.name + ' · ' + to.connector}
        Icon={Plug}
        onClick={() => show('Port', { id: b.id, port: e.bp })}
      />
      {field('Cable', e.kind, (v) => edit('kind', v), ['Auto', ...Object.keys(reg.cables)])}
      {field(
        'Insertion loss (dB)',
        e.loss,
        (v) => edit('loss', Math.min(90, Math.max(0, v))),
        null,
        'number',
      )}
      <p>Amplitude factor · {fmt(e.loss >= 90 ? 0 : 10 ** (-e.loss / 20))} ×</p>
      {from.shared === 'Phantom' && to.shared === 'Phantom' && (
        <p>
          Reverse phantom path ·{' '}
          {find(b.inside, e.bp)?.params.phantom || b.params.phantom ? '48 V enabled' : 'Off'}
        </p>
      )}
      <p className={problem ? 'warning' : 'ok'}>{problem || 'Compatible typed interfaces'}</p>
      <p>
        {reg.rules.protocol} Connector fit assumes a mating cable end. Verify individual wiring and
        ratings independently.
      </p>
      <Btn
        className="wide"
        Icon={Trash2}
        onClick={() => {
          graph((d) => (d.edges = d.edges.filter((t) => t.id !== id)))
          dismiss()
        }}
      >
        Disconnect
      </Btn>
    </>
  )
}
function Events({ ctx }) {
  const { g, p, path, setProject, notice } = ctx
  const [id, D] = useState(ctx.n?.id || g.nodes[0]?.id),
    [k, K] = useState(''),
    [time, T] = useState(2),
    [v, V] = useState(0)
  const n = find(g, id)
  const opts = Object.keys(n?.params || {}).filter((k) => typeof n.params[k] !== 'string')
  return (
    <>
      <p>
        Events apply on the next simulation run, in seconds from start. Changes persist in the
        project.
      </p>
      <select
        value={id}
        aria-label="Device"
        onChange={(e) => {
          D(e.target.value)
          K('')
        }}
      >
        {g.nodes.map((n) => (
          <option key={n.id} value={n.id}>
            {n.name}
          </option>
        ))}
      </select>
      <label className="field">
        Parameter
        <select
          value={k}
          onChange={(e) => {
            K(e.target.value)
            V(n.params[e.target.value])
          }}
        >
          <option value="">Choose…</option>
          {opts.map((k) => (
            <option key={k} value={k}>
              {ctx.reg.properties[k]?.title || k}
            </option>
          ))}
        </select>
      </label>
      {field('Time (s)', time, T, null, 'number')}
      {k && (
        <Control ctx={ctx} k={k} info={false} n={{ params: { [k]: v } }} edit={(k, v) => V(v)} />
      )}
      <Btn
        className="wide"
        Icon={Timer}
        disabled={!k || time < 0 || time > 86400}
        onClick={() => {
          setProject((d) => d.events.push({ id: uid(), time, node: id, path, k, value: v }))
          notice('Event scheduled')
        }}
      >
        Add event
      </Btn>
      {p.events.map((ev) => (
        <div className="line" key={ev.id}>
          <p>
            {ev.time}s · {find(at(p, ev.path), ev.node)?.name || 'Missing device'} · {ev.k} ={' '}
            {String(ev.value)}
          </p>
          <Btn
            title="Remove event"
            Icon={Trash2}
            onClick={() => setProject((d) => (d.events = d.events.filter((a) => a.id !== ev.id)))}
          />
        </div>
      ))}
    </>
  )
}
function Flows({ ctx }) {
  const [filter, F] = useState('Signal')
  const { g, reg, show, n } = ctx
  let lines = []
  for (const e of g.edges) {
    const a = find(g, e.a),
      b = find(g, e.b),
      s = socket(a, e.ap),
      t = socket(b, e.bp)
    const type = ['AC', 'DC', 'Ground', 'Phantom'].includes(s.signal)
      ? 'Power'
      : ['Control', 'Sync'].includes(s.signal)
        ? 'Control'
        : 'Signal'
    if (filter === type) lines.push({ a, b, e, s, t, role: s.signal })
    if (filter === 'Power' && s.shared === 'Phantom' && t.shared === 'Phantom')
      lines.push({
        a: b,
        b: a,
        e,
        s: t,
        t: s,
        role: find(b.inside, e.bp)?.params.phantom || b.params.phantom ? '48 V' : 'Phantom off',
      })
  }
  return (
    <>
      <Tabs value={filter} set={F} items={['Signal', 'Power', 'Control']} />
      {lines.length ? (
        lines.map(({ a, b, s, t, e, role }, i) => (
          <button key={i} className="flowrow" onClick={() => show('Cable', e.id)}>
            <div>
              {a.name}
              <small>{s.name}</small>
            </div>
            <span style={{ color: reg.signals[s.signal] }}>
              {role}
              <hr />
            </span>
            <div>
              {b.name}
              <small>{t.name}</small>
            </div>
          </button>
        ))
      ) : (
        <p>No {filter.toLowerCase()} paths at this level.</p>
      )}
      {n && (
        <>
          <h4>Trace from {n.name}</h4>
          <div className="split">
            {['Upstream', 'Downstream'].map((k) => (
              <Btn
                className="wide"
                key={k}
                onClick={() => {
                  ctx.setTrace(k)
                  ctx.dismiss()
                }}
              >
                {k}
              </Btn>
            ))}
          </div>
        </>
      )}
      <p>
        Power and control paths describe wiring. Only the supported DC elements and phantom
        dependencies are solved. Protocol transport and hardware control are outside this model.
      </p>
    </>
  )
}
function Explanation({ ctx, n, k, title }) {
  const { reg, show, param, g, full, live } = ctx
  const eq = [
      ...(reg.operations[n.op] || []),
      ...(n.element === 'transformer' ? ['turns'] : n.element === 'diode' ? ['diode'] : []),
    ],
    props = Object.keys(n.params),
    affected = [...trace(g, n.id)].slice(1)
  const val = n.params[k],
    def = reg.properties[k],
    meter = live.meters[full(n.id)]
  const activeEquation = title === 'Equation' ? k : null
  const values = n.params
  const electrical = live.electrical?.[full(n.id)] || ctx.analysis.electrical[full(n.id)]
  const gain = (values.gain ?? values.master ?? 0) + (values.trim || 0) - (values.pad ? 20 : 0)
  const loads = ctx.analysis.loads[full(n.id)]
  const calc = {
    gain: gain + ' dB gives a linear multiplier of ' + fmt(lin(gain)) + ' before dynamics.',
    pan:
      'Equal-power channel coefficients · L ' +
      fmt(Math.cos((((values.pan || 0) + 100) * Math.PI) / 400)) +
      ' · R ' +
      fmt(Math.sin((((values.pan || 0) + 100) * Math.PI) / 400)) +
      (n.op === 'mixer' ? ' · Main balance is normalized by √2.' : ''),
    mix:
      (n.op === 'mixer' ? n.inside.edges.length : g.edges.filter((e) => e.b === n.id).length) +
      ' connected input routes.',
    compressor: values.comp
      ? 'Threshold ' + values.threshold + ' dBFS · ' + values.ratio + ':1 ratio'
      : 'Compressor bypassed',
    source:
      'At ' +
      ctx.p.rate +
      ' Hz sample rate, the ' +
      values.frequency +
      ' Hz oscillator advances ' +
      fmt((2 * Math.PI * values.frequency) / ctx.p.rate) +
      ' radians per sample.',
    current:
      electrical?.current != null ? 'Branch current · ' + fmt(electrical.current) + ' A' : null,
    power:
      electrical?.power != null
        ? fmt(electrical.voltage) +
          ' V × ' +
          fmt(electrical.current) +
          ' A = ' +
          fmt(electrical.power) +
          ' W'
        : null,
    turns:
      electrical?.secondary != null
        ? fmt(electrical.voltage) +
          ' V × ' +
          values.turns +
          ' = ' +
          fmt(electrical.secondary) +
          ' V'
        : null,
    amplify: loads ? 'Voltage ceiling on A · ' + fmt(loads.out?.voltage) + ' V RMS' : null,
    parallel: loads?.out?.z ? 'Equivalent A load · ' + fmt(loads.out.z) + ' Ω' : null,
    distributed:
      loads?.out?.taps != null
        ? 'Assigned taps · ' + loads.out.taps + ' W of ' + values.watts + ' W'
        : null,
  }
  return (
    <>
      <h3>
        {n.name} · {title === 'Property' ? def?.title || k : title === 'Operation' ? n.op : k}
      </h3>
      {title === 'Property' && (
        <>
          <Control {...{ ctx, n, k }} info={false} edit={(key, v) => param(n.id, key, v)} />
          <p>
            {n.provenance?.[k] || 'Generic model input'} · {String(val)} {def?.unit}{' '}
            {def?.min != null ? ' · range ' + def.min + ' to ' + def.max : ''}
          </p>
          {field('Source note', n.references?.[k] || '', (ref) =>
            ctx.editNode(
              n.id,
              (d) => {
                ;(d.references ??= {})[k] = ref
              },
              n.id + k + 'ref',
            ),
          )}
          <p>Source notes are user supplied and have not been independently verified.</p>
          {typeof val === 'number' && def?.unit === 'dB' && (
            <p>Linear amplitude ratio for this dB value · {fmt(10 ** (val / 20))}</p>
          )}
        </>
      )}
      {title === 'Equation' && (
        <div className="formula">
          {reg.equations[k]}
          <p>
            {calc[activeEquation] ||
              'This relationship depends on the active signal path and operating point.'}
          </p>
        </div>
      )}
      {title === 'Operation' &&
        n.steps?.map((s, i) => (
          <p key={i}>
            {i + 1}. {s.op} · {s.value}
          </p>
        ))}
      <p>
        {n.type} · Generic assumptions and user edits. Signal propagation follows compatible
        connections.
      </p>
      {meter && (
        <p>
          Calculated first output peak · {fmt(meter[0])} ·{' '}
          {['amplifier', 'sink'].includes(n.op) ? 'signal units' : fmt(db(meter[0])) + ' dBFS'}
        </p>
      )}
      {title !== 'Operation' && (
        <Row
          Icon={GitBranch}
          label={n.op}
          sub="Behavioral operation"
          onClick={() => show('Operation', n.id)}
        />
      )}
      <h4>Device equations</h4>
      {eq.map((x) => (
        <Row
          key={x}
          label={x}
          sub={reg.equations[x]}
          onClick={() => show('Equation', { id: n.id, k: x })}
        />
      ))}
      <h4>Calculation path</h4>
      <div className="causal">
        <span>{title === 'Property' ? def?.title || k : 'Model inputs'}</span>
        <ChevronRight />
        <span>{n.op}</span>
        <ChevronRight />
        <span>{n.op === 'network' ? 'Circuit result' : 'Output signal'}</span>
      </div>
      <h4>Inputs to this model</h4>
      <div className="chips">
        {props.map((x) => (
          <button key={x} onClick={() => show('Property', { id: n.id, k: x })}>
            {reg.properties[x]?.title || x} · {String(n.params[x])}
          </button>
        ))}
      </div>
      <h4>Potentially affected downstream</h4>
      {affected.map((key) => (
        <Row
          key={key}
          label={find(g, key).name}
          Icon={Waypoints}
          onClick={() => {
            ctx.dismiss()
            ctx.select(key)
          }}
        />
      ))}
      {!affected.length && <p>End of path at this level.</p>}
      <Related ctx={ctx} n={n} />
      <Issues ctx={ctx} />
    </>
  )
}
function Content({ ctx, title, data }) {
  const { show, g, p, reg, n: sel, issues, dismiss, full, live, notice } = ctx
  const n = find(g, data?.id || data) || sel
  switch (title) {
    case 'Projects':
      return <Projects ctx={ctx} />
    case 'Builder':
      return <Builder ctx={ctx} />
    case 'Device':
      return <Device ctx={ctx} n={n} />
    case 'Panel':
      return <Panel ctx={ctx} n={n} />
    case 'Mixer':
      return <Mixer ctx={ctx} n={n} />
    case 'Cable':
      return <EdgeCard ctx={ctx} id={data} />
    case 'Port':
    case 'New port':
      return <PortCard ctx={ctx} n={n} keyId={data.port} />
    case 'Ports':
      return <PortList ctx={ctx} n={n} />
    case 'Connector':
      return (
        <>
          <h3>{data}</h3>
          <p>
            Geometry · {reg.connectors[data]?.geometry} · {reg.connectors[data]?.pins} contacts
          </p>
          {reg.pinouts[data] ? (
            reg.pinouts[data].map((label, i) => (
              <div key={i} className="formula">
                {i + 1} · {label}
              </div>
            ))
          ) : (
            <p>Pinout unknown. Check the intended equipment documentation.</p>
          )}
          <p>
            Assignments are editable design conventions. Verify wiring before physical installation.
          </p>
          {g.nodes.flatMap((n) =>
            n.ports
              .filter((s) => s.connector === data)
              .map((s) => (
                <Row
                  key={n.id + s.id}
                  Icon={Plug}
                  label={n.name + ' · ' + s.name}
                  onClick={() => show('Port', { id: n.id, port: s.id })}
                />
              )),
          )}
        </>
      )
    case 'Chain':
      return (
        <>
          <h3>{n.name}</h3>
          <p>Processing order before the fader</p>
          <Order c={n} reorder={(order) => ctx.editNode(n.id, (d) => (d.order = order))} />
        </>
      )
    case 'Operation':
    case 'Property':
    case 'Equation':
      return <Explanation ctx={ctx} n={n} title={title} k={data.k} />
    case 'Analyzer':
      return (
        <>
          <h3>{n.name}</h3>
          <Results ctx={ctx} n={n} />
          <Response ctx={ctx} n={n} />
          <p>
            Normalized waveform. The filter curve uses the selected stage’s biquad coefficients. It
            excludes dynamics, physical acoustics and upstream devices.
          </p>
          <Issues ctx={ctx} />
        </>
      )
    case 'Audio file':
      return (
        <>
          <p>
            Load a local audio clip up to 20 MB. Playback loops its first channel at this source’s
            level. Clips are not embedded in JSON.
          </p>
          <input
            type="file"
            accept="audio/*"
            onChange={async (e) => {
              const file = e.target.files[0]
              if (!file) return
              if (file.size > 2e7) return notice('Choose a smaller clip')
              try {
                const audio = new OfflineAudioContext(1, 1, p.rate),
                  buf = await audio.decodeAudioData(await file.arrayBuffer())
                ctx.setFiles({ ...ctx.files, [full(n.id)]: buf.getChannelData(0) })
                notice('Loaded ' + file.name)
                dismiss()
              } catch {
                notice('Unable to decode audio file')
              }
            }}
          />
          {ctx.files[full(n.id)] && (
            <Btn
              className="wide"
              onClick={() => {
                const files = { ...ctx.files }
                delete files[full(n.id)]
                ctx.setFiles(files)
                dismiss()
              }}
            >
              Use generator
            </Btn>
          )}
        </>
      )
    case 'Events':
      return <Events ctx={ctx} />
    case 'Flows':
      return <Flows ctx={ctx} />
    case 'Diagnostics':
      return (
        <>
          <h3>
            {issues.length} issues · {ctx.playing ? 'Live' : 'Preview'}
          </h3>
          <Issues ctx={ctx} all />
          <h4>Model constraints</h4>
          {Object.values(reg.rules).map((s, i) => (
            <p key={i}>{s}</p>
          ))}
          <p>
            Checks are scoped to the implemented rules. No physical safety certification is implied.
          </p>
        </>
      )
    case 'Help':
      return (
        <>
          <h3>Working in SignalMind</h3>
          <p>
            Drag a device from the library. Drag between sockets or click two sockets. Select a port
            label to edit its interface, or a cable to inspect and disconnect it. A mismatched link
            appears red and carries no signal.
          </p>
          <p>
            Use the wheel to zoom and drag the background to pan. Shift-select devices to group
            them. Double-click a group to enter. Double-click a mixer for channel controls. Other
            devices open their panels.
          </p>
          <p>
            Space toggles simulation. Use / for search, Delete to remove a selection and Ctrl or Cmd
            + Z to undo. Use the project menu for examples and JSON files.
          </p>
          <h4>Simulation scope</h4>
          <p>
            Idle meters use a calculated 4096-sample preview. Simulate runs the graph through Web
            Audio with attenuated output. Microphones use synthetic signals or imported files.
            Digital links represent logical audio only.
          </p>
          <p>
            Models use generic assumptions, with no manufacturer data. DC analysis covers linear
            steady state. Capacitors are open, inductors use winding resistance and relays use a
            manual contact. Diodes use a piecewise linear model. NPN transistors approximate a
            threshold switch. AC uses ideal transformer ratios and in-phase resistive RMS loads.
            Line loading uses nominal resistive taps. Sine estimates exclude thermal and acoustic
            effects.
          </p>
          <Row Icon={Timer} label="Schedule events" onClick={() => show('Events')} />
          <Row Icon={Activity} label="Diagnostics" onClick={() => show('Diagnostics')} />
        </>
      )
    default:
      return null
  }
}
export function Dialogs({ ctx }) {
  const { dialogs, close, dismiss } = ctx,
    { title, data } = dialogs.at(-1)
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) dismiss()
      }}
    >
      <div
        className={'modal ' + title.split(' ')[0]}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <h2>
          {dialogs.length > 1 && <Btn Icon={ChevronLeft} title="Back" onClick={close} />}
          {title}
          <span className="grow" />
          <Btn Icon={X} title="Close" onClick={dismiss} />
        </h2>
        <div className="dialogBody scroll">
          <Content {...{ ctx, title, data }} />
        </div>
      </div>
    </div>
  )
}

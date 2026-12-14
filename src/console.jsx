import React, { useState } from 'react'
import { Plus, Trash2, Workflow, ArrowUp, ArrowDown } from 'lucide-react'
import { Btn, Control, Section } from './ui.jsx'
import { StageMeters } from './dependency-ui.jsx'
import { find, addBus, addRoute, blocks, stageFields, channel, socket } from './model.js'
import { taps } from './routing.js'
export function SendRow({ ctx, mix, route, owner, edit, sourceView = false }) {
  const a = find(mix.inside, route.a),
    b = find(mix.inside, route.b),
    send = route.send || { tap: 'Post', gain: 0, enabled: true }
  const choices = a.op === 'channel' ? ['Linked', ...taps] : ['Pre', 'Post']
  function set(k, value) {
    edit((d) => {
      const e = d.inside.edges.find((e) => e.id === route.id)
      e.send = { ...send, [k]: value }
    })
  }
  const gate = send.when || send.whenMixer || send.unlessMixer
  const level = send.level,
    opts = level ? ctx.reg.properties[level] : null
  const prefix = owner + ':route:' + route.id
  return (
    <div className="sendRow">
      <button
        className={'routeSwitch ' + (send.enabled ? 'engaged' : '')}
        aria-label={'Enable ' + a.name + ' to ' + b.name}
        role="switch"
        aria-checked={send.enabled}
        onClick={() => set('enabled', !send.enabled)}
      >
        <span />
      </button>
      <div className="routeLabel">
        <b>{sourceView ? b.name : a.name}</b>
        <small>
          {gate
            ? (send.unlessMixer ? 'Unless ' : 'If ') + (ctx.reg.properties[gate]?.title || gate)
            : level
              ? opts?.title
              : 'Direct'}
        </small>
      </div>
      <select
        aria-label={'Tap for ' + a.name + ' to ' + b.name}
        value={send.tap}
        onChange={(e) => set('tap', e.target.value)}
      >
        {choices.map((k) => (
          <option key={k} value={k}>
            {k === 'Linked'
              ? 'Follow strip'
              : k === 'Pre'
                ? 'Pre-fader'
                : k === 'Post'
                  ? 'Post-fader'
                  : k}
          </option>
        ))}
      </select>
      <label className="number">
        <input
          type="number"
          min="-90"
          max="24"
          step=".5"
          aria-label={'Trim ' + a.name + ' to ' + b.name}
          value={send.gain}
          onChange={(e) => set('gain', Math.max(-90, Math.min(24, +e.target.value)))}
        />
        dB
      </label>
      <Btn
        Icon={Workflow}
        title="Inspect send"
        onClick={() => ctx.show('Dependency', prefix + ':signal:0')}
      />
      <Btn
        Icon={Trash2}
        title="Disconnect send"
        onClick={() =>
          edit((d) => (d.inside.edges = d.inside.edges.filter((e) => e.id !== route.id)))
        }
      />
    </div>
  )
}
export function ChannelRoutes({ ctx, n, c }) {
  const edit = (fn) => ctx.editNode(n.id, fn)
  return (
    <>
      <h4>Send paths</h4>
      <p>
        Each trim is added to its send level. Follow strip uses the channel’s pre-fader switch. Taps
        before the fader still follow mute and solo.
      </p>
      {n.inside.edges
        .filter((e) => e.a === c.id)
        .map((e) => (
          <SendRow
            key={e.id}
            ctx={ctx}
            mix={n}
            owner={ctx.full(n.id)}
            route={e}
            sourceView
            edit={edit}
          />
        ))}
    </>
  )
}
export function BusEditor({ ctx, n }) {
  const buses = n.inside.nodes.filter((x) => x.op === 'junction')
  const [selected, S] = useState(buses[0]?.id),
    [from, F] = useState(''),
    [name, N] = useState(''),
    [width, W] = useState(1)
  const bus = find(n.inside, selected) || buses[0],
    id = ctx.full(n.id)
  const edit = (fn) => ctx.editNode(n.id, fn)
  const change = (fn) => edit((m) => fn(find(m.inside, bus.id)))
  function insert(stage) {
    change((b) => {
      const adding = !b.inserts.includes(stage)
      b.inserts = adding ? [...b.inserts, stage] : b.inserts.filter((x) => x !== stage)
      if (adding) for (const k of stageFields[stage]) b.params[k] ??= channel(1).params[k]
      b.panel = Object.keys(b.params)
    })
  }
  return (
    <>
      <div className="busTools">
        <select
          aria-label="Select bus"
          value={bus?.id}
          onChange={(e) => {
            S(e.target.value)
            F('')
          }}
        >
          {buses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <input
          placeholder="New bus name"
          aria-label="New bus name"
          value={name}
          onChange={(e) => N(e.target.value)}
        />
        <select aria-label="Bus format" value={width} onChange={(e) => W(+e.target.value)}>
          <option value={1}>Mono</option>
          <option value={2}>Stereo</option>
        </select>
        <Btn
          className="primary"
          Icon={Plus}
          disabled={!name.trim()}
          onClick={() => {
            let b
            edit((d) => {
              b = addBus(d, name.trim(), { width })
            })
            S(b.id)
            N('')
            F('')
          }}
        >
          Add bus
        </Btn>
      </div>
      {bus && (
        <>
          <div className="split busLabels">
            <h3>{bus.name}</h3>
            {bus.outputs.map((s) => (
              <Btn key={s} onClick={() => ctx.show('Port', { id: n.id, port: s })}>
                {socket(n, s)?.name || s}
              </Btn>
            ))}
          </div>
          <div className="controlGrid">
            {['gain', 'mute'].map((k) => (
              <Control
                key={k}
                n={bus}
                owner={id + '/' + bus.id}
                k={k}
                ctx={ctx}
                edit={(k, v) => ctx.updateProperty(id + '/' + bus.id, k, v)}
              />
            ))}
            {[bus.level, bus.delayKey].filter(Boolean).map((k) => (
              <Control key={k} n={n} k={k} ctx={ctx} edit={(k, v) => ctx.param(n.id, k, v)} />
            ))}
          </div>
          <StageMeters ctx={ctx} owner={id + '/' + bus.id} />
          <Section title="Bus processing">
            <div className="chips">
              {blocks.map((s) => (
                <button
                  className={bus.inserts.includes(s) ? 'engaged' : ''}
                  onClick={() => insert(s)}
                  key={s}
                >
                  {bus.inserts.includes(s) ? '✓ ' : '+ '}
                  {s}
                </button>
              ))}
            </div>
            {bus.inserts.map((s, i) => (
              <div className="insert" key={s}>
                <div className="line">
                  <h4>{s}</h4>
                  <div className="split">
                    {[-1, 1].map((j) => (
                      <Btn
                        key={j}
                        Icon={j < 0 ? ArrowUp : ArrowDown}
                        title={(j < 0 ? 'Move up ' : 'Move down ') + s}
                        disabled={!bus.inserts[i + j]}
                        onClick={() =>
                          change(
                            (d) =>
                              ([d.inserts[i], d.inserts[i + j]] = [d.inserts[i + j], d.inserts[i]]),
                          )
                        }
                      />
                    ))}
                  </div>
                </div>
                <div className="controlGrid">
                  {stageFields[s]
                    .filter((k) => k !== 'gain')
                    .map((k) => (
                      <Control
                        ctx={ctx}
                        n={bus}
                        k={k}
                        key={k}
                        owner={id + '/' + bus.id}
                        edit={(k, v) => ctx.updateProperty(id + '/' + bus.id, k, v)}
                      />
                    ))}
                </div>
              </div>
            ))}
          </Section>
          <h4>Input paths</h4>
          <div className="split">
            <select value={from} aria-label="Feed source" onChange={(e) => F(e.target.value)}>
              <option value="">Add a channel, return or bus…</option>
              {n.inside.nodes
                .filter((c) => c.id !== bus.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            <Btn
              className="primary"
              disabled={!from}
              Icon={Plus}
              onClick={() => {
                const seen = new Set([bus.id])
                for (const key of seen)
                  for (const e of n.inside.edges) if (e.a === key) seen.add(e.b)
                if (seen.has(from)) return ctx.notice('That route would introduce feedback.')
                edit((d) => addRoute(d, from, bus.id, { pan: bus.outputs.length === 2 }))
                F('')
              }}
            >
              Add path
            </Btn>
          </div>
          <p>
            Each path has an on switch, independent tap and trim. Multiple paths sum. Route
            conditions follow the named channel or master switch.
          </p>
          {n.inside.edges
            .filter((e) => e.b === bus.id)
            .map((e) => (
              <SendRow ctx={ctx} key={e.id} mix={n} owner={id} route={e} edit={edit} />
            ))}
        </>
      )}
    </>
  )
}
export function PortPanel({ ctx, n }) {
  return (
    <div className="portPanel">
      {n.ports.map((p) => {
        const pins = ctx.reg.connectors[p.connector]?.pins || 0
        const hot = ctx.g.edges.some(
          (e) => (e.a === n.id && e.ap === p.id) || (e.b === n.id && e.bp === p.id),
        )
        return (
          <button
            key={p.id}
            style={{ '--signal': ctx.reg.signals[p.signal] }}
            className={hot ? 'patched' : ''}
            onClick={() => ctx.show('Port', { id: n.id, port: p.id })}
          >
            <strong>{p.name}</strong>
            <svg width="52" height="52" viewBox="0 0 60 60">
              <circle cx="30" cy="30" r="27" stroke="#676b71" fill="#16171a" strokeWidth="3" />
              <circle cx="30" cy="30" r="21" fill="#0b0c0e" stroke="#444750" />
              {Array.from({ length: Math.min(12, pins) }, (_, i) => {
                const angle = (2 * Math.PI * i) / Math.min(12, pins) + Math.PI / 2
                return (
                  <circle
                    key={i}
                    cx={30 + Math.cos(angle) * (pins === 1 ? 0 : 12)}
                    cy={30 + Math.sin(angle) * (pins === 1 ? 0 : 12)}
                    r={pins < 6 ? 3.6 : 2}
                    fill={p.gender === 'Male' ? '#c6c1b3' : '#191b20'}
                    stroke="#888"
                  />
                )
              })}
            </svg>
            <small>
              {p.connector} · {p.dir}
            </small>
          </button>
        )
      })}
    </div>
  )
}
export function Symbol({ n }) {
  const paths = {
    resistor: 'M0 20H20L26 8L36 32L46 8L56 32L66 8L76 32L82 20H100',
    capacitor: 'M0 20H43M43 3V37M57 3V37M57 20H100',
    battery: 'M0 20H42M42 2V38M54 11V29M54 20H100',
    inductor: 'M0 20H18Q26 -6 34 20Q42 -6 50 20Q58 -6 66 20Q74 -6 82 20H100',
    diode: 'M0 20H36V4L64 20L36 36V20M64 4V36M64 20H100',
    switch: n.params.closed ? 'M0 20H100' : 'M0 20H30L67 4M70 20H100',
    amplifier: 'M0 20H30V2L72 20L30 38V20M72 20H100',
    mixer: 'M0 8H22L34 20L22 32H0M34 20H66M66 20L78 8H100M66 20L78 32H100M50 9V31',
    sink: 'M0 20H28V12H42L58 2V38L42 28H28V20M66 12Q78 20 66 28M74 5Q95 20 74 35',
    source: 'M2 20H15Q28 -12 43 20T71 20H98',
  }
  const d = paths[n.element] || paths[n.op] || 'M0 20H25V4H75V36H25V20M75 20H100'
  return (
    <svg width="110" height="40" viewBox="0 0 100 40">
      <path stroke="#67ddcc" fill="none" strokeWidth="2" d={d} />
    </svg>
  )
}

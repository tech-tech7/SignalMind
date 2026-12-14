import { Symbol } from './console.jsx'
import React, { useState, useRef, useEffect, useLayoutEffect } from 'react'
import * as I from 'lucide-react'
import { Btn, Picture, DeviceIcon } from './ui.jsx'
import { find, socket, link, trace, layout } from './model.js'
const sizes = (n, view, edges) => {
  const mix = n.op === 'mixer',
    compact = view !== 'Detailed'
  const w = compact ? 166 : mix ? 254 : 201
  const sides = [
    n.ports.filter((s, i) => s.dir === 'in' || (s.dir === 'io' && i % 2 === 0)),
    n.ports.filter((s, i) => s.dir === 'out' || (s.dir === 'io' && i % 2)),
  ]
  const cut = mix ? 3 : 6
  const rows = sides.map((ports) =>
    ports.length <= cut
      ? ports
      : [
          ...new Set([
            ...ports.slice(0, cut),
            ...ports.filter((s) =>
              edges.some((e) => (e.a === n.id && e.ap === s.id) || (e.b === n.id && e.bp === s.id)),
            ),
          ]),
        ],
  )
  const bar = compact ? (view === 'Schematic' ? 89 : 42) : mix ? 204 : 157
  return { w, h: bar + Math.max(...rows.map((a) => a.length)) * 26 + 14, bar, rows, sides }
}
export function Canvas({ ctx }) {
  const {
    g,
    graph,
    reg,
    n,
    selected,
    select,
    p,
    path,
    navigate,
    add,
    enter,
    show,
    traceMode,
    lib,
    inspector,
    toggleLib,
    openInspector,
    full,
    issues,
    playing,
    notice,
    cable,
    group,
    hot,
  } = ctx
  const [view, setView] = useState('Detailed'),
    [tool, setTool] = useState('Select'),
    [wire, setWire] = useState(null),
    [viewport, setViewPort] = useState({ x: 0, y: 0, z: 1 }),
    [size, setSize] = useState([0, 0]),
    [drag, setDrag] = useState(null)
  const contacts = useRef(new Map()),
    pinch = useRef(null)
  const area = useRef(),
    gesture = useRef(),
    didMove = useRef(false)
  const { x, y, z } = viewport
  const data = Object.fromEntries(
    g.nodes.map((a) => [a.id, { ...a, ...drag?.[a.id], ...sizes(a, view, g.edges) }]),
  )
  const list = Object.values(data)
  const minX = list.length ? Math.min(...list.map((a) => a.x)) : 0,
    minY = list.length ? Math.min(...list.map((a) => a.y)) : 0
  const width = Math.max(1, ...list.map((a) => a.x + a.w - minX)),
    height = Math.max(1, ...list.map((a) => a.y + a.h - minY))
  function fit() {
    const [w, h] = size
    const scale = Math.max(
      0.1,
      Math.min(1.12, (w - (w > 600 ? 52 : 60)) / width, (h - 160) / height),
    )
    if (w && h)
      setViewPort({
        x: (w - width * scale) / 2 - minX * scale,
        y: (h - height * scale) / 2 - minY * scale - 3,
        z: Math.max(0.1, scale),
      })
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() =>
      setSize([area.current.clientWidth, area.current.clientHeight]),
    )
    observer.observe(area.current)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(fit, [...size, p.id, path.join('/'), view, ctx.fitKey])
  useEffect(() => {
    setWire(null)
  }, [path.join('/'), p.id])
  function zoom(f, px = size[0] / 2, py = size[1] / 2) {
    const nz = Math.min(3, Math.max(0.1, z * f))
    setViewPort({ z: nz, x: px - ((px - x) * nz) / z, y: py - ((py - y) * nz) / z })
  }
  const local = (e) => {
    const r = area.current.getBoundingClientRect()
    return [(e.clientX - r.left - x) / z, (e.clientY - r.top - y) / z]
  }
  const pos = (id, key) => {
    const a = data[id],
      side = a.rows[1].some((s) => s.id === key) ? 1 : 0,
      index = a.rows[side].findIndex((s) => s.id === key)
    return [a.x + side * a.w, a.y + a.bar + 20 + Math.max(index, 0) * 26]
  }
  function start(e, id) {
    if (e.button === 2 || e.target.closest('button,input,select,.tools,.ui')) return
    const pointers = contacts.current
    pointers.set(e.pointerId, [e.clientX, e.clientY])
    const target = e.target.closest('[data-id]') || area.current
    target.setPointerCapture(e.pointerId)
    if (pointers.size === 2) {
      const [[a, b], [c, d]] = [...pointers.values()]
      const r = area.current.getBoundingClientRect()
      pinch.current = {
        dist: Math.max(1, Math.hypot(a - c, b - d)),
        cx: ((a + c) / 2 - r.left - x) / z,
        cy: ((b + d) / 2 - r.top - y) / z,
        z,
      }
      gesture.current = null
      setDrag(null)
      setWire(null)
      return
    }
    const pan = tool === 'Pan' || e.button === 1 || !id
    didMove.current = false
    if (id && !pan && (!selected.includes(id) || e.shiftKey || tool === 'Group'))
      select(id, e.shiftKey || tool === 'Group')
    gesture.current = { pan, from: [e.clientX, e.clientY], id, view: viewport }
  }
  function move(e) {
    if (contacts.current.has(e.pointerId)) contacts.current.set(e.pointerId, [e.clientX, e.clientY])
    if (pinch.current && contacts.current.size === 2) {
      const [[a, b], [c, d]] = [...contacts.current.values()]
      const { z: before, cx, cy, dist } = pinch.current
      const zoom = Math.min(3, Math.max(0.1, (before * Math.hypot(a - c, b - d)) / dist))
      const r = area.current.getBoundingClientRect()
      setViewPort({
        z: zoom,
        x: (a + c) / 2 - r.left - cx * zoom,
        y: (b + d) / 2 - r.top - cy * zoom,
      })
      return
    }
    if (wire) setWire({ ...wire, point: local(e) })
    const t = gesture.current
    if (!t) return
    const dx = e.clientX - t.from[0],
      dy = e.clientY - t.from[1]
    if (Math.abs(dx) + Math.abs(dy) > 3) didMove.current = true
    if (t.pan) setViewPort({ ...t.view, x: t.view.x + dx, y: t.view.y + dy })
    else if (didMove.current)
      setDrag(
        Object.fromEntries(
          selected
            .filter((id) => find(g, id))
            .map((id) => {
              let a = find(g, id)
              return [id, { x: a.x + dx / z, y: a.y + dy / z }]
            }),
        ),
      )
  }
  function end(e) {
    contacts.current.delete(e.pointerId)
    if (contacts.current.size < 2) pinch.current = null
    if (gesture.current?.id && !didMove.current && !inspector && tool === 'Select') openInspector()
    if (drag) graph((d) => d.nodes.forEach((a) => Object.assign(a, drag[a.id])))
    if (gesture.current && !didMove.current && !gesture.current.id) {
      setWire(null)
      select(null)
    }
    gesture.current = null
    setDrag(null)
    if (wire) {
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-socket]')
      if (target && target.dataset.socket !== wire.id + ':' + wire.key) {
        let [id, key] = target.dataset.socket.split(':')
        let first = socket(data[wire.id], wire.key)
        const s = socket(data[id], key)
        if (first && s) {
          const edge =
            first.dir === 'in' || s.dir === 'out'
              ? link(id, key, wire.id, wire.key, cable)
              : link(wire.id, wire.key, id, key, cable)
          if (
            g.edges.some(
              (t) => t.a === edge.a && t.ap === edge.ap && t.b === edge.b && t.bp === edge.bp,
            )
          )
            notice('Already connected')
          else graph((d) => d.edges.push(edge))
        }
        setWire(null)
      }
    }
  }
  const dep = ctx.analysis.graph
  const internal = path.length && ctx.pathNames.length && g.nodes.some((x) => x.op === 'junction')
  const [showPaths, setPaths] = useState(false)
  const focus = ctx.rootProperty && dep.nodes.get(ctx.rootProperty)
  const traced = focus && (traceMode || hot) ? dep.trace(focus.id, traceMode === 'Upstream') : null
  const owners = traced ? [...traced].map((k) => dep.get(k).owner) : []
  const affected = traced
    ? new Set(
        list
          .filter((a) => owners.some((id) => id === full(a.id) || id.startsWith(full(a.id) + '/')))
          .map((a) => a.id),
      )
    : n && (traceMode || hot)
      ? trace(g, n.id, traceMode === 'Upstream')
      : null
  const activeEdges = new Set(
    traced ? [...traced].flatMap((k) => dep.get(k).edges || [dep.get(k).edge]) : [],
  )
  const signalOf = (e) =>
    internal
      ? path.join('/') + ':route:' + e.id + ':signal:0'
      : full(e.b) + ':wire:' + e.id + ':signal'
  const signalPeak = (e) => ctx.live.peaks?.[signalOf(e)] ?? dep.nodes.get(signalOf(e))?.peak
  const activeWire = (e) =>
    traced ? activeEdges.has(e.id) : !affected || (affected.has(e.a) && affected.has(e.b))

  const color = (id, key) => reg.signals[socket(data[id], key)?.signal] || '#aaa'
  const cablePath = ([ax, ay], [bx, by], edge) => {
    if (edge && bx <= ax && data[edge.a].y + data[edge.a].h + 42 < data[edge.b].y) {
      const source = data[edge.a],
        target = data[edge.b]
      const bend = (source.y + source.h + target.y) / 2 + (by - target.y - target.bar - 28) * 0.55
      const left = bx - 26 - (by - target.y - target.bar - 20) * 0.36
      const right = ax + 24 + (ay - source.y - source.bar - 20) * 0.36
      return (
        'M' +
        ax +
        ' ' +
        ay +
        ' Q' +
        right +
        ' ' +
        ay +
        ' ' +
        right +
        ' ' +
        (ay + 16) +
        ' V' +
        (bend - 14) +
        ' q0 14 -14 14 H' +
        (left + 14) +
        ' q-14 0 -14 14 V' +
        (by - 14) +
        ' Q' +
        left +
        ' ' +
        by +
        ' ' +
        bx +
        ' ' +
        by
      )
    }
    const cp = Math.max(45, Math.abs(bx - ax) * 0.52)
    return (
      'M' +
      ax +
      ' ' +
      ay +
      ' C' +
      (ax + cp) +
      ' ' +
      ay +
      ' ' +
      (bx - cp) +
      ' ' +
      by +
      ' ' +
      bx +
      ' ' +
      by
    )
  }
  const mapScale = Math.min(108 / width, 56 / height)
  const renderPort = (a, s, i, side) => {
    const isWired = g.edges.some(
      (e) => (e.a === a.id && e.ap === s.id) || (e.b === a.id && e.bp === s.id),
    )
    return (
      <button
        className={
          'socket ' +
          (side ? 'right ' : '') +
          (isWired ? 'connected ' : '') +
          (wire?.id === a.id && wire?.key === s.id ? 'armed' : '')
        }
        key={s.id}
        data-socket={a.id + ':' + s.id}
        style={{ top: a.bar + 7 + i * 26, '--c': color(a.id, s.id) }}
        title={
          s.name +
          ' · ' +
          s.connector +
          ' · ' +
          s.signal +
          ' · Drag to connect or click label to inspect'
        }
        onPointerDown={(e) => {
          if (wire) return
          setWire({ id: a.id, key: s.id, point: pos(a.id, s.id) })
        }}
      >
        <i />
        <span
          data-portlabel=""
          onPointerDown={(e) => {
            if (!wire) {
              e.stopPropagation()
              show('Port', { id: a.id, port: s.id })
            }
          }}
        >
          {s.name}
        </span>
      </button>
    )
  }
  return (
    <main
      ref={area}
      className={'canvas ' + (tool === 'Pan' ? 'panmode' : '')}
      style={{
        backgroundPosition: x + 'px ' + y + 'px',
        backgroundSize: Math.max(10, z * 21) + 'px ' + Math.max(10, z * 21) + 'px',
      }}
      onWheel={(e) => {
        let r = area.current.getBoundingClientRect()
        zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top)
      }}
      onPointerDown={(e) => start(e, e.target.closest('[data-id]')?.dataset.id)}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={() => {
        contacts.current.clear()
        pinch.current = null
        gesture.current = null
        setDrag(null)
        setWire(null)
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const key = e.dataTransfer.getData('application/signal')
        if (key) {
          const [a, b] = local(e)
          add(key, a - 100, b - 80)
        }
      }}
    >
      <div
        className="plane"
        style={{ transform: 'translate(' + x + 'px,' + y + 'px) scale(' + z + ')' }}
      >
        <svg className="wires">
          {g.edges.map((e) => {
            const d = cablePath(pos(e.a, e.ap), pos(e.b, e.bp), e),
              bad = issues.some((w) => w.edge === e.id)
            const c = bad ? '#ff6262' : color(e.a, e.ap)
            const peak = signalPeak(e),
              flowing = peak > 0
            const dim =
              !activeWire(e) ||
              (internal &&
                !showPaths &&
                !bad &&
                !flowing &&
                !traced &&
                n?.id !== e.a &&
                n?.id !== e.b)
            const exact = traced && activeEdges.has(e.id)
            return (
              <g
                key={e.id}
                opacity={dim ? (internal ? 0.07 : 0.14) : 1}
                className="hit"
                onPointerDown={(evt) => evt.stopPropagation()}
                onClick={() => show('Cable', e.id)}
              >
                <title>
                  {data[e.a].name} · {socket(data[e.a], e.ap)?.name} to {data[e.b].name} ·{' '}
                  {socket(data[e.b], e.bp)?.name}
                  {peak !== undefined ? ' · peak ' + peak.toPrecision(3) : ''}
                </title>
                <path d={d} stroke="#0e1012" strokeWidth={dim ? 0 : 7} />
                <path
                  d={d}
                  stroke={c}
                  strokeWidth={exact ? 4 : dim ? 1 : 2.6}
                  strokeDasharray={bad ? '6 4' : undefined}
                />
                {playing && flowing && !bad && (
                  <path
                    className="flow"
                    stroke="white"
                    d={d}
                    strokeDasharray="5 35"
                    strokeWidth="2"
                  />
                )}
                <path d={d} stroke="transparent" strokeWidth={dim ? 3 : 17} />
              </g>
            )
          })}
          {wire && data[wire.id] && (
            <path
              pointerEvents="none"
              stroke={color(wire.id, wire.key)}
              strokeWidth="2.5"
              strokeDasharray="6 4"
              d={cablePath(pos(wire.id, wire.key), wire.point)}
            />
          )}
        </svg>
        {list.map((a) => (
          <div
            data-id={a.id}
            key={a.id}
            style={{ width: a.w, height: a.h, left: a.x, top: a.y }}
            className={
              'node ' +
              view +
              ' ' +
              (selected.includes(a.id) ? 'selected ' : '') +
              (affected ? (affected.has(a.id) ? 'lit' : 'dim') : '')
            }
            onDoubleClick={(e) => {
              if (!e.target.closest('button'))
                a.op === 'group' ? enter(a.id) : show(a.op === 'mixer' ? 'Mixer' : 'Panel', a.id)
            }}
          >
            <div className="nodeHead">
              <DeviceIcon n={a} size={18} />
              <strong>{a.name}</strong>
              {ctx.analysis.states[full(a.id)] === false && <I.PowerOff color="#f99871" />}
              {issues.some((w) => w.id === full(a.id)) && <I.TriangleAlert color="#ffbb5e" />}
              <Btn
                title={'Actions for ' + a.name}
                Icon={I.Ellipsis}
                onClick={() => {
                  select(a.id)
                  show('Device', a.id)
                }}
              />
            </div>
            {view === 'Detailed' ? (
              <div className="art" style={{ height: a.bar - 42 }}>
                <Picture n={a} />
              </div>
            ) : view === 'Schematic' ? (
              <div className="schematic">
                <Symbol n={a} />
              </div>
            ) : null}
            <div className="pins" style={{ top: a.bar }} />
            {a.rows.map((ports, side) => ports.map((s, i) => renderPort(a, s, i, side)))}
            {a.sides.some((v, i) => v.length > a.rows[i].length) && (
              <button
                className="moreports"
                onClick={() => show('Ports', a.id)}
                title="Show all ports"
              >
                +{a.sides.flat().length - a.rows.flat().length}
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="topTools ui">
        {!lib && <Btn title="Show library" Icon={I.PanelLeftOpen} onClick={toggleLib} />}
        <div className="tools">
          {[
            ['Select', I.MousePointer2],
            ['Pan', I.Hand],
            ['Group', I.Group],
          ].map(([k, Icon]) => (
            <Btn
              key={k}
              title={k === 'Group' ? 'Multi-select for grouping' : k}
              Icon={Icon}
              active={tool === k}
              onClick={() => setTool(k)}
            />
          ))}
          <em />
          <Btn
            title="Auto layout"
            Icon={I.Network}
            onClick={() => {
              graph(layout)
              ctx.refit()
            }}
          />
          <Btn
            title="Property dependencies"
            Icon={I.GitBranch}
            onClick={() => show('Dependencies', n ? full(n.id) : undefined)}
          />
          <Btn title="Flow and dependencies" Icon={I.Waypoints} onClick={() => show('Flows')} />
        </div>
        {internal && (
          <Btn
            title="All routes"
            Icon={I.Cable}
            active={showPaths}
            onClick={() => setPaths(!showPaths)}
          />
        )}
        <span className="grow" />
        <div className="tools">
          <I.Layers size={16} />
          <select
            aria-label="Representation"
            value={view}
            onChange={(e) => setView(e.target.value)}
          >
            {['Detailed', 'Compact', 'Schematic'].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
        {!inspector && (
          <Btn title="Show inspector" Icon={I.PanelRightOpen} onClick={openInspector} />
        )}
      </div>
      {path.length > 0 && (
        <div className="crumb ui">
          <button onClick={() => navigate([])}>System</button>
          {path.map((k, i) => (
            <React.Fragment key={k}>
              <I.ChevronRight />
              <button onClick={() => navigate(path.slice(0, i + 1))}>{ctx.pathNames[i]}</button>
            </React.Fragment>
          ))}
        </div>
      )}
      {!list.length && (
        <div className="blank ui">
          <I.Boxes size={38} />
          <h3>Start a signal path</h3>
          <p>Add a device from the library.</p>
          <Btn className="primary" onClick={toggleLib}>
            Toggle library
          </Btn>
        </div>
      )}
      {wire ? (
        <button className="floating" onClick={() => setWire(null)}>
          Choose another port · Cancel
        </button>
      ) : selected.length > 1 ? (
        <button
          className="floating"
          onClick={() => {
            group()
            setTool('Select')
          }}
        >
          Group {selected.length} devices
        </button>
      ) : tool === 'Group' ? (
        <button className="floating" onClick={() => setTool('Select')}>
          Select devices to group · Cancel
        </button>
      ) : traceMode ? (
        <button className="floating" onClick={() => ctx.setTrace('')}>
          {focus?.label} {traceMode} trace · Clear
        </button>
      ) : null}
      <div className="tools bottomTools">
        <Btn title="Zoom out" Icon={I.Minus} onClick={() => zoom(0.83)} />
        <button className="zoom" onClick={() => zoom(1 / z)}>
          {Math.round(z * 100)}%
        </button>
        <Btn title="Zoom in" Icon={I.Plus} onClick={() => zoom(1.2)} />
        <em />
        <Btn title="Fit view" Icon={I.Scan} onClick={fit} />
      </div>
      <button title="Recenter system" className="map ui" onClick={fit}>
        <svg width="124" height="73" viewBox="0 0 124 73">
          <g
            transform={
              'translate(' +
              (62 - (width * mapScale) / 2) +
              ' ' +
              (36 - (height * mapScale) / 2) +
              ') scale(' +
              mapScale +
              ') translate(' +
              -minX +
              ' ' +
              -minY +
              ')'
            }
          >
            {g.edges.map((e) => (
              <path
                key={e.id}
                fill="none"
                stroke={color(e.a, e.ap)}
                strokeWidth="7"
                d={cablePath(pos(e.a, e.ap), pos(e.b, e.bp), e)}
              />
            ))}
            {list.map((a) => (
              <rect
                key={a.id}
                x={a.x}
                y={a.y}
                width={a.w}
                height={a.h}
                fill={a.id === n?.id ? '#ba6036' : '#464950'}
                rx="18"
              />
            ))}
            <rect
              x={-x / z}
              y={-y / z}
              width={size[0] / z}
              height={size[1] / z}
              stroke="#80848c"
              strokeWidth="5"
              fill="#ffffff05"
            />
          </g>
        </svg>
      </button>
    </main>
  )
}

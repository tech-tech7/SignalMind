import React, { useState } from 'react'
import { MoveRight, Workflow, Link2, Cable, Plug, Search, AudioLines } from 'lucide-react'
import { PropertyGraph, resolveProperties, indexDevices } from './dependencies.js'
import { Btn, Control, fmt } from './ui.jsx'
import { at, find } from './model.js'
import { db } from './engine.js'
function reading(ctx, n) {
  if (!n) return 'Unavailable'
  if (n.kind === 'signal') {
    const value = ctx.live.peaks?.[n.id] ?? n.peak
    return n.unit ? fmt(value) + ' ' + n.unit : value ? db(value).toFixed(2) + ' dBFS' : '−∞ dBFS'
  }
  if (n.kind === 'measurement') {
    const v = (ctx.live.measurements || ctx.analysis.measurements)[n.id]
    return v == null ? 'Unknown' : fmt(v) + ' ' + n.unit
  }
  if (n.value == null) return 'Unknown'
  if (typeof n.value === 'object') return Object.keys(n.value).length + ' branches'
  return (typeof n.value === 'number' ? fmt(n.value) : String(n.value)) + ' ' + n.unit
}
const pathLabel = (ctx, owner) =>
  owner
    .split('/')
    .map((id, i, arr) => find(at(ctx.p, arr.slice(0, i)), id)?.name || id)
    .join(' / ')
export function Point({ ctx, id, small = false }) {
  const n = ctx.analysis.graph.nodes.get(id)
  if (!n) return null
  return (
    <button className={'graphPoint ' + n.kind} onClick={() => ctx.show('Dependency', id)}>
      {!small && <small>{pathLabel(ctx, n.owner)}</small>}
      <span>{n.label}</span>
      <b>{reading(ctx, n)}</b>
    </button>
  )
}
export function Picker({ ctx, owner }) {
  const [search, Q] = useState(''),
    [all, A] = useState(!owner)
  const [limit, L] = useState(48)
  const nodes = Array.from(ctx.analysis.graph.nodes.values()).filter(
    (n) =>
      (all || n.owner === owner || n.owner.startsWith(owner + '/')) &&
      (!search ||
        (n.label + ' ' + pathLabel(ctx, n.owner)).toLowerCase().includes(search.toLowerCase())),
  )
  return (
    <>
      <div className="line">
        <h3>{all ? 'Full system' : pathLabel(ctx, owner)}</h3>
        {owner && <Btn onClick={() => A(!all)}>{all ? 'This device' : 'All devices'}</Btn>}
      </div>
      <label className="search graphSearch">
        <Search />
        <input
          aria-label="Find a property"
          placeholder="Find properties, equations and paths"
          value={search}
          onChange={(e) => Q(e.target.value)}
        />
      </label>
      <div className="graphList">
        {nodes.slice(0, limit).map((n) => (
          <Point key={n.id} id={n.id} ctx={ctx} />
        ))}
      </div>
      {nodes.length > limit && (
        <Btn className="wide" onClick={() => L(limit + 48)}>
          Show more · {nodes.length - limit} remaining
        </Btn>
      )}
      {!nodes.length && <p>No matching properties</p>}
    </>
  )
}
function Binding({ ctx, node }) {
  const previous = ctx.p.bindings?.[node.id]
  const [source, S] = useState(previous?.source || ''),
    [factor, F] = useState(previous?.factor ?? 1),
    [offset, O] = useState(previous?.offset ?? 0)
  if (typeof node.value !== 'number' || !node.key) return null
  const available = Array.from(ctx.analysis.graph.nodes.values()).filter(
    (t) => t.key && typeof t.value === 'number' && t.unit === node.unit && t.id !== node.id,
  )
  function apply(remove) {
    const bindings = { ...ctx.p.bindings }
    if (remove) delete bindings[node.id]
    else bindings[node.id] = { source, factor, offset }
    try {
      resolveProperties({ ...ctx.p, bindings }, ctx.reg, new PropertyGraph())
      ctx.setProject((p) => (p.bindings = bindings))
      ctx.notice(remove ? 'Independent value restored' : 'Binding applied')
    } catch (e) {
      ctx.notice(e.message)
    }
  }
  return (
    <details className="binding" open={!!previous}>
      <summary>
        <Link2 /> {previous ? 'Linked property' : 'Link to another property'}
      </summary>
      <p>
        Output follows the source × factor + offset, limited to the target range. Only matching
        units appear.
      </p>
      <select aria-label="Binding source" value={source} onChange={(e) => S(e.target.value)}>
        <option value="">Choose a source</option>
        {available.map((n) => (
          <option key={n.id} value={n.id}>
            {pathLabel(ctx, n.owner)} · {n.label} ({reading(ctx, n)})
          </option>
        ))}
      </select>
      <div className="split">
        <label>
          Factor
          <input type="number" step=".1" value={factor} onChange={(e) => F(+e.target.value)} />
        </label>
        <label>
          Offset
          <input type="number" step=".1" value={offset} onChange={(e) => O(+e.target.value)} />
        </label>
      </div>
      <div className="split">
        <Btn className="primary" disabled={!source} onClick={() => apply(false)}>
          Apply binding
        </Btn>
        {previous && <Btn onClick={() => apply(true)}>Unlink</Btn>}
      </div>
    </details>
  )
}
function Adjacent({ ctx, center, ids, up }) {
  return (
    <div className="adjacent">
      <h4>
        {up ? 'Inputs' : 'Direct effects'} · {ids.length}
      </h4>
      {ids.map((id) => (
        <div key={id} className="graphConnection">
          {!up && <RelationBtn ctx={ctx} from={center} to={id} />}
          <Point ctx={ctx} id={id} />
          {up && <RelationBtn ctx={ctx} from={id} to={center} />}
        </div>
      ))}
      {!ids.length && <p>{up ? 'Independent input' : 'No active consumers'}</p>}
    </div>
  )
}
function RelationBtn({ ctx, from, to }) {
  return (
    <Btn
      title="Inspect relationship"
      Icon={MoveRight}
      onClick={() => ctx.show('Relationship', { from, to })}
    />
  )
}
export function Relationship({ ctx, from, to }) {
  const graph = ctx.analysis.graph,
    n = graph.nodes.get(to)
  if (!n?.inputs.includes(from))
    return <p>This relationship is inactive in the current configuration.</p>
  return (
    <>
      <Point ctx={ctx} id={from} />
      <div className="downlink">
        <Link2 /> Input {n.inputs.indexOf(from) + 1} of {n.inputs.length}
      </div>
      <Point ctx={ctx} id={to} />
      <p>{n.formula}</p>
      <Btn className="wide" onClick={() => ctx.show('Calculation', to)}>
        Inspect calculation
      </Btn>
    </>
  )
}
export function Calculation({ ctx, id }) {
  const n = ctx.analysis.graph.nodes.get(id)
  if (!n) return <p>The calculation is inactive.</p>
  return (
    <>
      <h3>{n.label}</h3>
      <div className="formula">{n.formula}</div>
      {n.inputs.map((k, i) => (
        <div key={k + i} className="graphConnection">
          <Point ctx={ctx} id={k} />
          <RelationBtn ctx={ctx} from={k} to={id} />
        </div>
      ))}
      <h4>Result</h4>
      <Point ctx={ctx} id={id} />
      {n.kind === 'signal' && (
        <p>
          Values are peaks in the current block. This equation operates on individual samples. Peaks
          may occur at different times.
        </p>
      )}
    </>
  )
}
export function Dependency({ ctx, id }) {
  const g = ctx.analysis.graph,
    node = g.nodes.get(id)
  if (!node) return <p>This property is inactive in the current model.</p>
  const device = indexDevices(ctx.p).get(node.owner),
    bound = ctx.p.bindings?.[id]
  const jump = (mode) => ctx.traceProperty(id, mode)
  return (
    <>
      <div className="line">
        <h3>{pathLabel(ctx, node.owner)}</h3>
        <Btn
          title="Search graph"
          Icon={Search}
          onClick={() => ctx.show('Dependencies', node.owner)}
        />
      </div>
      <div className="graphLayout">
        <Adjacent ctx={ctx} center={id} ids={[...new Set(node.inputs)]} up />
        <div className="graphFocus">
          <small>
            {node.kind === 'signal'
              ? 'Signal peak'
              : bound
                ? 'Bound value'
                : node.kind === 'input'
                  ? 'Input'
                  : 'Calculated'}
          </small>
          <h3>{node.label}</h3>
          <strong>{reading(ctx, node)}</strong>
          {node.formula && (
            <button className="formula" onClick={() => ctx.show('Calculation', node.id)}>
              <Workflow />
              {node.formula}
            </button>
          )}
          {node.key && device && !bound && (
            <Control
              ctx={ctx}
              n={device}
              owner={node.owner}
              k={node.key}
              info={false}
              edit={(k, v) => ctx.updateProperty(node.owner, k, v)}
            />
          )}
          {node.key && device && (
            <>
              <small>{device.provenance?.[node.key] || 'Generic model input'}</small>
              <label className="field">
                Source note
                <input
                  value={device.references?.[node.key] || ''}
                  onChange={(e) =>
                    ctx.editOwner(
                      node.owner,
                      (n) => {
                        ;(n.references ??= {})[node.key] = e.target.value
                      },
                      id + 'source',
                    )
                  }
                />
              </label>
            </>
          )}
          {node.port && (
            <Btn
              className="wide"
              Icon={Plug}
              onClick={() => ctx.show('Terminal', { owner: node.owner, port: node.port })}
            >
              Inspect port
            </Btn>
          )}
          {node.edge && (
            <Btn
              className="wide"
              Icon={Cable}
              onClick={() => ctx.show('Connection', { owner: node.owner, edge: node.edge })}
            >
              Inspect connection
            </Btn>
          )}
          <div className="tracebuttons">
            <Btn onClick={() => jump('Upstream')}>Trace inputs</Btn>
            <Btn onClick={() => jump('Downstream')}>Trace effects</Btn>
          </div>
          {node.owner.includes('/') && (
            <div className="tracebuttons">
              <Btn onClick={() => ctx.traceProperty(id, 'Upstream', true)}>Inputs inside</Btn>
              <Btn onClick={() => ctx.traceProperty(id, 'Downstream', true)}>Effects inside</Btn>
            </div>
          )}
          {ctx.issues
            .filter((x) => x.id === node.owner || (node.edge && x.edge === node.edge))
            .map((x, i) => (
              <p className="warning" key={i}>
                {x.text}
              </p>
            ))}
        </div>
        <Adjacent ctx={ctx} center={id} ids={[...new Set(node.outputs)]} />
      </div>
      <Binding ctx={ctx} node={node} />
    </>
  )
}
export function StageMeters({ ctx, owner }) {
  const graph = ctx.analysis.graph
  const nodes = Array.from(graph.nodes.values()).filter(
    (n) => n.owner === owner && n.meter && !n.edge && !n.unit,
  )
  if (!nodes.length) return null
  return (
    <div className="stageMeters">
      <h4>
        <AudioLines /> Stage peaks · dBFS
      </h4>
      {nodes.map((n) => {
        const x = ctx.live.peaks?.[n.id] ?? n.peak
        return (
          <button key={n.id} onClick={() => ctx.show('Dependency', n.id)}>
            <span>{n.label}</span>
            <span className="peakRail">
              <i
                style={{
                  width: Math.min(100, Math.max(0, 100 + (db(x) * 100) / 72)) + '%',
                  background: x >= 1 ? '#fa7946' : undefined,
                }}
              />
            </span>
            <b>{x ? db(x).toFixed(1) : '−∞'}</b>
          </button>
        )
      })}
    </div>
  )
}

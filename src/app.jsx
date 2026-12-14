import { parameter, indexDevices } from './dependencies.js'
import { setSupply } from './model.js'
import React, { useState, useMemo, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  CloudCheck,
  Folder,
  Undo2,
  Redo2,
  ChevronDown,
  Play,
  Square,
  Download,
  CheckCircle2,
  TriangleAlert,
  CircleHelp,
  Activity,
  Volume2,
  VolumeX,
  Boxes,
  Cable,
} from 'lucide-react'
import { example, create, find, at, clone, uid, library, setMode, templates } from './model.js'
import { validate, toGroup, rebaseReferences } from './project.js'
import { compile } from './engine.js'
import { Btn, Library, Inspector } from './ui.jsx'
import { Canvas } from './canvas.jsx'
import { Dialogs } from './dialogs.jsx'
import './style.css'
function initial() {
  try {
    const list = JSON.parse(localStorage.getItem('signal.projects'))
    if (Array.isArray(list)) {
      const valid = list.filter((d) => {
        try {
          validate(d)
          return true
        } catch {
          return false
        }
      })
      if (valid.length) return valid
    }
  } catch {}
  return [example(undefined, window.innerWidth < 640)]
}
const narrow = () => window.innerWidth < 1050
function App() {
  const [projects, setProjects] = useState(initial),
    [p, put] = useState(projects[0]),
    [saved, setSaved] = useState(true)
  const [path, setPath] = useState([]),
    [selected, pick] = useState(p.nodes.length ? [p.nodes[0].id] : []),
    [lib, setLib] = useState(!narrow()),
    [inspector, setInspector] = useState(!narrow()),
    [dialogs, stack] = useState([]),
    [cable, setCable] = useState('Auto'),
    [traceMode, setTrace] = useState(''),
    [toast, setToast] = useState(''),
    [fitKey, fit] = useState(0),
    [hot, flash] = useState(false),
    [rootProperty, setRootProperty] = useState(null)
  const [playing, setPlaying] = useState(false),
    [muted, mute] = useState(false),
    [monitor, setMonitor] = useState(null),
    [files, setFiles] = useState({})
  const player = useRef(null),
    history = useRef({ undo: [], redo: [] }),
    timer = useRef(),
    spark = useRef(),
    scheduled = useRef([]),
    loading = useRef(false)
  const analysis = useMemo(() => compile(p, p.rate, files).render(4096), [p, files])
  // Tie every worklet snapshot to the model that produced it.
  const revision = useMemo(() => uid(), [analysis])
  const effective = analysis.resolved
  const g = at(effective, path) || effective,
    n = find(g, selected[0])
  const full = (id) => [...path, id].join('/')
  const reg = useMemo(() => library(p), [p])
  const live = playing && monitor?.revision === revision ? monitor : analysis,
    issues = live.issues
  useEffect(() => {
    const next = [p, ...projects.filter((a) => a.id !== p.id)]
    setProjects(next)
    try {
      localStorage.setItem('signal.projects', JSON.stringify(next))
      setSaved(true)
    } catch {
      setSaved(false)
    }
    if (player.current) {
      const changed = player.current.files !== files
      player.current.node.port.postMessage({
        project: p,
        revision,
        files: changed ? files : undefined,
      })
      player.current.files = files
    }
  }, [p, files])
  useEffect(() => {
    if (player.current) player.current.volume.gain.value = muted ? 0 : 1
  }, [muted])
  function notice(msg) {
    setToast(msg)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setToast(''), 3300)
  }
  function setProject(fn, key) {
    const d = clone(p),
      h = history.current
    fn(d)
    if (d.bindings) {
      const devices = indexDevices(d)
      for (const [k, b] of Object.entries(d.bindings)) {
        if (
          [k, b.source].some((ref) => {
            const [owner, , prop] = ref.split(':')
            return !Object.hasOwn(devices.get(owner)?.params || {}, prop)
          })
        )
          delete d.bindings[k]
      }
    }
    if (!key || h.key !== key || Date.now() - h.t > 500) h.undo = [...h.undo.slice(-79), p]
    h.key = key
    h.t = Date.now()
    h.redo = []
    put(d)
  }
  const graph = (fn, key) => setProject((d) => fn(at(d, path)), key)
  function undo(redo = false) {
    const h = history.current,
      [a, b] = redo ? ['redo', 'undo'] : ['undo', 'redo'],
      d = h[a].pop()
    if (!d) return
    h.key = ''
    h[b].push(p)
    put(d)
    stack([])
    pick((list) => list.filter((id) => find(at(d, path), id)))
    if (!at(d, path)) {
      setPath([])
      pick([])
    }
  }
  const editNode = (id, fn, key) => graph((d) => fn(find(d, id)), key)
  function editOwner(owner, fn, key) {
    setProject((d) => fn(indexDevices(d).get(owner)), key)
  }
  function updateProperty(owner, k, v) {
    const id = parameter(owner, k)
    if (p.bindings?.[id]) {
      show('Dependency', id)
      return
    }
    const parts = owner.split('/'),
      local = parts.pop()
    setProject((project) => {
      const sub = at(project, parts),
        d = find(sub, local)
      ;(d.provenance ??= {})[k] = 'User-defined'
      if (k === 'powerMode') {
        setSupply(d, v)
        sub.edges = sub.edges.filter(
          (e) => !(e.b === local && e.bp.startsWith('power')) || v !== 'Internal',
        )
      } else if (k === 'mode' && d.op === 'amplifier') setMode(d, v)
      else d.params[k] = v
    }, id)
    setRootProperty(id)
    flash(true)
    clearTimeout(spark.current)
    spark.current = setTimeout(() => flash(false), 1700)
  }
  const param = (id, k, v) => updateProperty(full(id), k, v)
  function traceProperty(id, mode, local = false) {
    const owner = analysis.graph.nodes.get(id)?.owner
    if (!owner) return
    const parts = owner.split('/')
    setPath(local ? parts.slice(0, -1) : [])
    pick([local ? parts.at(-1) : parts[0]])
    dismiss()
    setRootProperty(id)
    setTrace(mode)
    if (narrow()) setInspector(false)
  }
  function show(title, data) {
    stack((a) => [...a, { title, data }])
  }
  const close = () => stack((a) => a.slice(0, -1)),
    dismiss = () => stack([])
  function select(id, multi = false) {
    pick((a) =>
      !id ? [] : multi ? (a.includes(id) ? a.filter((x) => x !== id) : [id, ...a]) : [id],
    )
    setRootProperty(null)
    setTrace('')
    if (id && !multi) {
      setInspector(true)
      if (narrow()) setLib(false)
    }
  }
  function navigate(next) {
    dismiss()
    setPath(next)
    pick([])
    setRootProperty(null)
    setTrace('')
  }
  function moveReferences(project, moves) {
    rebaseReferences(project, moves)
    // Keep both paths available for undo while sharing the decoded samples.
    if (Object.keys(files).length) {
      const next = { ...files }
      for (const [key, value] of Object.entries(files))
        for (const [a, b] of moves)
          if (key === a || key.startsWith(a + '/')) next[b + key.slice(a.length)] = value
      setFiles(next)
    }
  }
  function enter(id) {
    const item = find(g, id)
    if (item.op === 'channel') return show('Chain', id)
    if (['junction', 'inlet'].includes(item.op)) return show('Operation', id)
    if (!['group', 'mixer'].includes(item.op)) {
      // Keep external identity and map the existing device through the new boundary.
      setProject((project) => {
        const d = find(at(project, path), id)
        const child = { ...clone(d), id: uid(), x: 0, y: 0 }
        d.inside = { nodes: [child], edges: [] }
        d.ports = d.ports.map((p) => ({ ...p, binding: child.id + ':' + p.id }))
        d.op = 'group'
        d.type = 'Composite'
        d.panel = []
        d.params = {}
        d.art = 'group'
        moveReferences(project, [[full(id), full(id) + '/' + child.id]])
      })
      notice('Composite created. Edit boundary port bindings in the parent view.')
    }
    navigate([...path, id])
  }
  function add(key, x, y) {
    if (!Object.hasOwn(templates, key) && !Object.hasOwn(p.custom, key)) return
    if (
      path.length &&
      at(p, path.slice(0, -1)).nodes.find((t) => t.id === path.at(-1))?.op === 'mixer'
    )
      return notice('Use Add channel in the mixer to extend this bus.')
    const xx = x ?? Math.max(-310, ...g.nodes.map((a) => a.x)) + 310
    const a = create(key, xx, y ?? 0, undefined, p.custom)
    graph((d) => d.nodes.push(a))
    select(a.id)
    if (x === undefined) fit((f) => f + 1)
  }
  function remove() {
    if (!selected.length) return
    if (path.length && selected.includes('sum'))
      return notice('The mixer requires its summing bus.')
    setProject((d) => {
      const a = at(d, path)
      const boundary = selected.flatMap((id) => {
        const child = find(a, id)
        return child?.outputs || [child?.input || id]
      })
      a.nodes = a.nodes.filter((t) => !selected.includes(t.id))
      a.edges = a.edges.filter((e) => !selected.includes(e.a) && !selected.includes(e.b))
      let del = boundary
      for (let i = path.length - 1; i >= 0; i--) {
        const parent = at(d, path.slice(0, i)),
          owner = find(parent, path[i])
        const gone = owner.ports
          .filter((s) =>
            owner.op === 'mixer'
              ? del.includes(s.id)
              : del.some((k) => s.binding === k || s.binding?.startsWith(k + ':')),
          )
          .map((s) => s.id)
        owner.ports = owner.ports.filter((s) => !gone.includes(s.id))
        parent.edges = parent.edges.filter(
          (e) =>
            !(
              (e.a === owner.id && gone.includes(e.ap)) ||
              (e.b === owner.id && gone.includes(e.bp))
            ),
        )
        del = gone.map((k) => owner.id + ':' + k)
      }
    })
    pick([])
    dismiss()
  }
  function group() {
    if (selected.length < 2) return
    if (selected.some((id) => ['junction', 'channel', 'inlet'].includes(find(g, id)?.op)))
      return notice('Mixer strips are already grouped by the console.')
    let id
    setProject((project) => {
      id = toGroup(at(project, path), selected).id
      moveReferences(
        project,
        selected.map((s) => [full(s), full(id) + '/' + s]),
      )
    })
    select(id)
  }
  function stop() {
    scheduled.current.forEach(clearTimeout)
    scheduled.current = []
    player.current?.audio.close()
    player.current = null
    setPlaying(false)
    setMonitor(null)
  }
  async function play() {
    if (playing) return stop()
    if (loading.current) return
    loading.current = true
    let audio
    try {
      audio = new AudioContext({ sampleRate: p.rate })
      await audio.resume()
      await audio.audioWorklet.addModule('./worklet.js')
      const node = new AudioWorkletNode(audio, 'signalmind', { outputChannelCount: [2] })
      const volume = audio.createGain()
      volume.gain.value = muted ? 0 : 1
      node.connect(volume).connect(audio.destination)
      node.port.onmessage = ({ data }) => {
        if (data.error) {
          notice(data.error)
          stop()
        } else setMonitor(data)
      }
      node.onprocessorerror = () => {
        notice('Processing failed. Check model values.')
        stop()
      }
      player.current = { audio, node, volume, files }
      node.port.postMessage({ project: p, revision, files })
      setPlaying(true)
      for (const ev of p.events)
        scheduled.current.push(
          setTimeout(
            () =>
              put((old) => {
                const d = clone(old)
                const current = d.events.find((x) => x.id === ev.id)
                if (!current) return old
                const a = find(at(d, current.path), current.node)
                if (a && Object.hasOwn(a.params, ev.k)) {
                  a.params[ev.k] = ev.value
                  ;(a.provenance ??= {})[ev.k] = 'Scheduled change'
                  notice(a.name + ' · ' + ev.k + ' = ' + ev.value)
                }
                return d
              }),
            ev.time * 1000,
          ),
        )
    } catch (e) {
      notice(e.message)
      audio?.close()
    } finally {
      loading.current = false
    }
  }
  useEffect(() => {
    if (player.current && player.current.audio.sampleRate !== p.rate) {
      stop()
      notice('Sample rate changed. Start simulation again.')
    }
  }, [p.rate])
  function load(a) {
    stop()
    navigate([])
    put(a)
    pick(a.nodes[0] ? [a.nodes[0].id] : [])
    history.current = { undo: [], redo: [] }
    setFiles({})
    setCable('Auto')
    fit((f) => f + 1)
  }
  const exportFile = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = p.name + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 800)
  }
  async function importFile(file) {
    if (!file) return
    try {
      if (file.size > 3000000) throw Error('Project exceeds 3 MB.')
      const d = validate(JSON.parse(await file.text()))
      d.id = uid()
      load(d)
      notice('Project imported')
    } catch (e) {
      notice(e.message)
    }
  }
  function goIssue(w) {
    const ids = w.id.split('/')
    const id = ids.pop()
    navigate(ids)
    select(id)
    if (w.edge && at(p, ids)?.edges.some((e) => e.id === w.edge)) show('Cable', w.edge)
  }
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') {
        if (dialogs.length) close()
        else {
          select(null)
          if (narrow()) {
            setInspector(false)
            setLib(false)
          }
        }
        return
      }
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || dialogs.length) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        undo(e.shiftKey)
      }
      if (e.key === 'Delete' || e.key === 'Backspace') remove()
      if (e.key === '/') {
        e.preventDefault()
        setLib(true)
        setTimeout(() => document.querySelector('.search input')?.focus(), 30)
      }
      if (e.key === ' ') {
        e.preventDefault()
        play()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const toggleLib = () => {
      setLib(!lib)
      if (narrow()) setInspector(false)
    },
    openInspector = () => {
      setInspector(true)
      if (narrow()) setLib(false)
    }
  const ctx = {
    p,
    g,
    n,
    path,
    full,
    graph,
    editNode,
    param,
    selected,
    select,
    reg,
    add,
    group,
    remove,
    lib,
    inspector,
    toggleLib,
    openInspector,
    hideInspector: () => setInspector(false),
    traceMode,
    setTrace: (mode) => {
      setRootProperty(null)
      setTrace(mode)
    },
    hot,
    rootProperty,
    traceProperty,
    updateProperty,
    editOwner,
    effective,
    cable,
    setCable,
    analysis,
    live,
    issues,
    goIssue,
    enter,
    navigate,
    pathNames: path.map((id, i) => find(at(p, path.slice(0, i)), id)?.name),
    show,
    close,
    dismiss,
    dialogs,
    notice,
    fitKey,
    refit: () => fit((f) => f + 1),
    projects,
    load,
    setProject,
    exportFile,
    importFile,
    playing,
    files,
    setFiles,
  }
  return (
    <>
      <header>
        <div className="brand">
          <img src="./logo.svg" />
          SignalMind
        </div>
        <em />
        <button className="project" onClick={() => show('Projects')}>
          <Folder size={18} />
          <strong>{p.name}</strong>
          <ChevronDown size={15} />
        </button>
        <CloudCheck
          className={saved ? 'saved' : 'unsaved'}
          size={18}
          aria-label={saved ? 'Saved locally' : 'Save failed'}
        />
        <span className="grow" />
        <Btn
          title="Undo"
          className="undo"
          Icon={Undo2}
          disabled={!history.current.undo.length}
          onClick={() => undo()}
        />
        <Btn
          title="Redo"
          className="undo"
          Icon={Redo2}
          disabled={!history.current.redo.length}
          onClick={() => undo(true)}
        />
        <em />
        <Btn title="Export project JSON" className="export" Icon={Download} onClick={exportFile}>
          <span>Export</span>
        </Btn>
        <Btn
          className={'primary ' + (playing ? 'running' : '')}
          title={playing ? 'Stop simulation' : 'Start simulation'}
          onClick={play}
        >
          {playing ? (
            <Square size={14} fill="currentColor" />
          ) : (
            <Play size={15} fill="currentColor" />
          )}
          {playing ? 'Stop' : 'Simulate'}
        </Btn>
      </header>
      <div className="workspace">
        {lib && <Library ctx={ctx} />}
        <Canvas ctx={ctx} />
        {inspector && <Inspector ctx={ctx} key={full(n?.id)} />}
      </div>
      <footer>
        <span className="status">
          <i />
          {playing ? 'Simulating' : 'Engine ready'}
        </span>
        <em />
        <span>{p.rate / 1000} kHz</span>
        <em />
        <span>
          <Boxes />
          {g.nodes.length} devices
        </span>
        <span>
          <Cable />
          {g.edges.length} connections
        </span>
        <span className="grow" />
        {!saved && <span className="unsaved">Save failed. Export JSON.</span>}
        <button onClick={() => mute(!muted)} title={muted ? 'Enable playback' : 'Mute playback'}>
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
        <button onClick={() => show('Diagnostics')} className={issues.length ? 'bad' : ''}>
          {issues.length ? <TriangleAlert /> : <CheckCircle2 />}
          {issues.length ? issues.length + ' issues' : 'No issues'}
        </button>
        <em />
        <button title="Help" onClick={() => show('Help')}>
          <CircleHelp />
        </button>
      </footer>
      {dialogs.length > 0 && <Dialogs ctx={ctx} key={dialogs.length} />}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  )
}
createRoot(document.querySelector('#root')).render(<App />)

import { GitFork, Hash, Link2, RotateCcw, Search, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { buildVaultGraph, type VaultGraphNode } from '@/lib/obsidian-vault'
import type { NoteItem } from '@/types/phour'

interface VaultGraphViewProps {
  notes: NoteItem[]
  activeNoteId: string | null
  onOpenNote: (noteId: string) => void
  onOpenOrCreateWikilink: (title: string) => void
  onFilterTag: (tag: string) => void
}

interface SimNode extends VaultGraphNode {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
}

export function VaultGraphView({
  notes,
  activeNoteId,
  onOpenNote,
  onOpenOrCreateWikilink,
  onFilterTag,
}: VaultGraphViewProps) {
  const [query, setQuery] = useState('')
  const [showTags, setShowTags] = useState(true)
  const [showGhosts, setShowGhosts] = useState(true)
  const [showOrphans, setShowOrphans] = useState(true)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)
  const [layoutSeed, setLayoutSeed] = useState(0)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const nodesRef = useRef<SimNode[]>([])
  const panRef = useRef({ x: 0, y: 0 })
  const zoomRef = useRef(1)
  const hoveredRef = useRef<string | null>(null)
  const dragRef = useRef<
    | { kind: 'pan'; startX: number; startY: number; origX: number; origY: number; moved: boolean }
    | { kind: 'node'; nodeId: string; startX: number; startY: number; moved: boolean }
    | null
  >(null)

  zoomRef.current = zoom
  hoveredRef.current = hoveredId

  const graph = useMemo(
    () =>
      buildVaultGraph(notes, {
        includeTags: showTags,
        includeGhosts: showGhosts,
        includeOrphans: showOrphans,
      }),
    [notes, showTags, showGhosts, showOrphans],
  )

  const neighborMap = useMemo(() => {
    const map = new Map<string, Set<string>>()
    for (const e of graph.edges) {
      if (!map.has(e.source)) map.set(e.source, new Set())
      if (!map.has(e.target)) map.set(e.target, new Set())
      map.get(e.source)!.add(e.target)
      map.get(e.target)!.add(e.source)
    }
    return map
  }, [graph.edges])

  const queryLower = query.trim().toLowerCase()

  // Seed / re-seed node positions in a deterministic phyllotaxis spiral
  useEffect(() => {
    const prevById = new Map(nodesRef.current.map((n) => [n.id, n]))
    const goldenAngle = Math.PI * (3 - Math.sqrt(5))
    nodesRef.current = graph.nodes.map((node, i) => {
      const prev = layoutSeed === 0 ? prevById.get(node.id) : undefined
      const dist = 48 + Math.sqrt(i + 1) * 44
      const angle = i * goldenAngle
      const radius =
        node.kind === 'tag'
          ? 7 + Math.min(5, node.degree)
          : node.kind === 'ghost'
            ? 6.5
            : 8.5 + Math.min(8, node.degree * 1.6)
      return {
        ...node,
        x: prev ? prev.x : Math.cos(angle) * dist,
        y: prev ? prev.y : Math.sin(angle) * dist,
        vx: 0,
        vy: 0,
        radius,
      }
    })
  }, [graph.nodes, layoutSeed])

  // Force-directed simulation + DPR canvas renderer
  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    let rafId = 0
    let alpha = 1.0
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    if (reduceMotion) alpha = 0.08

    const readPalette = () => {
      const styles = getComputedStyle(document.documentElement)
      const isLight = document.documentElement.getAttribute('data-theme') === 'light'
      return {
        bg: styles.getPropertyValue('--bg-app').trim() || (isLight ? '#f7f8fb' : '#0d1017'),
        text: styles.getPropertyValue('--text-primary').trim() || (isLight ? '#181a24' : '#f1f3f9'),
        muted: styles.getPropertyValue('--text-muted').trim() || '#80879b',
        accent: styles.getPropertyValue('--accent').trim() || '#7154d8',
        cyan: styles.getPropertyValue('--cyan').trim() || '#22d3ee',
        amber: styles.getPropertyValue('--amber').trim() || '#fbbf24',
        border: styles.getPropertyValue('--border-strong').trim() || 'rgba(148,163,184,0.28)',
        isLight,
      }
    }

    const stepPhysics = () => {
      const nodes = nodesRef.current
      if (nodes.length === 0) return
      const byId = new Map(nodes.map((n) => [n.id, n]))
      const draggingNodeId = dragRef.current?.kind === 'node' ? dragRef.current.nodeId : null

      // Repulsion between node pairs (clamped so nodes never explode offscreen)
      const repulse = 2600
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i]
          const b = nodes[j]
          let dx = b.x - a.x
          let dy = b.y - a.y
          let distSq = dx * dx + dy * dy
          if (distSq < 1) {
            dx = 1
            dy = 1
            distSq = 2
          }
          const force = Math.min(16, (repulse / Math.max(400, distSq)) * alpha)
          const dist = Math.sqrt(distSq)
          const fx = (dx / dist) * force
          const fy = (dy / dist) * force
          a.vx -= fx
          a.vy -= fy
          b.vx += fx
          b.vy += fy
        }
      }

      // Spring attraction along edges
      const targetLen = 108
      const springK = 0.036 * alpha
      for (const e of graph.edges) {
        const s = byId.get(e.source)
        const t = byId.get(e.target)
        if (!s || !t) continue
        const dx = t.x - s.x
        const dy = t.y - s.y
        const dist = Math.sqrt(dx * dx + dy * dy) || 1
        const diff = dist - targetLen
        const fx = (dx / dist) * diff * springK
        const fy = (dy / dist) * diff * springK
        s.vx += fx
        s.vy += fy
        t.vx -= fx
        t.vy -= fy
      }

      // Gentle pull toward center + velocity damping
      for (const n of nodes) {
        if (n.id === draggingNodeId) {
          n.vx = 0
          n.vy = 0
          continue
        }
        n.vx += -n.x * 0.008 * alpha
        n.vy += -n.y * 0.008 * alpha
        n.vx *= 0.84
        n.vy *= 0.84
        n.x += n.vx
        n.y += n.vy
      }
      alpha = Math.max(0.015, alpha * 0.985)
    }

    const draw = () => {
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.width / dpr
      const h = canvas.height / dpr
      const palette = readPalette()

      ctx.save()
      ctx.scale(dpr, dpr)
      ctx.clearRect(0, 0, w, h)

      // Subtle dot grid backdrop
      const z = zoomRef.current
      const cx = w / 2 + panRef.current.x
      const cy = h / 2 + panRef.current.y

      const gridStep = Math.max(16, 28 * z)
      const offX = ((cx % gridStep) + gridStep) % gridStep
      const offY = ((cy % gridStep) + gridStep) % gridStep
      ctx.fillStyle = palette.isLight ? 'rgba(24,26,36,0.08)' : 'rgba(255,255,255,0.06)'
      for (let gx = offX; gx < w; gx += gridStep) {
        for (let gy = offY; gy < h; gy += gridStep) {
          ctx.fillRect(gx, gy, 1.3, 1.3)
        }
      }

      ctx.translate(cx, cy)
      ctx.scale(z, z)

      const nodes = nodesRef.current
      const byId = new Map(nodes.map((n) => [n.id, n]))
      const hov = hoveredRef.current
      const hovNeighbors = hov ? neighborMap.get(hov) : undefined

      // Draw edges
      for (const e of graph.edges) {
        const s = byId.get(e.source)
        const t = byId.get(e.target)
        if (!s || !t) continue
        const isHighlighted = hov && (e.source === hov || e.target === hov)
        const isDimmed = Boolean(hov && !isHighlighted)

        ctx.beginPath()
        ctx.moveTo(s.x, s.y)
        ctx.lineTo(t.x, t.y)
        ctx.lineWidth = isHighlighted ? 1.8 / z : 1.1 / z
        if (isHighlighted) {
          ctx.strokeStyle = e.kind === 'tag' ? palette.cyan : palette.accent
        } else if (isDimmed) {
          ctx.strokeStyle = palette.isLight ? 'rgba(24,26,36,0.08)' : 'rgba(255,255,255,0.06)'
        } else {
          ctx.strokeStyle =
            e.kind === 'tag'
              ? 'rgba(34, 211, 238, 0.30)'
              : palette.isLight
                ? 'rgba(113, 84, 216, 0.32)'
                : 'rgba(167, 139, 250, 0.32)'
        }
        ctx.stroke()

        // Directional arrowhead for wikilinks
        if (e.kind === 'wikilink' && !isDimmed) {
          const angle = Math.atan2(t.y - s.y, t.x - s.x)
          const tipX = t.x - Math.cos(angle) * (t.radius + 4)
          const tipY = t.y - Math.sin(angle) * (t.radius + 4)
          const arrowLen = 6 / Math.sqrt(z)
          ctx.beginPath()
          ctx.moveTo(tipX, tipY)
          ctx.lineTo(
            tipX - arrowLen * Math.cos(angle - Math.PI / 6),
            tipY - arrowLen * Math.sin(angle - Math.PI / 6),
          )
          ctx.lineTo(
            tipX - arrowLen * Math.cos(angle + Math.PI / 6),
            tipY - arrowLen * Math.sin(angle + Math.PI / 6),
          )
          ctx.closePath()
          ctx.fillStyle = ctx.strokeStyle
          ctx.fill()
        }
      }

      // Draw nodes + labels
      for (const n of nodes) {
        const isActive = n.noteId && n.noteId === activeNoteId
        const isHovered = n.id === hov
        const isNeighbor = Boolean(hov && hovNeighbors?.has(n.id))
        const matchesQuery = Boolean(queryLower && n.label.toLowerCase().includes(queryLower))
        const dimmed =
          (Boolean(hov) && !isHovered && !isNeighbor) ||
          (Boolean(queryLower) && !matchesQuery)

        ctx.save()
        if (dimmed) ctx.globalAlpha = 0.22

        ctx.beginPath()
        ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2)
        if (n.kind === 'tag') {
          ctx.fillStyle = palette.cyan
          ctx.fill()
        } else if (n.kind === 'ghost') {
          ctx.fillStyle = palette.bg
          ctx.fill()
          ctx.setLineDash([3, 2.5])
          ctx.lineWidth = 1.5
          ctx.strokeStyle = palette.amber
          ctx.stroke()
          ctx.setLineDash([])
        } else {
          ctx.fillStyle = isActive || isHovered || matchesQuery ? palette.accent : palette.text
          ctx.fill()
          if (isActive || isHovered || matchesQuery) {
            ctx.lineWidth = 2.5
            ctx.strokeStyle = palette.isLight ? 'rgba(113,84,216,0.35)' : 'rgba(167,139,250,0.45)'
            ctx.stroke()
          }
        }

        // Crisp readable label below node
        const showLabel = z >= 0.72 || isHovered || isActive || matchesQuery || n.degree >= 2
        if (showLabel) {
          ctx.font = `${isHovered || isActive ? '600' : '500'} ${Math.max(10.5, 11.5 / Math.sqrt(z))}px Inter, system-ui, sans-serif`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'top'
          ctx.fillStyle = isHovered || isActive ? palette.text : palette.muted
          const label = n.label.length > 26 ? `${n.label.slice(0, 24)}…` : n.label
          ctx.fillText(label, n.x, n.y + n.radius + 5)
        }
        ctx.restore()
      }

      ctx.restore()
    }

    let frameCount = 0
    const tick = () => {
      if (alpha > 0.02 || dragRef.current?.kind === 'node') {
        stepPhysics()
      }
      draw()
      frameCount++
      if (frameCount < 240 || dragRef.current !== null || hoveredRef.current !== null) {
        rafId = window.requestAnimationFrame(tick)
      } else {
        rafId = 0
      }
    }

    const resize = () => {
      const rect = container.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const nextW = Math.max(1, Math.floor(rect.width * dpr))
      const nextH = Math.max(1, Math.floor(rect.height * dpr))
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW
        canvas.height = nextH
      }
      draw()
    }

    resize()
    const ro = new ResizeObserver(() => {
      resize()
    })
    ro.observe(container)

    rafId = window.requestAnimationFrame(tick)
    const wake = () => {
      if (!rafId) rafId = window.requestAnimationFrame(tick)
    }

    canvas.addEventListener('pointermove', wake)
    canvas.addEventListener('pointerdown', wake)
    canvas.addEventListener('wheel', wake)

    return () => {
      window.cancelAnimationFrame(rafId)
      ro.disconnect()
      canvas.removeEventListener('pointermove', wake)
      canvas.removeEventListener('pointerdown', wake)
      canvas.removeEventListener('wheel', wake)
    }
  }, [graph.nodes, graph.edges, activeNoteId, neighborMap, queryLower, zoom, layoutSeed, hoveredId])

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    const sx = clientX - rect.left
    const sy = clientY - rect.top
    return {
      x: (sx - rect.width / 2 - panRef.current.x) / zoomRef.current,
      y: (sy - rect.height / 2 - panRef.current.y) / zoomRef.current,
    }
  }

  const hitTestNode = (wx: number, wy: number): SimNode | null => {
    const nodes = nodesRef.current
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i]
      const dx = wx - n.x
      const dy = wy - n.y
      const hitR = n.radius + 8
      if (dx * dx + dy * dy <= hitR * hitR) return n
    }
    return null
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    const { x, y } = screenToWorld(e.clientX, e.clientY)
    const hit = hitTestNode(x, y)
    if (hit) {
      dragRef.current = { kind: 'node', nodeId: hit.id, startX: e.clientX, startY: e.clientY, moved: false }
    } else {
      dragRef.current = {
        kind: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origX: panRef.current.x,
        origY: panRef.current.y,
        moved: false,
      }
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    if (drag) {
      const dx = e.clientX - drag.startX
      const dy = e.clientY - drag.startY
      if (Math.hypot(dx, dy) > 4) drag.moved = true

      if (drag.kind === 'pan') {
        panRef.current = { x: drag.origX + dx, y: drag.origY + dy }
      } else {
        const world = screenToWorld(e.clientX, e.clientY)
        const target = nodesRef.current.find((n) => n.id === drag.nodeId)
        if (target) {
          target.x = world.x
          target.y = world.y
        }
      }
      return
    }

    const { x, y } = screenToWorld(e.clientX, e.clientY)
    const hit = hitTestNode(x, y)
    const nextHover = hit?.id ?? null
    if (nextHover !== hoveredRef.current) {
      setHoveredId(nextHover)
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    dragRef.current = null
    if (drag?.kind === 'node' && !drag.moved) {
      const node = nodesRef.current.find((n) => n.id === drag.nodeId)
      if (!node) return
      if (node.kind === 'note' && node.noteId) {
        onOpenNote(node.noteId)
      } else if (node.kind === 'ghost') {
        onOpenOrCreateWikilink(node.label)
      } else if (node.kind === 'tag') {
        onFilterTag(node.label.replace(/^#/, ''))
      }
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // ignore
    }
  }

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    const delta = e.deltaY < 0 ? 0.12 : -0.12
    setZoom((z) => Math.min(2.2, Math.max(0.55, Math.round((z + delta) * 100) / 100)))
  }

  const resetCamera = () => {
    panRef.current = { x: 0, y: 0 }
    setZoom(1)
    setLayoutSeed((s) => s + 1)
  }

  const noteCount = graph.nodes.filter((n) => n.kind === 'note').length
  const linkCount = graph.edges.filter((e) => e.kind === 'wikilink').length

  return (
    <div className="card graph-shell">
      <div className="graph-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', width: 210 }}>
            <Search
              size={13}
              style={{
                position: 'absolute',
                left: 9,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              className="input"
              style={{ height: 28, paddingLeft: 28, fontSize: 12 }}
              placeholder="Highlight note or #tag..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowTags((v) => !v)}
            style={showTags ? { borderColor: 'var(--cyan)', color: 'var(--cyan)' } : undefined}
          >
            <Hash size={12} />
            <span>Tags</span>
          </button>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowGhosts((v) => !v)}
            style={showGhosts ? { borderColor: 'var(--amber)', color: 'var(--amber)' } : undefined}
          >
            <Link2 size={12} />
            <span>Uncreated</span>
          </button>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowOrphans((v) => !v)}
            style={showOrphans ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}
          >
            <GitFork size={12} />
            <span>Orphans</span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="pill" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {noteCount} notes · {linkCount} links
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setZoom((z) => Math.max(0.55, Math.round((z - 0.15) * 100) / 100))}
            aria-label="Zoom out graph"
            title="Zoom out"
          >
            <ZoomOut size={13} />
          </button>
          <span style={{ fontSize: 11.5, color: 'var(--text-secondary)', minWidth: 38, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setZoom((z) => Math.min(2.2, Math.round((z + 0.15) * 100) / 100))}
            aria-label="Zoom in graph"
            title="Zoom in"
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={resetCamera}
            aria-label="Reset graph layout"
            title="Re-center & reset layout"
          >
            <RotateCcw size={12} />
          </button>
        </div>
      </div>

      <div ref={containerRef} className="graph-canvas-wrap">
        <canvas
          ref={canvasRef}
          aria-label="Interactive vault knowledge graph"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            if (!dragRef.current) setHoveredId(null)
          }}
          onWheel={handleWheel}
          style={{
            display: 'block',
            cursor: hoveredId ? 'pointer' : 'grab',
            touchAction: 'none',
          }}
        />
        {graph.nodes.length === 0 && (
          <div className="graph-empty">
            No linked nodes match these filters yet. Use <span className="mono">[[Note Title]]</span> or{' '}
            <span className="mono">#tag</span> inside notes to grow your graph.
          </div>
        )}
        <div className="graph-legend">
          <span>
            <i style={{ background: 'var(--accent)' }} /> Note
          </span>
          <span>
            <i style={{ background: 'var(--cyan)' }} /> #Tag
          </span>
          <span>
            <i style={{ border: '1.5px dashed var(--amber)', background: 'transparent' }} /> Uncreated link
          </span>
          <span style={{ marginLeft: 'auto', opacity: 0.8 }}>Click node to open · Drag to rearrange · Scroll to zoom</span>
        </div>
      </div>
    </div>
  )
}

import type { CanvasCard, CanvasEdge, CanvasEdgeSide, NoteItem } from '@/types/phour'

export interface RectFrame {
  x: number
  y: number
  width: number
  height: number
}

export interface Point2D {
  x: number
  y: number
}

export function getPortPoint(frame: RectFrame, side: CanvasEdgeSide): Point2D {
  switch (side) {
    case 'top':
      return { x: frame.x + frame.width / 2, y: frame.y }
    case 'right':
      return { x: frame.x + frame.width, y: frame.y + frame.height / 2 }
    case 'bottom':
      return { x: frame.x + frame.width / 2, y: frame.y + frame.height }
    case 'left':
      return { x: frame.x, y: frame.y + frame.height / 2 }
  }
}

export function chooseBestSides(
  from: RectFrame,
  to: RectFrame,
): { fromSide: CanvasEdgeSide; toSide: CanvasEdgeSide } {
  const fx = from.x + from.width / 2
  const fy = from.y + from.height / 2
  const tx = to.x + to.width / 2
  const ty = to.y + to.height / 2
  const dx = tx - fx
  const dy = ty - fy
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { fromSide: 'right', toSide: 'left' }
      : { fromSide: 'left', toSide: 'right' }
  }
  return dy >= 0
    ? { fromSide: 'bottom', toSide: 'top' }
    : { fromSide: 'top', toSide: 'bottom' }
}

function sideVector(side: CanvasEdgeSide): Point2D {
  switch (side) {
    case 'top':
      return { x: 0, y: -1 }
    case 'right':
      return { x: 1, y: 0 }
    case 'bottom':
      return { x: 0, y: 1 }
    case 'left':
      return { x: -1, y: 0 }
  }
}

/**
 * Computes a smooth cubic Bézier path and visual midpoint (t=0.5)
 * between two anchor points with directional tangents.
 */
export function buildCurvedEdgePath(
  start: Point2D,
  end: Point2D,
  fromSide: CanvasEdgeSide,
  toSide: CanvasEdgeSide,
): { d: string; mid: Point2D; c1: Point2D; c2: Point2D } {
  const dist = Math.hypot(end.x - start.x, end.y - start.y)
  const curve = Math.max(42, Math.min(180, dist * 0.42))
  const v1 = sideVector(fromSide)
  const v2 = sideVector(toSide)

  const c1: Point2D = { x: start.x + v1.x * curve, y: start.y + v1.y * curve }
  const c2: Point2D = { x: end.x + v2.x * curve, y: end.y + v2.y * curve }

  // Cubic Bézier evaluated at t = 0.5
  const mid: Point2D = {
    x: 0.125 * start.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * end.x,
    y: 0.125 * start.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * end.y,
  }

  const d = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)}, ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}, ${end.x.toFixed(1)} ${end.y.toFixed(1)}`
  return { d, mid, c1, c2 }
}

/**
 * Returns IDs of all non-frame cards whose center sits inside a Group Frame.
 */
export function findCardsInsideFrame(
  frameCard: RectFrame,
  allCards: CanvasCard[],
  excludeId: string,
): string[] {
  return allCards
    .filter((c) => {
      if (c.id === excludeId || c.kind === 'frame') return false
      const cx = c.x + (c.width || 260) / 2
      const cy = c.y + (c.height || 180) / 2
      return (
        cx >= frameCard.x &&
        cx <= frameCard.x + frameCard.width &&
        cy >= frameCard.y &&
        cy <= frameCard.y + frameCard.height
      )
    })
    .map((c) => c.id)
}

export function computeCanvasBounds(cards: CanvasCard[]): RectFrame | null {
  if (cards.length === 0) return null
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const c of cards) {
    const w = c.width || 264
    const h = c.height || 192
    if (c.x < minX) minX = c.x
    if (c.y < minY) minY = c.y
    if (c.x + w > maxX) maxX = c.x + w
    if (c.y + h > maxY) maxY = c.y + h
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(240, maxX - minX),
    height: Math.max(160, maxY - minY),
  }
}

export function exportCanvasToJson(cards: CanvasCard[], edges: CanvasEdge[]): string {
  const payload = {
    version: '1.6.0',
    format: 'phour-spatial-canvas',
    exportedAt: new Date().toISOString(),
    nodes: cards.map((c) => ({
      id: c.id,
      type: c.kind ?? (c.imagePath ? 'image' : c.linkedNoteId ? 'note' : 'card'),
      title: c.title,
      text: c.content,
      color: c.color,
      x: c.x,
      y: c.y,
      width: c.width,
      height: c.height,
      linkedNoteId: c.linkedNoteId ?? undefined,
    })),
    edges: edges.map((e) => ({
      id: e.id,
      fromNode: e.fromCardId,
      fromSide: e.fromSide,
      toNode: e.toCardId,
      toSide: e.toSide,
      label: e.label || undefined,
      color: e.color,
    })),
  }
  return JSON.stringify(payload, null, 2)
}

const EXPORT_PALETTE: Record<string, { fill: string; stroke: string; edge: string }> = {
  default: { fill: '#171923', stroke: '#32384a', edge: '#8b95b0' },
  violet: { fill: '#221d36', stroke: '#8b72d6', edge: '#a78bfa' },
  amber: { fill: '#2a2315', stroke: '#d99626', edge: '#fbbf24' },
  emerald: { fill: '#132822', stroke: '#22a67a', edge: '#34d399' },
  rose: { fill: '#2c1720', stroke: '#d64e6c', edge: '#fb7185' },
}

/**
 * Renders the spatial canvas (frames, cards, note embeds, and curved arrows)
 * onto an offscreen HiDPI HTMLCanvasElement and returns a PNG data URL.
 */
export function renderCanvasToPngDataUrl(
  cards: CanvasCard[],
  edges: CanvasEdge[],
  notes: NoteItem[],
): string | null {
  if (typeof document === 'undefined' || cards.length === 0) return null
  const bounds = computeCanvasBounds(cards)
  if (!bounds) return null

  const pad = 64
  const width = Math.min(3600, Math.round(bounds.width + pad * 2))
  const height = Math.min(2600, Math.round(bounds.height + pad * 2))
  const scale = 2

  const canvas = document.createElement('canvas')
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.scale(scale, scale)
  ctx.fillStyle = '#0d0f15'
  ctx.fillRect(0, 0, width, height)

  // Subtle dot grid
  ctx.fillStyle = 'rgba(255,255,255,0.06)'
  for (let gx = 16; gx < width; gx += 24) {
    for (let gy = 16; gy < height; gy += 24) {
      ctx.fillRect(gx, gy, 1.5, 1.5)
    }
  }

  const ox = -bounds.x + pad
  const oy = -bounds.y + pad
  const cardMap = new Map<string, RectFrame>()
  for (const c of cards) {
    cardMap.set(c.id, {
      x: c.x + ox,
      y: c.y + oy,
      width: c.width || 264,
      height: c.height || 192,
    })
  }

  const drawRoundedRect = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.lineTo(x + w - r, y)
    ctx.quadraticCurveTo(x + w, y, x + w, y + r)
    ctx.lineTo(x + w, y + h - r)
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
    ctx.lineTo(x + r, y + h)
    ctx.quadraticCurveTo(x, y + h, x, y + h - r)
    ctx.lineTo(x, y + r)
    ctx.quadraticCurveTo(x, y, x + r, y)
    ctx.closePath()
  }

  // 1. Frames behind everything
  for (const c of cards.filter((x) => x.kind === 'frame')) {
    const f = cardMap.get(c.id)!
    const pal = EXPORT_PALETTE[c.color] ?? EXPORT_PALETTE.default
    drawRoundedRect(f.x, f.y, f.width, f.height, 16)
    ctx.fillStyle = `${pal.fill}88`
    ctx.fill()
    ctx.setLineDash([6, 5])
    ctx.strokeStyle = pal.stroke
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = '#e5e7eb'
    ctx.font = '600 13px Inter, system-ui, sans-serif'
    ctx.fillText(c.title || 'Group Frame', f.x + 14, f.y + 24)
  }

  // 2. Curved edges with arrowheads
  for (const edge of edges) {
    const fromF = cardMap.get(edge.fromCardId)
    const toF = cardMap.get(edge.toCardId)
    if (!fromF || !toF) continue
    const start = getPortPoint(fromF, edge.fromSide)
    const end = getPortPoint(toF, edge.toSide)
    const { mid, c1, c2 } = buildCurvedEdgePath(start, end, edge.fromSide, edge.toSide)
    const pal = EXPORT_PALETTE[edge.color] ?? EXPORT_PALETTE.default

    ctx.beginPath()
    ctx.moveTo(start.x, start.y)
    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, end.x, end.y)
    ctx.strokeStyle = pal.edge
    ctx.lineWidth = 2
    ctx.stroke()

    // Arrowhead
    const angle = Math.atan2(end.y - c2.y, end.x - c2.x)
    const headLen = 10
    ctx.beginPath()
    ctx.moveTo(end.x, end.y)
    ctx.lineTo(end.x - headLen * Math.cos(angle - Math.PI / 6), end.y - headLen * Math.sin(angle - Math.PI / 6))
    ctx.lineTo(end.x - headLen * Math.cos(angle + Math.PI / 6), end.y - headLen * Math.sin(angle + Math.PI / 6))
    ctx.closePath()
    ctx.fillStyle = pal.edge
    ctx.fill()

    if (edge.label) {
      ctx.font = '600 11px Inter, system-ui, sans-serif'
      const tw = ctx.measureText(edge.label).width + 14
      drawRoundedRect(mid.x - tw / 2, mid.y - 11, tw, 22, 11)
      ctx.fillStyle = '#141824'
      ctx.fill()
      ctx.strokeStyle = pal.stroke
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.fillStyle = '#f3f4f6'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(edge.label, mid.x, mid.y)
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
    }
  }

  // 3. Cards & Note Embeds
  for (const c of cards.filter((x) => x.kind !== 'frame')) {
    const f = cardMap.get(c.id)!
    const pal = EXPORT_PALETTE[c.color] ?? EXPORT_PALETTE.default
    drawRoundedRect(f.x, f.y, f.width, f.height, 14)
    ctx.fillStyle = pal.fill
    ctx.fill()
    ctx.strokeStyle = pal.stroke
    ctx.lineWidth = 1.5
    ctx.stroke()

    const linkedNote = c.linkedNoteId ? notes.find((n) => n.id === c.linkedNoteId) : undefined
    const title = linkedNote ? linkedNote.title : c.title || 'Card'
    const body = linkedNote ? linkedNote.content : c.content

    ctx.fillStyle = '#f3f4f6'
    ctx.font = '600 14px Inter, system-ui, sans-serif'
    ctx.fillText(title.slice(0, 38), f.x + 14, f.y + 28)

    if (body) {
      ctx.fillStyle = '#9ca3af'
      ctx.font = '400 12px Inter, system-ui, sans-serif'
      const lines = body
        .replace(/[#*`~_]/g, '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, Math.max(2, Math.floor((f.height - 54) / 18)))
      lines.forEach((line, idx) => {
        ctx.fillText(line.slice(0, 44), f.x + 14, f.y + 52 + idx * 18)
      })
    }
  }

  return canvas.toDataURL('image/png')
}

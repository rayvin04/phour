import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  buildCurvedEdgePath,
  chooseBestSides,
  computeCanvasBounds,
  exportCanvasToJson,
  findCardsInsideFrame,
  getPortPoint,
} from '@/lib/canvas-geometry'
import type { CanvasCard, CanvasEdge, NoteItem } from '@/types/phour'
import { CanvasView } from '@/views/CanvasView'

const sampleNotes: NoteItem[] = [
  {
    id: 'n-1',
    title: 'Architecture Notes',
    fileName: 'Architecture Notes.md',
    excerpt: 'Local-first Rust + SQLite vault',
    content: '# Architecture\nLocal-first **Rust** + SQLite vault.',
    extension: 'md',
    folder: 'Engineering',
    filePath: 'C:\\Users\\Test\\Documents\\Phour\\Personal\\notes\\Architecture Notes.md',
    color: 'violet',
    pinned: true,
    isSticky: false,
    updatedAt: '2026-12-25T10:00:00Z',
  },
]

const sampleCards: CanvasCard[] = [
  {
    id: 'frame-1',
    kind: 'frame',
    title: 'Q1 Roadmap',
    content: '',
    color: 'violet',
    x: 24,
    y: 24,
    width: 600,
    height: 360,
    updatedAt: '2026-12-25T10:00:00Z',
  },
  {
    id: 'note-card-1',
    kind: 'note',
    title: 'Architecture Notes',
    content: '',
    color: 'violet',
    x: 72,
    y: 96,
    width: 288,
    height: 216,
    linkedNoteId: 'n-1',
    updatedAt: '2026-12-25T10:00:00Z',
  },
  {
    id: 'card-2',
    kind: 'card',
    title: 'Ship Canvas 2.0',
    content: 'Curved arrows, frames, minimap & export',
    color: 'emerald',
    x: 432,
    y: 120,
    width: 264,
    height: 192,
    updatedAt: '2026-12-25T10:00:00Z',
  },
]

const sampleEdges: CanvasEdge[] = [
  {
    id: 'edge-1',
    fromCardId: 'note-card-1',
    toCardId: 'card-2',
    fromSide: 'right',
    toSide: 'left',
    label: 'inspires',
    color: 'violet',
    updatedAt: '2026-12-25T10:00:00Z',
  },
]

describe('Spatial Canvas 2.0 geometry & rendering', () => {
  it('calculates port points, best sides, and curved Bézier paths accurately', () => {
    const a = { x: 0, y: 0, width: 200, height: 100 }
    const b = { x: 350, y: 20, width: 200, height: 100 }
    expect(chooseBestSides(a, b)).toEqual({ fromSide: 'right', toSide: 'left' })

    const start = getPortPoint(a, 'right')
    const end = getPortPoint(b, 'left')
    expect(start).toEqual({ x: 200, y: 50 })
    expect(end).toEqual({ x: 350, y: 70 })

    const curve = buildCurvedEdgePath(start, end, 'right', 'left')
    expect(curve.d.startsWith('M 200.0 50.0 C')).toBe(true)
    expect(curve.mid.x).toBeGreaterThan(200)
    expect(curve.mid.x).toBeLessThan(350)
  })

  it('detects cards inside a Group Frame and computes overall bounds', () => {
    const inside = findCardsInsideFrame(sampleCards[0], sampleCards, 'frame-1')
    expect(inside).toEqual(['note-card-1', 'card-2'])

    const bounds = computeCanvasBounds(sampleCards)
    expect(bounds).toEqual({ x: 24, y: 24, width: 672, height: 360 })
  })

  it('exports portable .canvas.json with nodes and edges', () => {
    const parsed = JSON.parse(exportCanvasToJson(sampleCards, sampleEdges))
    expect(parsed.format).toBe('phour-spatial-canvas')
    expect(parsed.nodes).toHaveLength(3)
    expect(parsed.edges).toHaveLength(1)
    expect(parsed.edges[0].label).toBe('inspires')
  })

  it('renders CanvasView cleanly with frames, live note embeds, curved arrows & minimap', () => {
    const html = renderToStaticMarkup(
      <CanvasView
        cards={sampleCards}
        edges={sampleEdges}
        notes={sampleNotes}
        onCardsChanged={async () => {}}
        onEdgesChanged={async () => {}}
        onOpenNote={() => {}}
      />,
    )
    expect(html).toContain('Q1 Roadmap')
    expect(html).toContain('Architecture Notes')
    expect(html).toContain('Local-first Rust + SQLite vault.')
    expect(html).toContain('inspires')
    expect(html).toContain('Embed note')
    expect(html).toContain('canvas-minimap')
  })
})

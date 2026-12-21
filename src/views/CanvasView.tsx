import { Grid3x3, Minus, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { phourApi } from '@/lib/phour-bridge'
import type { CanvasCard } from '@/types/phour'

interface CanvasViewProps {
  cards: CanvasCard[]
  onCardsChanged: () => Promise<void>
}

const GRID_SIZE = 24

const CARD_COLORS: { id: string; label: string; bg: string; border: string }[] = [
  { id: 'default', label: 'Slate', bg: 'var(--bg-surface)', border: 'var(--border-strong)' },
  { id: 'violet', label: 'Orchid', bg: 'rgba(113, 84, 216, 0.14)', border: 'rgba(161, 140, 191, 0.45)' },
  { id: 'amber', label: 'Amber', bg: 'rgba(245, 158, 11, 0.12)', border: 'rgba(245, 158, 11, 0.4)' },
  { id: 'emerald', label: 'Sage', bg: 'rgba(16, 185, 129, 0.12)', border: 'rgba(16, 185, 129, 0.38)' },
  { id: 'rose', label: 'Rose', bg: 'rgba(244, 63, 94, 0.12)', border: 'rgba(244, 63, 94, 0.38)' },
]

function maybeSnap(val: number, enabled: boolean): number {
  return enabled ? Math.round(val / GRID_SIZE) * GRID_SIZE : Math.round(val)
}

export function CanvasView({ cards, onCardsChanged }: CanvasViewProps) {
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [snapToGrid, setSnapToGrid] = useState(true)
  const [pendingDelete, setPendingDelete] = useState<CanvasCard | null>(null)
  const [draftFrames, setDraftFrames] = useState<
    Record<string, { x: number; y: number; width: number; height: number }>
  >({})
  const [draftEdits, setDraftEdits] = useState<Record<string, { title?: string; content?: string }>>({})
  const boardRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<
    | { kind: 'pan'; startX: number; startY: number; origX: number; origY: number }
    | {
        kind: 'card'
        cardId: string
        startX: number
        startY: number
        origX: number
        origY: number
        origW: number
        origH: number
      }
    | {
        kind: 'resize'
        cardId: string
        startX: number
        startY: number
        origX: number
        origY: number
        origW: number
        origH: number
      }
    | null
  >(null)

  const handleAddCardAt = async (worldX: number, worldY: number) => {
    await phourApi.createCanvasCard({
      title: 'Idea card',
      content: '',
      color: 'default',
      x: Math.max(GRID_SIZE, maybeSnap(worldX, snapToGrid)),
      y: Math.max(GRID_SIZE, maybeSnap(worldY, snapToGrid)),
      width: 264,
      height: 192,
    })
    await onCardsChanged()
  }

  const handleAddCard = async () => {
    const offset = (cards.length % 6) * GRID_SIZE
    const worldX = (-pan.x + 72 + offset) / zoom
    const worldY = (-pan.y + 72 + offset) / zoom
    await handleAddCardAt(worldX, worldY)
  }

  const handleDeleteCard = async (id: string) => {
    await phourApi.deleteCanvasCard(id)
    setDraftFrames((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    await onCardsChanged()
  }

  const handleColorChange = async (card: CanvasCard, color: string) => {
    await phourApi.updateCanvasCard({ id: card.id, color })
    await onCardsChanged()
  }

  const flushCardEdit = async (card: CanvasCard) => {
    const draft = draftEdits[card.id]
    if (!draft) return
    const nextTitle = draft.title !== undefined ? draft.title : card.title
    const nextContent = draft.content !== undefined ? draft.content : card.content
    if (nextTitle === card.title && nextContent === card.content) return
    await phourApi.updateCanvasCard({
      id: card.id,
      title: nextTitle,
      content: nextContent,
    })
    setDraftEdits((prev) => {
      const copy = { ...prev }
      delete copy[card.id]
      return copy
    })
    await onCardsChanged()
  }

  const onBoardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.canvasBg) return
    dragRef.current = {
      kind: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onBoardDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.canvasBg) return
    const rect = boardRef.current?.getBoundingClientRect()
    if (!rect) return
    const worldX = (e.clientX - rect.left - pan.x) / zoom - 120
    const worldY = (e.clientY - rect.top - pan.y) / zoom - 60
    void handleAddCardAt(worldX, worldY)
  }

  const onBoardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    if (drag.kind === 'pan') {
      setPan({ x: drag.origX + dx, y: drag.origY + dy })
    } else if (drag.kind === 'card') {
      setDraftFrames((prev) => ({
        ...prev,
        [drag.cardId]: {
          x: Math.round(drag.origX + dx / zoom),
          y: Math.round(drag.origY + dy / zoom),
          width: drag.origW,
          height: drag.origH,
        },
      }))
    } else if (drag.kind === 'resize') {
      setDraftFrames((prev) => ({
        ...prev,
        [drag.cardId]: {
          x: drag.origX,
          y: drag.origY,
          width: Math.max(200, Math.round(drag.origW + dx / zoom)),
          height: Math.max(140, Math.round(drag.origH + dy / zoom)),
        },
      }))
    }
  }

  const onBoardPointerUp = async () => {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag || drag.kind === 'pan') return
    const frame = draftFrames[drag.cardId]
    if (!frame) return
    const snapped = {
      x: maybeSnap(frame.x, snapToGrid),
      y: maybeSnap(frame.y, snapToGrid),
      width: Math.max(200, maybeSnap(frame.width, snapToGrid)),
      height: Math.max(140, maybeSnap(frame.height, snapToGrid)),
    }
    setDraftFrames((prev) => ({ ...prev, [drag.cardId]: snapped }))
    await phourApi.updateCanvasCard({
      id: drag.cardId,
      x: snapped.x,
      y: snapped.y,
      width: snapped.width,
      height: snapped.height,
    })
    await onCardsChanged()
  }

  const onBoardWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      const delta = e.deltaY < 0 ? 0.1 : -0.1
      setZoom((z) => Math.max(0.6, Math.min(1.5, Number((z + delta).toFixed(2)))))
    }
  }

  const resetView = () => {
    setPan({ x: 0, y: 0 })
    setZoom(1)
  }

  return (
    <div className="workspace-inner" style={{ maxWidth: '100%' }}>
      <div
        className="card"
        style={{
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h1 className="pixel-heading" style={{ fontSize: 13 }}>Canvas</h1>
          <span className="pill">
            {cards.length} {cards.length === 1 ? 'card' : 'cards'} · double-click board to add
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setSnapToGrid((s) => !s)}
            title="Snap cards to 24px grid"
            style={
              snapToGrid
                ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)', color: 'var(--text-primary)' }
                : undefined
            }
          >
            <Grid3x3 size={13} />
            <span>Snap</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(2))))}
            aria-label="Zoom out"
          >
            <Minus size={13} />
          </button>
          <span className="mono" style={{ fontSize: 12, minWidth: 44, textAlign: 'center', color: 'var(--text-secondary)' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
            aria-label="Zoom in"
          >
            <Plus size={13} />
          </button>
          <button type="button" className="btn btn-sm" onClick={resetView} title="Reset view">
            <RotateCcw size={13} />
            <span>Reset</span>
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleAddCard()}>
            <Plus size={14} />
            <span>Add card</span>
          </button>
        </div>
      </div>

      <div
        ref={boardRef}
        className="canvas-board"
        data-canvas-bg="true"
        onPointerDown={onBoardPointerDown}
        onPointerMove={onBoardPointerMove}
        onPointerUp={() => void onBoardPointerUp()}
        onPointerCancel={() => {
          dragRef.current = null
        }}
        onDoubleClick={onBoardDoubleClick}
        onWheel={onBoardWheel}
        style={{
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        }}
      >
        <div
          data-canvas-bg="true"
          style={{
            position: 'absolute',
            inset: 0,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
        >
          {cards.map((card) => {
            const frame = draftFrames[card.id] ?? {
              x: card.x,
              y: card.y,
              width: card.width || 264,
              height: card.height || 192,
            }
            const colorCfg = CARD_COLORS.find((c) => c.id === card.color) ?? CARD_COLORS[0]
            const edit = draftEdits[card.id]
            const titleVal = edit?.title !== undefined ? edit.title : card.title
            const contentVal = edit?.content !== undefined ? edit.content : card.content

            return (
              <div
                key={card.id}
                className="canvas-card"
                style={{
                  left: frame.x,
                  top: frame.y,
                  width: frame.width,
                  height: frame.height,
                  background: colorCfg.bg,
                  borderColor: colorCfg.border,
                }}
              >
                <div
                  className="canvas-card-head"
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return
                    e.stopPropagation()
                    dragRef.current = {
                      kind: 'card',
                      cardId: card.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: frame.x,
                      origY: frame.y,
                      origW: frame.width,
                      origH: frame.height,
                    }
                    boardRef.current?.setPointerCapture(e.pointerId)
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    {CARD_COLORS.map((swatch) => (
                      <button
                        key={swatch.id}
                        type="button"
                        title={swatch.label}
                        aria-label={`Set card color ${swatch.label}`}
                        onClick={() => void handleColorChange(card, swatch.id)}
                        style={{
                          width: 11,
                          height: 11,
                          borderRadius: 99,
                          padding: 0,
                          border:
                            card.color === swatch.id
                              ? '1.5px solid var(--text-primary)'
                              : '1px solid var(--border-strong)',
                          background: swatch.id === 'default' ? 'var(--bg-elevated)' : swatch.border,
                          cursor: 'pointer',
                        }}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    className="win-btn"
                    style={{ width: 22, height: 22, borderRadius: 6 }}
                    aria-label="Delete card"
                    onClick={() => setPendingDelete(card)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>

                <input
                  className="canvas-card-title"
                  value={titleVal}
                  placeholder="Card title"
                  onChange={(e) =>
                    setDraftEdits((prev) => ({
                      ...prev,
                      [card.id]: { ...prev[card.id], title: e.target.value },
                    }))
                  }
                  onBlur={() => void flushCardEdit(card)}
                />
                <textarea
                  className="canvas-card-body"
                  value={contentVal}
                  placeholder="Write thoughts, links, or quick sketches..."
                  onChange={(e) =>
                    setDraftEdits((prev) => ({
                      ...prev,
                      [card.id]: { ...prev[card.id], content: e.target.value },
                    }))
                  }
                  onBlur={() => void flushCardEdit(card)}
                />

                {/* Bottom-right resize grip */}
                <div
                  role="presentation"
                  title="Drag to resize card"
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    dragRef.current = {
                      kind: 'resize',
                      cardId: card.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: frame.x,
                      origY: frame.y,
                      origW: frame.width,
                      origH: frame.height,
                    }
                    boardRef.current?.setPointerCapture(e.pointerId)
                  }}
                  style={{
                    position: 'absolute',
                    right: 2,
                    bottom: 2,
                    width: 14,
                    height: 14,
                    cursor: 'nwse-resize',
                    borderRadius: 3,
                    background:
                      'linear-gradient(135deg, transparent 50%, var(--border-strong) 50%, var(--border-strong) 68%, transparent 68%, transparent 78%, var(--border-strong) 78%)',
                    opacity: 0.75,
                  }}
                />
              </div>
            )
          })}
        </div>

        {cards.length === 0 && (
          <div
            data-canvas-bg="true"
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12,
              textAlign: 'center',
              padding: 24,
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
              Your offline spatial canvas
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', maxWidth: 360, textWrap: 'pretty' }}>
              Double-click anywhere on the grid to drop a card, drag corners to resize, pan by dragging empty space, or hold Ctrl + scroll to zoom.
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleAddCard()}>
              <Plus size={14} />
              <span>Add your first card</span>
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={`Delete card "${pendingDelete?.title || 'Untitled card'}"?`}
        description="This removes the card from your local spatial canvas."
        confirmLabel="Delete card"
        danger
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return
          const id = pendingDelete.id
          setPendingDelete(null)
          await handleDeleteCard(id)
        }}
      />
    </div>
  )
}

import { Minus, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { phourApi } from '@/lib/phour-bridge'
import type { CanvasCard } from '@/types/phour'

interface CanvasViewProps {
  cards: CanvasCard[]
  onCardsChanged: () => Promise<void>
}

const CARD_COLORS: { id: string; label: string; bg: string; border: string }[] = [
  { id: 'default', label: 'Slate', bg: 'var(--bg-surface)', border: 'var(--border-strong)' },
  { id: 'violet', label: 'Orchid', bg: 'rgba(113, 84, 216, 0.14)', border: 'rgba(161, 140, 191, 0.45)' },
  { id: 'amber', label: 'Amber', bg: 'rgba(245, 158, 11, 0.12)', border: 'rgba(245, 158, 11, 0.4)' },
  { id: 'emerald', label: 'Sage', bg: 'rgba(16, 185, 129, 0.12)', border: 'rgba(16, 185, 129, 0.38)' },
  { id: 'rose', label: 'Rose', bg: 'rgba(244, 63, 94, 0.12)', border: 'rgba(244, 63, 94, 0.38)' },
]

export function CanvasView({ cards, onCardsChanged }: CanvasViewProps) {
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [draftPositions, setDraftPositions] = useState<Record<string, { x: number; y: number }>>({})
  const [draftEdits, setDraftEdits] = useState<Record<string, { title?: string; content?: string }>>({})
  const boardRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<
    | { kind: 'pan'; startX: number; startY: number; origX: number; origY: number }
    | { kind: 'card'; cardId: string; startX: number; startY: number; origX: number; origY: number }
    | null
  >(null)

  const handleAddCard = async () => {
    const offset = (cards.length % 6) * 28
    const worldX = Math.round((-pan.x + 80 + offset) / zoom)
    const worldY = Math.round((-pan.y + 80 + offset) / zoom)
    await phourApi.createCanvasCard({
      title: 'Idea card',
      content: '',
      color: 'default',
      x: Math.max(20, worldX),
      y: Math.max(20, worldY),
    })
    await onCardsChanged()
  }

  const handleDeleteCard = async (id: string) => {
    await phourApi.deleteCanvasCard(id)
    setDraftPositions((prev) => {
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

  const onBoardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    if (drag.kind === 'pan') {
      setPan({ x: drag.origX + dx, y: drag.origY + dy })
    } else {
      const nextX = drag.origX + dx / zoom
      const nextY = drag.origY + dy / zoom
      setDraftPositions((prev) => ({
        ...prev,
        [drag.cardId]: { x: Math.round(nextX), y: Math.round(nextY) },
      }))
    }
  }

  const onBoardPointerUp = async () => {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag || drag.kind !== 'card') return
    const pos = draftPositions[drag.cardId]
    if (!pos) return
    await phourApi.updateCanvasCard({ id: drag.cardId, x: pos.x, y: pos.y })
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
      <div className="card" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h1 className="pixel-heading" style={{ fontSize: 13 }}>Canvas</h1>
          <span className="pill">{cards.length} {cards.length === 1 ? 'card' : 'cards'} · saved locally</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
            const pos = draftPositions[card.id] ?? { x: card.x, y: card.y }
            const colorCfg = CARD_COLORS.find((c) => c.id === card.color) ?? CARD_COLORS[0]
            const edit = draftEdits[card.id]
            const titleVal = edit?.title !== undefined ? edit.title : card.title
            const contentVal = edit?.content !== undefined ? edit.content : card.content

            return (
              <div
                key={card.id}
                className="canvas-card"
                style={{
                  left: pos.x,
                  top: pos.y,
                  width: card.width || 260,
                  minHeight: card.height || 170,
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
                      origX: pos.x,
                      origY: pos.y,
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
                    onClick={() => void handleDeleteCard(card.id)}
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
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', maxWidth: 340 }}>
              Drag cards anywhere to map ideas, projects, and notes. Drag the background to pan or hold Ctrl + scroll to zoom.
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleAddCard()}>
              <Plus size={14} />
              <span>Add your first card</span>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

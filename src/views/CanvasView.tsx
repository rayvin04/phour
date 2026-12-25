import { Grid3x3, ImagePlus, Minus, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { isTauriRuntime, phourApi } from '@/lib/phour-bridge'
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
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({})
  const [dragOverBoard, setDragOverBoard] = useState(false)
  const boardRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const loadedPathsRef = useRef<Set<string>>(new Set())
  const draftEditsRef = useRef(draftEdits)
  const cardsRef = useRef(cards)
  draftEditsRef.current = draftEdits
  cardsRef.current = cards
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

  // Flush any unsaved inline card title/body edits when switching away from Canvas
  useEffect(() => {
    return () => {
      const pending = draftEditsRef.current
      for (const [id, draft] of Object.entries(pending)) {
        const card = cardsRef.current.find((c) => c.id === id)
        if (!card) continue
        const nextTitle = draft.title !== undefined ? draft.title : card.title
        const nextContent = draft.content !== undefined ? draft.content : card.content
        if (nextTitle !== card.title || nextContent !== card.content) {
          void phourApi.updateCanvasCard({ id, title: nextTitle, content: nextContent })
        }
      }
    }
  }, [])

  // Load local image previews for canvas image cards without re-running on state updates
  useEffect(() => {
    let cancelled = false
    for (const card of cards) {
      const path = card.imagePath
      if (!path || loadedPathsRef.current.has(path)) continue
      loadedPathsRef.current.add(path)
      if (path.startsWith('data:')) {
        setImageUrls((prev) => (prev[path] === path ? prev : { ...prev, [path]: path }))
        continue
      }
      void phourApi
        .readFileDataUrl(path)
        .then((url) => {
          if (!cancelled) {
            setImageUrls((prev) => ({ ...prev, [path]: url }))
          }
        })
        .catch(() => {
          loadedPathsRef.current.delete(path)
        })
    }
    return () => {
      cancelled = true
    }
  }, [cards])

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result ?? ''))
      reader.onerror = () => reject(new Error('Failed reading image file'))
      reader.readAsDataURL(file)
    })

  const createImageCardFromDataUrl = useCallback(
    async (dataUrl: string, title = 'Image', worldPos?: { x: number; y: number }) => {
      const offset = (cards.length % 6) * GRID_SIZE
      const worldX = worldPos ? worldPos.x : (-pan.x + 96 + offset) / zoom
      const worldY = worldPos ? worldPos.y : (-pan.y + 96 + offset) / zoom
      await phourApi.createCanvasCard({
        title,
        content: '',
        color: 'default',
        x: Math.max(GRID_SIZE, maybeSnap(worldX, snapToGrid)),
        y: Math.max(GRID_SIZE, maybeSnap(worldY, snapToGrid)),
        width: 312,
        height: 264,
        imageDataUrl: dataUrl,
      })
      await onCardsChanged()
    },
    [cards.length, onCardsChanged, pan.x, pan.y, snapToGrid, zoom],
  )

  const handleAddImage = async () => {
    if (isTauriRuntime()) {
      const picked = await phourApi.pickImageDialog()
      if (!picked) return
      const name = picked.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || 'Image'
      const offset = (cards.length % 6) * GRID_SIZE
      const worldX = (-pan.x + 96 + offset) / zoom
      const worldY = (-pan.y + 96 + offset) / zoom
      await phourApi.createCanvasCard({
        title: name,
        content: '',
        color: 'default',
        x: Math.max(GRID_SIZE, maybeSnap(worldX, snapToGrid)),
        y: Math.max(GRID_SIZE, maybeSnap(worldY, snapToGrid)),
        width: 312,
        height: 264,
        sourceImagePath: picked,
      })
      await onCardsChanged()
    } else {
      fileInputRef.current?.click()
    }
  }

  // Paste screenshots or images directly onto the canvas with Ctrl+V
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      const items = e.clipboardData?.items
      if (!items) return
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (!file) continue
          e.preventDefault()
          void readFileAsDataUrl(file).then((url) =>
            createImageCardFromDataUrl(url, file.name ? file.name.replace(/\.[^.]+$/, '') : 'Pasted image'),
          )
          break
        }
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [createImageCardFromDataUrl])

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
          <button type="button" className="btn btn-sm" onClick={() => void handleAddImage()}>
            <ImagePlus size={14} />
            <span>Add image</span>
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleAddCard()}>
            <Plus size={14} />
            <span>Add card</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              void readFileAsDataUrl(file).then((url) =>
                createImageCardFromDataUrl(url, file.name.replace(/\.[^.]+$/, '') || 'Image'),
              )
            }}
          />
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
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault()
            setDragOverBoard(true)
          }
        }}
        onDragLeave={() => setDragOverBoard(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOverBoard(false)
          const rect = boardRef.current?.getBoundingClientRect()
          const dropWorld = rect
            ? {
                x: (e.clientX - rect.left - pan.x) / zoom - 140,
                y: (e.clientY - rect.top - pan.y) / zoom - 110,
              }
            : undefined
          const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'))
          for (const file of files) {
            void readFileAsDataUrl(file).then((url) =>
              createImageCardFromDataUrl(url, file.name.replace(/\.[^.]+$/, '') || 'Image', dropWorld),
            )
          }
        }}
        style={{
          backgroundPosition: `${pan.x}px ${pan.y}px`,
          outline: dragOverBoard ? '2px dashed var(--accent)' : undefined,
          outlineOffset: dragOverBoard ? -6 : undefined,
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
                  placeholder={card.imagePath ? 'Image caption' : 'Card title'}
                  onChange={(e) =>
                    setDraftEdits((prev) => ({
                      ...prev,
                      [card.id]: { ...prev[card.id], title: e.target.value },
                    }))
                  }
                  onBlur={() => void flushCardEdit(card)}
                />
                {card.imagePath ? (
                  <div
                    style={{
                      flex: 1,
                      minHeight: 0,
                      borderRadius: 8,
                      overflow: 'hidden',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {imageUrls[card.imagePath] ? (
                      <img
                        src={imageUrls[card.imagePath]}
                        alt={titleVal || 'Canvas image'}
                        draggable={false}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'contain',
                          display: 'block',
                          userSelect: 'none',
                        }}
                      />
                    ) : (
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Loading image...</span>
                    )}
                  </div>
                ) : (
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
                )}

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
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', maxWidth: 380, textWrap: 'pretty' }}>
              Double-click anywhere on the grid to drop a card, paste (`Ctrl+V`) or drag images onto the board, drag corners to resize, or hold Ctrl + scroll to zoom.
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => void handleAddImage()}>
                <ImagePlus size={14} />
                <span>Add image</span>
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleAddCard()}>
                <Plus size={14} />
                <span>Add your first card</span>
              </button>
            </div>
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

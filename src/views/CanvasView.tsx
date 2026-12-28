import {
  ArrowUpRight,
  Download,
  FileJson,
  FileText,
  Frame,
  Grid3x3,
  Image as ImageIcon,
  ImagePlus,
  Link2,
  Maximize2,
  Minus,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import {
  buildCurvedEdgePath,
  chooseBestSides,
  computeCanvasBounds,
  exportCanvasToJson,
  findCardsInsideFrame,
  getPortPoint,
  type RectFrame,
  renderCanvasToPngDataUrl,
} from '@/lib/canvas-geometry'
import { isTauriRuntime, phourApi } from '@/lib/phour-bridge'
import type { CanvasCard, CanvasEdge, CanvasEdgeSide, NoteItem } from '@/types/phour'

interface CanvasViewProps {
  cards: CanvasCard[]
  edges: CanvasEdge[]
  notes: NoteItem[]
  onCardsChanged: () => Promise<void>
  onEdgesChanged: () => Promise<void>
  onOpenNote?: (noteId: string) => void
}

const GRID_SIZE = 24
const PORTS: CanvasEdgeSide[] = ['top', 'right', 'bottom', 'left']

const CARD_COLORS: { id: string; label: string; bg: string; frameBg: string; border: string; edge: string }[] = [
  {
    id: 'default',
    label: 'Slate',
    bg: 'var(--bg-surface)',
    frameBg: 'rgba(148, 163, 184, 0.06)',
    border: 'var(--border-strong)',
    edge: '#94a3b8',
  },
  {
    id: 'violet',
    label: 'Orchid',
    bg: 'rgba(113, 84, 216, 0.14)',
    frameBg: 'rgba(113, 84, 216, 0.08)',
    border: 'rgba(161, 140, 191, 0.5)',
    edge: '#a78bfa',
  },
  {
    id: 'amber',
    label: 'Amber',
    bg: 'rgba(245, 158, 11, 0.12)',
    frameBg: 'rgba(245, 158, 11, 0.07)',
    border: 'rgba(245, 158, 11, 0.44)',
    edge: '#fbbf24',
  },
  {
    id: 'emerald',
    label: 'Sage',
    bg: 'rgba(16, 185, 129, 0.12)',
    frameBg: 'rgba(16, 185, 129, 0.07)',
    border: 'rgba(16, 185, 129, 0.42)',
    edge: '#34d399',
  },
  {
    id: 'rose',
    label: 'Rose',
    bg: 'rgba(244, 63, 94, 0.12)',
    frameBg: 'rgba(244, 63, 94, 0.07)',
    border: 'rgba(244, 63, 94, 0.42)',
    edge: '#fb7185',
  },
]

function maybeSnap(val: number, enabled: boolean): number {
  return enabled ? Math.round(val / GRID_SIZE) * GRID_SIZE : Math.round(val)
}

function cleanNotePreview(md: string): string {
  return md
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\+\+(.+?)\+\+/g, '$1')
    .replace(/==(.+?)==/g, '$1')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .trim()
}

export function CanvasView({
  cards,
  edges,
  notes,
  onCardsChanged,
  onEdgesChanged,
  onOpenNote,
}: CanvasViewProps) {
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [snapToGrid, setSnapToGrid] = useState(true)
  const [pendingDelete, setPendingDelete] = useState<CanvasCard | null>(null)
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([])
  const [undoStack, setUndoStack] = useState<{ id: string; prev: RectFrame; next: RectFrame }[][]>([])
  const [redoStack, setRedoStack] = useState<{ id: string; prev: RectFrame; next: RectFrame }[][]>([])
  const [edgeLabelDraft, setEdgeLabelDraft] = useState('')
  const [notePickerOpen, setNotePickerOpen] = useState(false)
  const [notePickerQuery, setNotePickerQuery] = useState('')
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [draftFrames, setDraftFrames] = useState<Record<string, RectFrame>>({})
  const [draftEdits, setDraftEdits] = useState<Record<string, { title?: string; content?: string }>>({})
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({})
  const [dragOverBoard, setDragOverBoard] = useState(false)
  const [connecting, setConnecting] = useState<{
    fromCardId: string
    fromSide: CanvasEdgeSide
    cursorWorld: { x: number; y: number }
    hoverCardId: string | null
  } | null>(null)

  const boardRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const loadedPathsRef = useRef<Set<string>>(new Set())
  const draftEditsRef = useRef(draftEdits)
  const cardsRef = useRef(cards)
  const connectingRef = useRef(connecting)
  draftEditsRef.current = draftEdits
  cardsRef.current = cards
  connectingRef.current = connecting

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
        groupedChildren: { id: string; origX: number; origY: number; origW: number; origH: number }[]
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

  const selectedEdge = useMemo(
    () => edges.find((e) => e.id === selectedEdgeId) ?? null,
    [edges, selectedEdgeId],
  )

  useEffect(() => {
    setEdgeLabelDraft(selectedEdge?.label ?? '')
  }, [selectedEdge?.id, selectedEdge?.label])

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return
    const batch = undoStack[undoStack.length - 1]
    setUndoStack((s) => s.slice(0, -1))
    setRedoStack((r) => [...r.slice(-19), batch])
    void Promise.all(
      batch.map((item) =>
        phourApi.updateCanvasCard({
          id: item.id,
          x: item.prev.x,
          y: item.prev.y,
          width: item.prev.width,
          height: item.prev.height,
        }),
      ),
    ).then(() => {
      setDraftFrames((prev) => {
        const next = { ...prev }
        for (const item of batch) next[item.id] = item.prev
        return next
      })
      return onCardsChanged()
    })
  }, [undoStack, onCardsChanged])

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return
    const batch = redoStack[redoStack.length - 1]
    setRedoStack((r) => r.slice(0, -1))
    setUndoStack((s) => [...s.slice(-19), batch])
    void Promise.all(
      batch.map((item) =>
        phourApi.updateCanvasCard({
          id: item.id,
          x: item.next.x,
          y: item.next.y,
          width: item.next.width,
          height: item.next.height,
        }),
      ),
    ).then(() => {
      setDraftFrames((prev) => {
        const next = { ...prev }
        for (const item of batch) next[item.id] = item.next
        return next
      })
      return onCardsChanged()
    })
  }, [redoStack, onCardsChanged])

  // Keyboard delete for selected edge, Undo/Redo, & Escape to dismiss popovers
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName
      if (e.key === 'Escape') {
        setSelectedEdgeId(null)
        setSelectedCardIds([])
        setNotePickerOpen(false)
        setExportMenuOpen(false)
        setConnecting(null)
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        if (undoStack.length > 0) {
          e.preventDefault()
          handleUndo()
        }
        return
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z')) &&
        tag !== 'INPUT' &&
        tag !== 'TEXTAREA'
      ) {
        if (redoStack.length > 0) {
          e.preventDefault()
          handleRedo()
        }
        return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedEdgeId && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        e.preventDefault()
        void phourApi.deleteCanvasEdge(selectedEdgeId).then(() => {
          setSelectedEdgeId(null)
          return onEdgesChanged()
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedEdgeId, undoStack.length, redoStack.length, handleUndo, handleRedo, onEdgesChanged])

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

  // Load local image previews for canvas image cards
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

  const getFrame = useCallback(
    (card: CanvasCard): RectFrame =>
      draftFrames[card.id] ?? {
        x: card.x,
        y: card.y,
        width: card.width || (card.kind === 'frame' ? 528 : 264),
        height: card.height || (card.kind === 'frame' ? 360 : 192),
      },
    [draftFrames],
  )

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
        kind: 'image',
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
        kind: 'image',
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
      kind: 'card',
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

  const handleAddFrame = async () => {
    const offset = (cards.length % 4) * GRID_SIZE
    const worldX = (-pan.x + 48 + offset) / zoom
    const worldY = (-pan.y + 48 + offset) / zoom
    await phourApi.createCanvasCard({
      kind: 'frame',
      title: 'Group Frame',
      content: '',
      color: 'violet',
      x: Math.max(GRID_SIZE, maybeSnap(worldX, snapToGrid)),
      y: Math.max(GRID_SIZE, maybeSnap(worldY, snapToGrid)),
      width: 528,
      height: 360,
    })
    await onCardsChanged()
  }

  const handleEmbedNote = async (note: NoteItem) => {
    const offset = (cards.length % 6) * GRID_SIZE
    const worldX = (-pan.x + 120 + offset) / zoom
    const worldY = (-pan.y + 96 + offset) / zoom
    await phourApi.createCanvasCard({
      kind: 'note',
      title: note.title,
      content: '',
      color: 'violet',
      x: Math.max(GRID_SIZE, maybeSnap(worldX, snapToGrid)),
      y: Math.max(GRID_SIZE, maybeSnap(worldY, snapToGrid)),
      width: 312,
      height: 240,
      linkedNoteId: note.id,
    })
    setNotePickerOpen(false)
    setNotePickerQuery('')
    await onCardsChanged()
  }

  const handleDeleteCard = async (id: string) => {
    await phourApi.deleteCanvasCard(id)
    setDraftFrames((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    await Promise.all([onCardsChanged(), onEdgesChanged()])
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

  const clientToWorld = (clientX: number, clientY: number) => {
    const rect = boardRef.current?.getBoundingClientRect()
    if (!rect) return { x: 0, y: 0 }
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    }
  }

  const onBoardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.canvasBg) return
    setSelectedEdgeId(null)
    setExportMenuOpen(false)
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
    const world = clientToWorld(e.clientX, e.clientY)
    void handleAddCardAt(world.x - 120, world.y - 60)
  }

  const onBoardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (connectingRef.current) {
      const world = clientToWorld(e.clientX, e.clientY)
      const hit = cards.find((c) => {
        if (c.id === connectingRef.current?.fromCardId) return false
        const f = getFrame(c)
        return world.x >= f.x && world.x <= f.x + f.width && world.y >= f.y && world.y <= f.y + f.height
      })
      setConnecting((prev) =>
        prev ? { ...prev, cursorWorld: world, hoverCardId: hit?.id ?? null } : null,
      )
      return
    }

    const drag = dragRef.current
    if (!drag) return
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    if (drag.kind === 'pan') {
      setPan({ x: drag.origX + dx, y: drag.origY + dy })
    } else if (drag.kind === 'card') {
      const wx = Math.round(dx / zoom)
      const wy = Math.round(dy / zoom)
      setDraftFrames((prev) => {
        const next: Record<string, RectFrame> = {
          ...prev,
          [drag.cardId]: {
            x: drag.origX + wx,
            y: drag.origY + wy,
            width: drag.origW,
            height: drag.origH,
          },
        }
        for (const child of drag.groupedChildren) {
          next[child.id] = {
            x: child.origX + wx,
            y: child.origY + wy,
            width: child.origW,
            height: child.origH,
          }
        }
        return next
      })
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
    if (connectingRef.current) {
      const conn = connectingRef.current
      setConnecting(null)
      if (conn.hoverCardId && conn.hoverCardId !== conn.fromCardId) {
        const fromCard = cards.find((c) => c.id === conn.fromCardId)
        const toCard = cards.find((c) => c.id === conn.hoverCardId)
        if (fromCard && toCard) {
          const best = chooseBestSides(getFrame(fromCard), getFrame(toCard))
          const created = await phourApi.createCanvasEdge({
            fromCardId: conn.fromCardId,
            toCardId: conn.hoverCardId,
            fromSide: conn.fromSide,
            toSide: best.toSide,
            color: fromCard.color || 'default',
          })
          setSelectedEdgeId(created.id)
          await onEdgesChanged()
        }
      }
      return
    }

    const drag = dragRef.current
    dragRef.current = null
    if (!drag || drag.kind === 'pan') return

    const frame = draftFrames[drag.cardId]
    if (!frame) return
    const snapped: RectFrame = {
      x: maybeSnap(frame.x, snapToGrid),
      y: maybeSnap(frame.y, snapToGrid),
      width: Math.max(200, maybeSnap(frame.width, snapToGrid)),
      height: Math.max(140, maybeSnap(frame.height, snapToGrid)),
    }

    const updates: Promise<unknown>[] = [
      phourApi.updateCanvasCard({
        id: drag.cardId,
        x: snapped.x,
        y: snapped.y,
        width: snapped.width,
        height: snapped.height,
      }),
    ]

    const nextDrafts: Record<string, RectFrame> = { [drag.cardId]: snapped }
    const historyBatch: { id: string; prev: RectFrame; next: RectFrame }[] = [
      {
        id: drag.cardId,
        prev: { x: drag.origX, y: drag.origY, width: drag.origW, height: drag.origH },
        next: snapped,
      },
    ]
    if (drag.kind === 'card' && drag.groupedChildren.length > 0) {
      for (const child of drag.groupedChildren) {
        const cf = draftFrames[child.id]
        if (!cf) continue
        const childSnapped: RectFrame = {
          x: maybeSnap(cf.x, snapToGrid),
          y: maybeSnap(cf.y, snapToGrid),
          width: child.origW,
          height: child.origH,
        }
        nextDrafts[child.id] = childSnapped
        historyBatch.push({
          id: child.id,
          prev: { x: child.origX, y: child.origY, width: child.origW, height: child.origH },
          next: childSnapped,
        })
        updates.push(
          phourApi.updateCanvasCard({
            id: child.id,
            x: childSnapped.x,
            y: childSnapped.y,
          }),
        )
      }
    }

    setUndoStack((s) => [...s.slice(-19), historyBatch])
    setRedoStack([])
    setDraftFrames((prev) => ({ ...prev, ...nextDrafts }))
    await Promise.all(updates)
    await onCardsChanged()
  }

  const onBoardWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      const delta = e.deltaY < 0 ? 0.1 : -0.1
      setZoom((z) => Math.max(0.45, Math.min(1.6, Number((z + delta).toFixed(2)))))
    }
  }

  const fitToContent = () => {
    const bounds = computeCanvasBounds(cards)
    const rect = boardRef.current?.getBoundingClientRect()
    if (!bounds || !rect) {
      setPan({ x: 0, y: 0 })
      setZoom(1)
      return
    }
    const pad = 64
    const nextZoom = Math.max(
      0.5,
      Math.min(1.2, Math.min((rect.width - pad * 2) / bounds.width, (rect.height - pad * 2) / bounds.height)),
    )
    const roundedZoom = Number(nextZoom.toFixed(2))
    const cx = bounds.x + bounds.width / 2
    const cy = bounds.y + bounds.height / 2
    setZoom(roundedZoom)
    setPan({
      x: Math.round(rect.width / 2 - cx * roundedZoom),
      y: Math.round(rect.height / 2 - cy * roundedZoom),
    })
  }

  const resetView = () => {
    setPan({ x: 0, y: 0 })
    setZoom(1)
  }

  const triggerDownload = (href: string, filename: string) => {
    const a = document.createElement('a')
    a.href = href
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const handleExportJson = () => {
    const json = exportCanvasToJson(cards, edges)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    triggerDownload(url, `phour-canvas-${new Date().toISOString().slice(0, 10)}.canvas.json`)
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setExportMenuOpen(false)
  }

  const handleExportPng = () => {
    const url = renderCanvasToPngDataUrl(cards, edges, notes)
    if (url) {
      triggerDownload(url, `phour-canvas-${new Date().toISOString().slice(0, 10)}.png`)
    }
    setExportMenuOpen(false)
  }

  const saveSelectedEdgeLabel = async () => {
    if (!selectedEdge) return
    await phourApi.updateCanvasEdge({ id: selectedEdge.id, label: edgeLabelDraft })
    await onEdgesChanged()
  }

  // Render frames first (underneath), then regular/image/note cards on top
  const sortedCards = useMemo(() => {
    const frames = cards.filter((c) => c.kind === 'frame')
    const regular = cards.filter((c) => c.kind !== 'frame')
    return [...frames, ...regular]
  }, [cards])

  const filteredNotes = useMemo(() => {
    const q = notePickerQuery.trim().toLowerCase()
    if (!q) return notes
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.folder.toLowerCase().includes(q) ||
        n.excerpt.toLowerCase().includes(q),
    )
  }, [notes, notePickerQuery])

  // Minimap metrics
  const minimapBounds = useMemo(() => {
    const b = computeCanvasBounds(cards)
    if (!b) return { x: 0, y: 0, width: 1200, height: 800 }
    return {
      x: b.x - 160,
      y: b.y - 160,
      width: Math.max(900, b.width + 320),
      height: Math.max(600, b.height + 320),
    }
  }, [cards])

  return (
    <div className="workspace-inner" style={{ maxWidth: '100%' }}>
      {/* Spatial Canvas 2.0 Toolbar */}
      <div
        className="card"
        style={{
          padding: '10px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h1 className="pixel-heading" style={{ fontSize: 13 }}>Canvas</h1>
          <span className="pill" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {cards.length} {cards.length === 1 ? 'node' : 'nodes'} · {edges.length}{' '}
            {edges.length === 1 ? 'arrow' : 'arrows'}
          </span>
          {selectedCardIds.length > 0 && (
            <span
              className="pill"
              style={{
                borderColor: 'var(--accent)',
                background: 'var(--accent-soft)',
                color: 'var(--text-primary)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {selectedCardIds.length} selected
            </span>
          )}
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Hover any card edge to drag a connector arrow · Shift+Click to multi-select
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '0 7px' }}
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="Undo move/resize (Ctrl+Z)"
            aria-label="Undo canvas action"
          >
            <Undo2 size={13} />
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '0 7px' }}
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            title="Redo move/resize (Ctrl+Y)"
            aria-label="Redo canvas action"
          >
            <Redo2 size={13} />
          </button>

          <span style={{ width: 1, height: 18, background: 'var(--border-subtle)', margin: '0 2px' }} />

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
            style={{ padding: '0 7px' }}
            onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.1).toFixed(2))))}
            aria-label="Zoom out"
          >
            <Minus size={13} />
          </button>
          <span className="mono" style={{ fontSize: 11.5, minWidth: 40, textAlign: 'center', color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '0 7px' }}
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))}
            aria-label="Zoom in"
          >
            <Plus size={13} />
          </button>
          <button type="button" className="btn btn-sm" onClick={fitToContent} title="Fit all cards into view">
            <Maximize2 size={12} />
            <span>Fit</span>
          </button>
          <button type="button" className="btn btn-sm" style={{ padding: '0 7px' }} onClick={resetView} title="Reset pan & zoom" aria-label="Reset view">
            <RotateCcw size={12} />
          </button>

          <span style={{ width: 1, height: 18, background: 'var(--border-subtle)', margin: '0 2px' }} />

          <button type="button" className="btn btn-sm" onClick={() => void handleAddFrame()} title="Add a labeled Group Frame">
            <Frame size={13} />
            <span>Frame</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setNotePickerOpen(true)} title="Embed a live local Vault Note">
            <FileText size={13} />
            <span>Embed note</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void handleAddImage()} title="Add an image card (or Ctrl+V paste)">
            <ImagePlus size={13} />
            <span>Image</span>
          </button>

          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setExportMenuOpen((o) => !o)}
              title="Export canvas to PNG or JSON"
            >
              <Download size={13} />
              <span>Export</span>
            </button>
            {exportMenuOpen && (
              <div className="canvas-export-popover">
                <button type="button" className="note-cmd-item" onClick={handleExportPng} disabled={cards.length === 0}>
                  <ImageIcon size={13} style={{ color: 'var(--cyan)' }} />
                  <span style={{ fontSize: 12 }}>Export PNG snapshot</span>
                </button>
                <button type="button" className="note-cmd-item" onClick={handleExportJson}>
                  <FileJson size={13} style={{ color: 'var(--accent)' }} />
                  <span style={{ fontSize: 12 }}>Export .canvas.json</span>
                </button>
              </div>
            )}
          </div>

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

      {/* Selected Connector Arrow Inspector Bar */}
      {selectedEdge && (
        <div className="card canvas-edge-inspector">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Link2 size={13} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: 12, fontWeight: 600 }}>Connector</span>
            <input
              className="input"
              style={{ height: 28, width: 200, fontSize: 12 }}
              placeholder="Arrow label (e.g. depends on)..."
              value={edgeLabelDraft}
              onChange={(e) => setEdgeLabelDraft(e.target.value)}
              onBlur={() => void saveSelectedEdgeLabel()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void saveSelectedEdgeLabel()
                }
              }}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              {CARD_COLORS.map((swatch) => (
                <button
                  key={swatch.id}
                  type="button"
                  title={swatch.label}
                  aria-label={`Set connector color ${swatch.label}`}
                  onClick={async () => {
                    await phourApi.updateCanvasEdge({ id: selectedEdge.id, color: swatch.id })
                    await onEdgesChanged()
                  }}
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 99,
                    padding: 0,
                    border:
                      selectedEdge.color === swatch.id
                        ? '1.5px solid var(--text-primary)'
                        : '1px solid var(--border-strong)',
                    background: swatch.edge,
                    cursor: 'pointer',
                  }}
                />
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={async () => {
                await phourApi.deleteCanvasEdge(selectedEdge.id)
                setSelectedEdgeId(null)
                await onEdgesChanged()
              }}
            >
              <Trash2 size={12} />
              <span>Remove arrow</span>
            </button>
            <button
              type="button"
              className="win-btn"
              style={{ width: 24, height: 24 }}
              onClick={() => setSelectedEdgeId(null)}
              aria-label="Close connector bar"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* Main Infinite Spatial Board */}
      <div
        ref={boardRef}
        className="canvas-board"
        data-canvas-bg="true"
        onPointerDown={onBoardPointerDown}
        onPointerMove={onBoardPointerMove}
        onPointerUp={() => void onBoardPointerUp()}
        onPointerCancel={() => {
          dragRef.current = null
          setConnecting(null)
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
          const world = clientToWorld(e.clientX, e.clientY)
          const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'))
          for (const file of files) {
            void readFileAsDataUrl(file).then((url) =>
              createImageCardFromDataUrl(url, file.name.replace(/\.[^.]+$/, '') || 'Image', {
                x: world.x - 140,
                y: world.y - 110,
              }),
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
          {/* SVG Curved Connector Arrows Layer */}
          <svg
            className="canvas-edges-svg"
            style={{
              position: 'absolute',
              inset: 0,
              width: 1,
              height: 1,
              overflow: 'visible',
              pointerEvents: 'none',
              zIndex: 2,
            }}
          >
            <defs>
              {CARD_COLORS.map((c) => (
                <marker
                  key={c.id}
                  id={`arrow-${c.id}`}
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill={c.edge} />
                </marker>
              ))}
            </defs>

            {edges.map((edge) => {
              const fromCard = cards.find((c) => c.id === edge.fromCardId)
              const toCard = cards.find((c) => c.id === edge.toCardId)
              if (!fromCard || !toCard) return null
              const start = getPortPoint(getFrame(fromCard), edge.fromSide)
              const end = getPortPoint(getFrame(toCard), edge.toSide)
              const { d, mid } = buildCurvedEdgePath(start, end, edge.fromSide, edge.toSide)
              const colorCfg = CARD_COLORS.find((c) => c.id === edge.color) ?? CARD_COLORS[0]
              const isSelected = edge.id === selectedEdgeId

              return (
                <g key={edge.id} style={{ pointerEvents: 'auto', cursor: 'pointer' }}>
                  {/* Wide invisible hit target */}
                  <path
                    d={d}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={16}
                    onClick={(e) => {
                      e.stopPropagation()
                      setSelectedEdgeId(edge.id)
                    }}
                  />
                  {/* Visible curved Bézier arrow */}
                  <path
                    d={d}
                    fill="none"
                    stroke={colorCfg.edge}
                    strokeWidth={isSelected ? 3 : 2}
                    strokeOpacity={isSelected ? 1 : 0.82}
                    markerEnd={`url(#arrow-${colorCfg.id})`}
                    onClick={(e) => {
                      e.stopPropagation()
                      setSelectedEdgeId(edge.id)
                    }}
                  />
                  {edge.label && (
                    <g
                      transform={`translate(${mid.x}, ${mid.y})`}
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedEdgeId(edge.id)
                      }}
                    >
                      <rect
                        x={-(edge.label.length * 3.8 + 10)}
                        y={-11}
                        width={edge.label.length * 7.6 + 20}
                        height={22}
                        rx={11}
                        fill="var(--bg-elevated)"
                        stroke={isSelected ? 'var(--accent)' : colorCfg.edge}
                        strokeWidth={1}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="var(--text-primary)"
                        fontSize={11}
                        fontWeight={600}
                      >
                        {edge.label}
                      </text>
                    </g>
                  )}
                </g>
              )
            })}

            {/* Live dragging preview arrow */}
            {connecting && (() => {
              const fromCard = cards.find((c) => c.id === connecting.fromCardId)
              if (!fromCard) return null
              const start = getPortPoint(getFrame(fromCard), connecting.fromSide)
              const { d } = buildCurvedEdgePath(
                start,
                connecting.cursorWorld,
                connecting.fromSide,
                'left',
              )
              return (
                <path
                  d={d}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  markerEnd="url(#arrow-violet)"
                />
              )
            })()}
          </svg>

          {/* Cards, Frames, Images & Live Note Embeds */}
          {sortedCards.map((card) => {
            const frame = getFrame(card)
            const isFrame = card.kind === 'frame'
            const isNote = card.kind === 'note' || Boolean(card.linkedNoteId)
            const linkedNote = card.linkedNoteId
              ? notes.find((n) => n.id === card.linkedNoteId)
              : undefined
            const colorCfg = CARD_COLORS.find((c) => c.id === card.color) ?? CARD_COLORS[0]
            const edit = draftEdits[card.id]
            const titleVal = edit?.title !== undefined ? edit.title : card.title
            const contentVal = edit?.content !== undefined ? edit.content : card.content
            const isConnectTarget = connecting?.hoverCardId === card.id

            return (
              <div
                key={card.id}
                className={`canvas-card ${isFrame ? 'canvas-frame' : ''} ${isNote ? 'canvas-note-embed' : ''} ${isConnectTarget ? 'connect-target' : ''}`}
                style={{
                  left: frame.x,
                  top: frame.y,
                  width: frame.width,
                  height: frame.height,
                  zIndex: isFrame ? 1 : 3,
                  background: isFrame ? colorCfg.frameBg : colorCfg.bg,
                  borderColor:
                    isConnectTarget
                      ? 'var(--accent)'
                      : selectedCardIds.includes(card.id)
                        ? 'var(--cyan)'
                        : colorCfg.border,
                  boxShadow: selectedCardIds.includes(card.id)
                    ? '0 0 0 2px rgba(34, 211, 238, 0.35)'
                    : undefined,
                }}
              >
                {/* 4 Directional Connection Handles */}
                {PORTS.map((side) => (
                  <button
                    key={side}
                    type="button"
                    className={`canvas-port canvas-port-${side}`}
                    aria-label={`Connect from ${side} of ${card.title}`}
                    title="Drag to connect arrow to another card"
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      const world = clientToWorld(e.clientX, e.clientY)
                      setConnecting({
                        fromCardId: card.id,
                        fromSide: side,
                        cursorWorld: world,
                        hoverCardId: null,
                      })
                      boardRef.current?.setPointerCapture(e.pointerId)
                    }}
                  />
                ))}

                <div
                  className="canvas-card-head"
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return
                    e.stopPropagation()
                    if (e.shiftKey) {
                      setSelectedCardIds((prev) =>
                        prev.includes(card.id)
                          ? prev.filter((id) => id !== card.id)
                          : [...prev, card.id],
                      )
                      return
                    }
                    const childIds = new Set<string>()
                    if (isFrame) {
                      for (const cid of findCardsInsideFrame(frame, cards, card.id)) childIds.add(cid)
                    }
                    if (selectedCardIds.includes(card.id)) {
                      for (const sid of selectedCardIds) {
                        if (sid !== card.id) childIds.add(sid)
                      }
                    } else {
                      setSelectedCardIds([])
                    }
                    const groupedChildren = Array.from(childIds)
                      .map((cid) => cards.find((c) => c.id === cid))
                      .filter((c): c is CanvasCard => Boolean(c))
                      .map((child) => {
                        const cf = getFrame(child)
                        return {
                          id: child.id,
                          origX: cf.x,
                          origY: cf.y,
                          origW: cf.width,
                          origH: cf.height,
                        }
                      })

                    dragRef.current = {
                      kind: 'card',
                      cardId: card.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: frame.x,
                      origY: frame.y,
                      origW: frame.width,
                      origH: frame.height,
                      groupedChildren,
                    }
                    boardRef.current?.setPointerCapture(e.pointerId)
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    {isFrame && (
                      <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginRight: 4 }}>
                        Frame
                      </span>
                    )}
                    {isNote && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10.5, fontWeight: 600, color: 'var(--cyan)', marginRight: 4 }}>
                        <FileText size={11} />
                        {linkedNote ? `.${linkedNote.extension}` : 'note'}
                      </span>
                    )}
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
                          background: swatch.id === 'default' ? 'var(--bg-elevated)' : swatch.edge,
                          cursor: 'pointer',
                        }}
                      />
                    ))}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                    {isNote && linkedNote && onOpenNote && (
                      <button
                        type="button"
                        className="win-btn"
                        style={{ width: 22, height: 22, borderRadius: 6, color: 'var(--cyan)' }}
                        title="Open live note in Notes workbench"
                        aria-label="Open linked note"
                        onClick={() => onOpenNote(linkedNote.id)}
                      >
                        <ArrowUpRight size={13} />
                      </button>
                    )}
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
                </div>

                {isFrame ? (
                  <input
                    className="canvas-card-title"
                    style={{ fontSize: 13, letterSpacing: '0.01em' }}
                    value={titleVal}
                    placeholder="Group Frame label"
                    onChange={(e) =>
                      setDraftEdits((prev) => ({
                        ...prev,
                        [card.id]: { ...prev[card.id], title: e.target.value },
                      }))
                    }
                    onBlur={() => void flushCardEdit(card)}
                  />
                ) : isNote ? (
                  <>
                    <div className="canvas-card-title" style={{ cursor: 'default' }}>
                      {linkedNote ? linkedNote.title : titleVal || 'Deleted Note'}
                    </div>
                    <div className="canvas-note-preview">
                      {linkedNote ? (
                        cleanNotePreview(linkedNote.content) || 'Empty note — click arrow to write.'
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>
                          This note was moved or deleted from the vault.
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <>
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
                  </>
                )}

                {/* Bottom-right resize grip */}
                <div
                  role="presentation"
                  title="Drag to resize"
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
                    right: 4,
                    bottom: 4,
                    width: 14,
                    height: 14,
                    cursor: 'nwse-resize',
                    borderRight: '2px solid var(--border-strong)',
                    borderBottom: '2px solid var(--border-strong)',
                    borderBottomRightRadius: 4,
                    opacity: 0.65,
                  }}
                />
              </div>
            )
          })}
        </div>

        {/* Interactive Minimap HUD */}
        {cards.length > 0 && (
          <div
            className="canvas-minimap"
            title="Click minimap to jump viewport"
            onPointerDown={(e) => {
              e.stopPropagation()
              const miniRect = e.currentTarget.getBoundingClientRect()
              const boardRect = boardRef.current?.getBoundingClientRect()
              if (!boardRect) return
              const rx = (e.clientX - miniRect.left) / miniRect.width
              const ry = (e.clientY - miniRect.top) / miniRect.height
              const worldX = minimapBounds.x + rx * minimapBounds.width
              const worldY = minimapBounds.y + ry * minimapBounds.height
              setPan({
                x: Math.round(boardRect.width / 2 - worldX * zoom),
                y: Math.round(boardRect.height / 2 - worldY * zoom),
              })
            }}
          >
            {sortedCards.map((c) => {
              const f = getFrame(c)
              const colorCfg = CARD_COLORS.find((x) => x.id === c.color) ?? CARD_COLORS[0]
              const leftPct = ((f.x - minimapBounds.x) / minimapBounds.width) * 100
              const topPct = ((f.y - minimapBounds.y) / minimapBounds.height) * 100
              const wPct = Math.max(3, (f.width / minimapBounds.width) * 100)
              const hPct = Math.max(3, (f.height / minimapBounds.height) * 100)
              return (
                <div
                  key={c.id}
                  style={{
                    position: 'absolute',
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${wPct}%`,
                    height: `${hPct}%`,
                    borderRadius: 2,
                    background: c.kind === 'frame' ? 'transparent' : colorCfg.edge,
                    border: c.kind === 'frame' ? `1px dashed ${colorCfg.edge}` : 'none',
                    opacity: c.kind === 'frame' ? 0.65 : 0.85,
                  }}
                />
              )
            })}
          </div>
        )}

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
              gap: 10,
              pointerEvents: 'none',
              color: 'var(--text-muted)',
              fontSize: 13,
            }}
          >
            <span>Double-click anywhere to drop a card, embed a live vault note, or create a group frame.</span>
            <span style={{ fontSize: 12 }}>
              Hover any card edge to drag curved arrows · Ctrl+V pastes screenshots · 100% offline.
            </span>
          </div>
        )}
      </div>

      {/* Live Vault Note Picker Modal */}
      {notePickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Embed vault note"
          onClick={() => setNotePickerOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 250,
            background: 'rgba(5, 8, 13, 0.64)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            className="card stack"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(480px, 100%)',
              maxHeight: '72vh',
              gap: 10,
              padding: 16,
              background: 'var(--bg-elevated)',
              boxShadow: 'var(--shadow-pop)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <strong style={{ fontSize: 14 }}>Embed live Vault Note</strong>
              <button
                type="button"
                className="win-btn"
                onClick={() => setNotePickerOpen(false)}
                aria-label="Close note picker"
              >
                <X size={14} />
              </button>
            </div>
            <div style={{ position: 'relative' }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                }}
              />
              <input
                autoFocus
                className="input"
                style={{ paddingLeft: 32 }}
                placeholder="Search vault notes..."
                value={notePickerQuery}
                onChange={(e) => setNotePickerQuery(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, overflowY: 'auto', maxHeight: 320 }}>
              {filteredNotes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className="row-item"
                  style={{ cursor: 'pointer', textAlign: 'left', width: '100%' }}
                  onClick={() => void handleEmbedNote(n)}
                >
                  <FileText size={14} style={{ color: 'var(--cyan)', flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row-title">{n.title}</div>
                    <div className="row-meta" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {n.folder ? `${n.folder} · ` : ''}
                      {n.excerpt || 'Empty note'}
                    </div>
                  </div>
                  <span className="pill">.{n.extension}</span>
                </button>
              ))}
              {filteredNotes.length === 0 && (
                <div className="empty-state">No matching notes in this workspace.</div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={pendingDelete?.kind === 'frame' ? 'Delete group frame?' : 'Delete canvas card?'}
        description={`Remove "${pendingDelete?.title || 'this item'}" and any connected arrows from the board? Your underlying vault notes and PC files are never touched.`}
        confirmLabel="Delete"
        danger
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          const target = pendingDelete
          setPendingDelete(null)
          if (target) void handleDeleteCard(target.id)
        }}
      />
    </div>
  )
}

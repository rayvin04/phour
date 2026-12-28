import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import Highlight from '@tiptap/extension-highlight'
import Image from '@tiptap/extension-image'
import Placeholder from '@tiptap/extension-placeholder'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import TextAlign from '@tiptap/extension-text-align'
import Underline from '@tiptap/extension-underline'
import { Markdown } from '@tiptap/markdown'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { common, createLowlight } from 'lowlight'
import {
  AlertTriangle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Calendar,
  CheckSquare,
  Code,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Info,
  Italic,
  Lightbulb,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Table as TableIcon,
  Underline as UnderlineIcon,
  Undo2,
  Wand2,
} from 'lucide-react'
import { useEffect, useImperativeHandle, useMemo, useRef, useState, forwardRef } from 'react'
import { normalizeRichMarkdown } from '@/lib/obsidian-vault'
import { isTauriRuntime, phourApi } from '@/lib/phour-bridge'
import type { NoteItem } from '@/types/phour'

const lowlight = createLowlight(common)

const CODE_LANGUAGES = [
  ['plaintext', 'Plain text'],
  ['typescript', 'TypeScript'],
  ['javascript', 'JavaScript'],
  ['python', 'Python'],
  ['rust', 'Rust'],
  ['bash', 'Bash'],
  ['json', 'JSON'],
  ['html', 'HTML'],
  ['css', 'CSS'],
  ['sql', 'SQL'],
  ['markdown', 'Markdown'],
  ['yaml', 'YAML'],
  ['go', 'Go'],
  ['java', 'Java'],
  ['cpp', 'C++'],
] as const

export interface RichNoteEditorHandle {
  scrollToHeading: (index: number) => void
  insertWikilink: (noteTitle: string) => void
  pickImage: () => void
  openSlashMenu: () => void
  openWikiMenu: () => void
  getHtml: () => string
}

interface RichNoteEditorProps {
  noteId: string
  markdown: string
  notes: NoteItem[]
  readableWidth: boolean
  showFullToolbar: boolean
  onChangeMarkdown: (nextMarkdown: string) => void
  onBlurFlush: () => void
  onOpenWikilink: (targetTitle: string) => void
}

interface SlashCommandItem {
  id: string
  label: string
  hint: string
  icon: typeof Heading1
  run: (editor: Editor, openWikiPicker: () => void, pickImage: () => void) => void
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'h1',
    label: 'Heading 1',
    hint: 'Large section title',
    icon: Heading1,
    run: (ed) => ed.chain().focus().toggleHeading({ level: 1 }).run(),
  },
  {
    id: 'h2',
    label: 'Heading 2',
    hint: 'Medium heading',
    icon: Heading2,
    run: (ed) => ed.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    id: 'h3',
    label: 'Heading 3',
    hint: 'Small subheading',
    icon: Heading3,
    run: (ed) => ed.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    id: 'checklist',
    label: 'Checklist',
    hint: 'Interactive task list',
    icon: CheckSquare,
    run: (ed) => ed.chain().focus().toggleTaskList().run(),
  },
  {
    id: 'bullet',
    label: 'Bullet List',
    hint: 'Unordered list',
    icon: List,
    run: (ed) => ed.chain().focus().toggleBulletList().run(),
  },
  {
    id: 'ordered',
    label: 'Numbered List',
    hint: 'Ordered steps',
    icon: ListOrdered,
    run: (ed) => ed.chain().focus().toggleOrderedList().run(),
  },
  {
    id: 'code',
    label: 'Code Block',
    hint: 'Syntax-highlighted snippet',
    icon: Code2,
    run: (ed) => ed.chain().focus().toggleCodeBlock().run(),
  },
  {
    id: 'quote',
    label: 'Quote / Callout',
    hint: 'Highlighted callout block',
    icon: Quote,
    run: (ed) => ed.chain().focus().toggleBlockquote().run(),
  },
  {
    id: 'callout-note',
    label: 'Callout — Note',
    hint: 'Obsidian / GitHub [!NOTE] block',
    icon: Info,
    run: (ed) =>
      ed
        .chain()
        .focus()
        .toggleBlockquote()
        .insertContent('[!NOTE] ')
        .run(),
  },
  {
    id: 'callout-tip',
    label: 'Callout — Tip',
    hint: 'Obsidian / GitHub [!TIP] block',
    icon: Lightbulb,
    run: (ed) =>
      ed
        .chain()
        .focus()
        .toggleBlockquote()
        .insertContent('[!TIP] ')
        .run(),
  },
  {
    id: 'callout-warn',
    label: 'Callout — Warning',
    hint: 'Obsidian / GitHub [!WARNING] block',
    icon: AlertTriangle,
    run: (ed) =>
      ed
        .chain()
        .focus()
        .toggleBlockquote()
        .insertContent('[!WARNING] ')
        .run(),
  },
  {
    id: 'date',
    label: "Today's Date",
    hint: 'Insert YYYY-MM-DD stamp',
    icon: Calendar,
    run: (ed) => {
      const now = new Date()
      const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      ed.chain().focus().insertContent(stamp).run()
    },
  },
  {
    id: 'table',
    label: 'Table (3×3)',
    hint: 'Structured grid table',
    icon: TableIcon,
    run: (ed) => ed.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  {
    id: 'divider',
    label: 'Divider',
    hint: 'Horizontal rule',
    icon: Minus,
    run: (ed) => ed.chain().focus().setHorizontalRule().run(),
  },
  {
    id: 'image',
    label: 'Image',
    hint: 'Insert image or paste screenshot',
    icon: ImagePlus,
    run: (_ed, _openWiki, pickImage) => pickImage(),
  },
  {
    id: 'wikilink',
    label: 'Link Note [[...]]',
    hint: 'Insert Obsidian wikilink',
    icon: Link2,
    run: (_ed, openWiki) => openWiki(),
  },
]

function ToolbarBtn({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      className={`note-tb-btn ${active ? 'active' : ''}`}
      title={label}
      aria-label={label}
      aria-pressed={active ?? false}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

export const RichNoteEditor = forwardRef<RichNoteEditorHandle, RichNoteEditorProps>(
  function RichNoteEditor(
    { noteId, markdown, notes, readableWidth, showFullToolbar, onChangeMarkdown, onBlurFlush, onOpenWikilink },
    ref,
  ) {
    const [, forceRender] = useState(0)
    const [slashOpen, setSlashOpen] = useState(false)
    const [slashQuery, setSlashQuery] = useState('')
    const [slashIdx, setSlashIdx] = useState(0)

    const [wikiOpen, setWikiOpen] = useState(false)
    const [wikiQuery, setWikiQuery] = useState('')
    const [wikiIdx, setWikiIdx] = useState(0)

    const [linkPromptOpen, setLinkPromptOpen] = useState(false)
    const [linkUrlDraft, setLinkUrlDraft] = useState('')
    const [bubblePos, setBubblePos] = useState<{ top: number; left: number } | null>(null)

    const lastEmittedRef = useRef<string>(markdown)
    const editorRootRef = useRef<HTMLDivElement | null>(null)
    const fileInputRef = useRef<HTMLInputElement | null>(null)
    const relToDataRef = useRef<Map<string, string>>(new Map())
    const dataToRelRef = useRef<Map<string, string>>(new Map())

    const serializeWithRelAssets = (rawMd: string) => {
      let out = normalizeRichMarkdown(rawMd)
      for (const [dataUrl, rel] of dataToRelRef.current.entries()) {
        if (dataUrl && rel && dataUrl !== rel && out.includes(dataUrl)) {
          out = out.split(dataUrl).join(rel)
        }
      }
      return out
    }

    const hydrateMarkdownAssets = async (md: string): Promise<string> => {
      const matches = [...md.matchAll(/!\[[^\]]*\]\((\.phour\/note-assets\/[^)\s]+)\)/g)]
      if (matches.length === 0) return md
      let hydrated = md
      for (const m of matches) {
        const rel = m[1]
        let dataUrl = relToDataRef.current.get(rel)
        if (!dataUrl) {
          try {
            dataUrl = await phourApi.readNoteAsset(rel)
            if (dataUrl && dataUrl.startsWith('data:')) {
              relToDataRef.current.set(rel, dataUrl)
              dataToRelRef.current.set(dataUrl, rel)
            }
          } catch {
            continue
          }
        }
        if (dataUrl && dataUrl !== rel) {
          hydrated = hydrated.split(`(${rel})`).join(`(${dataUrl})`)
        }
      }
      return hydrated
    }

    const extensions = useMemo(
      () => [
        StarterKit.configure({
          heading: { levels: [1, 2, 3, 4, 5, 6] },
          codeBlock: false,
          underline: false,
          link: {
            openOnClick: false,
            enableClickSelection: true,
            defaultProtocol: 'https',
          },
        }),
        Underline,
        Highlight.configure({ multicolor: false }),
        Image.configure({
          allowBase64: true,
          HTMLAttributes: { class: 'phour-note-img' },
        }),
        TextAlign.configure({ types: ['heading', 'paragraph'] }),
        Placeholder.configure({
          placeholder: "Start writing, type '/' for blocks, or '[[' to link another note...",
        }),
        CodeBlockLowlight.configure({
          lowlight,
          defaultLanguage: 'plaintext',
          enableTabIndentation: true,
          tabSize: 2,
          HTMLAttributes: { class: 'hljs' },
        }),
        TaskList,
        TaskItem.configure({ nested: true }),
        Table.configure({ resizable: false }),
        TableRow,
        TableHeader,
        TableCell,
        Markdown.configure({ markedOptions: { gfm: true } }),
      ],
      [],
    )

    const editor = useEditor(
      {
        extensions,
        content: markdown || '',
        contentType: 'markdown',
        immediatelyRender: false,
        shouldRerenderOnTransaction: false,
        editorProps: {
          attributes: {
            class: 'phour-rich-prose',
            'aria-label': 'Rich note editor',
            spellcheck: 'true',
          },
          handleKeyDown: (_view, event) => {
            if (event.key === 'Escape') {
              setBubblePos(null)
              setLinkPromptOpen(false)
              setSlashOpen(false)
              setWikiOpen(false)
              return false
            }
            if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) {
              const sel = _view.state.selection
              const before = sel.$from.parent.textBetween(0, sel.$from.parentOffset)
              if (before === '' || before.endsWith(' ')) {
                // Defer slightly so state updates cleanly without blocking '/'
                window.setTimeout(() => {
                  setSlashQuery('')
                  setSlashIdx(0)
                  setSlashOpen(true)
                }, 0)
              }
            } else if (event.key === '[' && !event.ctrlKey && !event.metaKey) {
              const sel = _view.state.selection
              const before = sel.$from.parent.textBetween(Math.max(0, sel.$from.parentOffset - 1), sel.$from.parentOffset)
              if (before === '[') {
                window.setTimeout(() => {
                  setWikiQuery('')
                  setWikiIdx(0)
                  setWikiOpen(true)
                }, 0)
              }
            }
            return false
          },
          handlePaste: (_view, event) => {
            const items = event.clipboardData?.items
            if (!items) return false
            for (const item of Array.from(items)) {
              if (item.type.startsWith('image/')) {
                const file = item.getAsFile()
                if (!file) continue
                event.preventDefault()
                void insertImageFile(file)
                return true
              }
            }
            return false
          },
          handleDrop: (_view, event) => {
            const files = event.dataTransfer?.files
            if (!files || files.length === 0) return false
            const img = Array.from(files).find((f) => f.type.startsWith('image/'))
            if (!img) return false
            event.preventDefault()
            void insertImageFile(img)
            return true
          },
          handleClick: (_view, _pos, event) => {
            const target = event.target as HTMLElement | null
            // Ctrl+Click or Alt+Click on any [[Wikilink]] text jumps straight to that note
            if (event.ctrlKey || event.metaKey) {
              const text = target?.textContent ?? ''
              const match = text.match(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/)
              if (match?.[1]) {
                event.preventDefault()
                onOpenWikilink(match[1].trim())
                return true
              }
            }
            return false
          },
        },
        onUpdate: ({ editor: cur }) => {
          const next = serializeWithRelAssets(cur.getMarkdown())
          lastEmittedRef.current = next
          onChangeMarkdown(next)
          forceRender((n) => n + 1)
        },
        onSelectionUpdate: ({ editor: cur }) => {
          forceRender((n) => n + 1)
          updateBubblePosition(cur)
        },
        onBlur: () => {
          window.setTimeout(() => {
            if (!linkPromptOpen) setBubblePos(null)
          }, 140)
          onBlurFlush()
        },
      },
      [noteId],
    )

    // Sync external markdown updates (e.g. from Source mode or Floating Sticky Note)
    // and resolve any `.phour/note-assets/` relative image paths for display.
    useEffect(() => {
      if (!editor || editor.isDestroyed) return
      let cancelled = false
      const hasLocalAssets = markdown.includes('.phour/note-assets/')
      if (markdown === lastEmittedRef.current && !hasLocalAssets) return
      lastEmittedRef.current = markdown
      if (!hasLocalAssets) {
        try {
          editor.commands.setContent(markdown || '', { contentType: 'markdown' })
        } catch {
          // Editor mid-teardown while switching notes
        }
        return
      }
      void (async () => {
        const displayMd = await hydrateMarkdownAssets(markdown)
        if (cancelled || editor.isDestroyed) return
        try {
          editor.commands.setContent(displayMd || '', { contentType: 'markdown' })
        } catch {
          // Editor mid-teardown while switching notes
        }
      })()
      return () => {
        cancelled = true
      }
    }, [editor, markdown])

    const insertSavedAsset = async (
      asset: { relativePath: string; dataUrl: string },
      alt = 'Image',
    ) => {
      if (!editor) return
      if (asset.relativePath && asset.dataUrl && asset.relativePath !== asset.dataUrl) {
        relToDataRef.current.set(asset.relativePath, asset.dataUrl)
        dataToRelRef.current.set(asset.dataUrl, asset.relativePath)
      }
      const src = asset.dataUrl || asset.relativePath
      if (!src) return
      editor.chain().focus().setImage({ src, alt }).run()
    }

    const insertImageFile = async (file: File) => {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Failed reading image'))
        reader.readAsDataURL(file)
      })
      if (!dataUrl) return
      const saved = await phourApi.saveNoteAsset({ imageDataUrl: dataUrl })
      await insertSavedAsset(saved, file.name.replace(/\.[^.]+$/, '') || 'Image')
    }

    const triggerPickImage = async () => {
      if (isTauriRuntime()) {
        const picked = await phourApi.pickImageDialog()
        if (!picked) return
        const saved = await phourApi.saveNoteAsset({ sourceImagePath: picked })
        const name = picked.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || 'Image'
        await insertSavedAsset(saved, name)
      } else {
        fileInputRef.current?.click()
      }
    }

    const updateBubblePosition = (cur: Editor) => {
      const root = editorRootRef.current
      if (!root || cur.isDestroyed) {
        setBubblePos(null)
        return
      }
      const { from, to, empty } = cur.state.selection
      if (empty || cur.isActive('codeBlock') || cur.isActive('image')) {
        setBubblePos(null)
        return
      }
      try {
        const start = cur.view.coordsAtPos(from)
        const end = cur.view.coordsAtPos(to)
        const rootRect = root.getBoundingClientRect()
        const centerX = (start.left + end.right) / 2 - rootRect.left
        const topY = Math.min(start.top, end.top) - rootRect.top - 46
        const clampedLeft = Math.max(156, Math.min(rootRect.width - 156, centerX))
        const clampedTop = Math.max(4, topY)
        setBubblePos({ top: clampedTop, left: clampedLeft })
      } catch {
        setBubblePos(null)
      }
    }

    useImperativeHandle(
      ref,
      () => ({
        scrollToHeading: (index: number) => {
          const el = editorRootRef.current
          if (!el) return
          const headings = el.querySelectorAll('h1, h2, h3, h4, h5, h6')
          const target = headings[index] as HTMLElement | undefined
          target?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        },
        insertWikilink: (noteTitle: string) => {
          if (!editor) return
          editor.chain().focus().insertContent(`[[${noteTitle}]] `).run()
        },
        pickImage: () => {
          void triggerPickImage()
        },
        openSlashMenu: () => {
          setSlashQuery('')
          setSlashIdx(0)
          setSlashOpen(true)
        },
        openWikiMenu: () => {
          setWikiQuery('')
          setWikiIdx(0)
          setWikiOpen(true)
        },
        getHtml: () => editor?.getHTML() ?? '',
      }),
      [editor],
    )

    const filteredSlash = useMemo(() => {
      const q = slashQuery.trim().toLowerCase()
      if (!q) return SLASH_COMMANDS
      return SLASH_COMMANDS.filter(
        (c) => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q),
      )
    }, [slashQuery])

    const filteredWikiNotes = useMemo(() => {
      const q = wikiQuery.trim().toLowerCase()
      const list = notes.filter((n) => n.id !== noteId)
      if (!q) return list.slice(0, 10)
      return list.filter((n) => n.title.toLowerCase().includes(q)).slice(0, 10)
    }, [notes, noteId, wikiQuery])

    const runSlashCommand = (cmd: SlashCommandItem) => {
      if (!editor) return
      setSlashOpen(false)
      // Remove the triggering '/' character if immediately before cursor
      const { from } = editor.state.selection
      if (from > 1) {
        const prevChar = editor.state.doc.textBetween(from - 1, from)
        if (prevChar === '/') {
          editor.chain().focus().deleteRange({ from: from - 1, to: from }).run()
        }
      }
      cmd.run(
        editor,
        () => {
          setWikiQuery('')
          setWikiIdx(0)
          setWikiOpen(true)
        },
        () => {
          void triggerPickImage()
        },
      )
    }

    const pickWikiTarget = (title: string) => {
      if (!editor) return
      setWikiOpen(false)
      // Replace the triggering '[[' if right before cursor
      const { from } = editor.state.selection
      if (from >= 2) {
        const prevTwo = editor.state.doc.textBetween(from - 2, from)
        if (prevTwo === '[[') {
          editor.chain().focus().deleteRange({ from: from - 2, to: from }).insertContent(`[[${title}]] `).run()
          return
        }
      }
      editor.chain().focus().insertContent(`[[${title}]] `).run()
    }

    if (!editor) {
      return <div className="empty-state">Loading rich editor...</div>
    }

    const activeHeadingLevel = [1, 2, 3, 4].find((lvl) => editor.isActive('heading', { level: lvl }))
    const blockValue = activeHeadingLevel
      ? `h${activeHeadingLevel}`
      : editor.isActive('codeBlock')
        ? 'code'
        : 'paragraph'

    const handleBlockChange = (val: string) => {
      const chain = editor.chain().focus()
      if (val === 'paragraph') chain.setParagraph().run()
      else if (val === 'code') chain.toggleCodeBlock().run()
      else chain.toggleHeading({ level: Number(val.slice(1)) as 1 | 2 | 3 | 4 }).run()
    }

    const openLinkPrompt = () => {
      const prev = (editor.getAttributes('link').href as string | undefined) ?? 'https://'
      setLinkUrlDraft(prev)
      setLinkPromptOpen(true)
    }

    const applyLink = (e: React.FormEvent) => {
      e.preventDefault()
      const href = linkUrlDraft.trim()
      if (!href) {
        editor.chain().focus().extendMarkRange('link').unsetLink().run()
      } else {
        editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
      }
      setLinkPromptOpen(false)
    }

    return (
      <div className="rich-note-wrap" ref={editorRootRef}>
        {/* Floating Icon-Only Selection Bubble Menu (appears automatically when text is highlighted) */}
        {bubblePos && (
          <div
            className="note-bubble-menu"
            role="toolbar"
            aria-label="Text selection formatting"
            style={{ top: bubblePos.top, left: bubblePos.left }}
          >
            <ToolbarBtn
              label="Heading 1"
              active={editor.isActive('heading', { level: 1 })}
              onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            >
              <Heading1 size={14} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Heading 2"
              active={editor.isActive('heading', { level: 2 })}
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            >
              <Heading2 size={14} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Heading 3"
              active={editor.isActive('heading', { level: 3 })}
              onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            >
              <Heading3 size={14} />
            </ToolbarBtn>

            <span className="note-tb-sep" aria-hidden="true" />

            <ToolbarBtn
              label="Bold (Ctrl+B)"
              active={editor.isActive('bold')}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              <Bold size={14} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Italic (Ctrl+I)"
              active={editor.isActive('italic')}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <Italic size={14} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Underline (Ctrl+U)"
              active={editor.isActive('underline')}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
            >
              <UnderlineIcon size={14} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Strikethrough"
              active={editor.isActive('strike')}
              onClick={() => editor.chain().focus().toggleStrike().run()}
            >
              <Strikethrough size={14} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Highlight"
              active={editor.isActive('highlight')}
              onClick={() => editor.chain().focus().toggleHighlight().run()}
            >
              <Highlighter size={14} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Inline code"
              active={editor.isActive('code')}
              onClick={() => editor.chain().focus().toggleCode().run()}
            >
              <Code size={14} />
            </ToolbarBtn>

            <span className="note-tb-sep" aria-hidden="true" />

            <ToolbarBtn
              label="Align left"
              active={editor.isActive({ textAlign: 'left' })}
              onClick={() => editor.chain().focus().setTextAlign('left').run()}
            >
              <AlignLeft size={13} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Align center"
              active={editor.isActive({ textAlign: 'center' })}
              onClick={() => editor.chain().focus().setTextAlign('center').run()}
            >
              <AlignCenter size={13} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Align right"
              active={editor.isActive({ textAlign: 'right' })}
              onClick={() => editor.chain().focus().setTextAlign('right').run()}
            >
              <AlignRight size={13} />
            </ToolbarBtn>

            <span className="note-tb-sep" aria-hidden="true" />

            <ToolbarBtn
              label="Checklist"
              active={editor.isActive('taskList')}
              onClick={() => editor.chain().focus().toggleTaskList().run()}
            >
              <CheckSquare size={13} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Quote"
              active={editor.isActive('blockquote')}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
            >
              <Quote size={13} />
            </ToolbarBtn>
            <ToolbarBtn
              label="Insert hyperlink"
              active={editor.isActive('link')}
              onClick={openLinkPrompt}
            >
              <Link2 size={13} />
            </ToolbarBtn>
          </div>
        )}

        {/* Optional Pinned Full Formatting Bar (hidden by default for distraction-free writing) */}
        {showFullToolbar && (
        <div className="note-toolbar" role="toolbar" aria-label="Document formatting">
          <ToolbarBtn
            label="Undo (Ctrl+Z)"
            disabled={!editor.can().undo()}
            onClick={() => editor.chain().focus().undo().run()}
          >
            <Undo2 size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Redo (Ctrl+Y)"
            disabled={!editor.can().redo()}
            onClick={() => editor.chain().focus().redo().run()}
          >
            <Redo2 size={14} />
          </ToolbarBtn>

          <span className="note-tb-sep" aria-hidden="true" />

          <select
            className="note-tb-select"
            aria-label="Text style"
            value={blockValue}
            onChange={(e) => {
              const val = e.target.value
              handleBlockChange(val)
              editor.commands.focus()
            }}
          >
            <option value="paragraph">Normal text</option>
            <option value="h1">Heading 1</option>
            <option value="h2">Heading 2</option>
            <option value="h3">Heading 3</option>
            <option value="h4">Heading 4</option>
            <option value="code">Code block</option>
          </select>

          {blockValue === 'code' && (
            <select
              className="note-tb-select"
              aria-label="Code language"
              value={(editor.getAttributes('codeBlock').language as string) || 'plaintext'}
              onChange={(e) => {
                const lang = e.target.value
                editor.chain().focus().updateAttributes('codeBlock', { language: lang }).run()
              }}
            >
              {CODE_LANGUAGES.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          )}

          <span className="note-tb-sep" aria-hidden="true" />

          <ToolbarBtn
            label="Bold (Ctrl+B)"
            active={editor.isActive('bold')}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Italic (Ctrl+I)"
            active={editor.isActive('italic')}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Underline (Ctrl+U)"
            active={editor.isActive('underline')}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          >
            <UnderlineIcon size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Strikethrough"
            active={editor.isActive('strike')}
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <Strikethrough size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Highlight text"
            active={editor.isActive('highlight')}
            onClick={() => editor.chain().focus().toggleHighlight().run()}
          >
            <Highlighter size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Inline code"
            active={editor.isActive('code')}
            onClick={() => editor.chain().focus().toggleCode().run()}
          >
            <Code size={14} />
          </ToolbarBtn>

          <span className="note-tb-sep" aria-hidden="true" />

          <ToolbarBtn
            label="Align left"
            active={editor.isActive({ textAlign: 'left' })}
            onClick={() => editor.chain().focus().setTextAlign('left').run()}
          >
            <AlignLeft size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Align center"
            active={editor.isActive({ textAlign: 'center' })}
            onClick={() => editor.chain().focus().setTextAlign('center').run()}
          >
            <AlignCenter size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Align right"
            active={editor.isActive({ textAlign: 'right' })}
            onClick={() => editor.chain().focus().setTextAlign('right').run()}
          >
            <AlignRight size={14} />
          </ToolbarBtn>

          <span className="note-tb-sep" aria-hidden="true" />

          <ToolbarBtn
            label="Bullet list"
            active={editor.isActive('bulletList')}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <List size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Numbered list"
            active={editor.isActive('orderedList')}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Interactive checklist"
            active={editor.isActive('taskList')}
            onClick={() => editor.chain().focus().toggleTaskList().run()}
          >
            <CheckSquare size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Quote / Callout"
            active={editor.isActive('blockquote')}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            <Quote size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Code block"
            active={editor.isActive('codeBlock')}
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          >
            <Code2 size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Insert table (3×3)"
            active={editor.isActive('table')}
            onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
          >
            <TableIcon size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Horizontal divider"
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
          >
            <Minus size={14} />
          </ToolbarBtn>

          <span className="note-tb-sep" aria-hidden="true" />

          <ToolbarBtn
            label="Insert hyperlink"
            active={editor.isActive('link')}
            onClick={openLinkPrompt}
          >
            <Link2 size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Insert image (or paste screenshot Ctrl+V)"
            onClick={() => void triggerPickImage()}
          >
            <ImagePlus size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            label="Link another vault note ([[...]])"
            onClick={() => {
              setWikiQuery('')
              setWikiIdx(0)
              setWikiOpen(true)
            }}
          >
            <span className="mono" style={{ fontSize: 11, fontWeight: 700 }}>[[ ]]</span>
          </ToolbarBtn>
          <ToolbarBtn
            label="Slash block commands (/)"
            onClick={() => {
              setSlashQuery('')
              setSlashIdx(0)
              setSlashOpen(true)
            }}
          >
            <Wand2 size={13} />
          </ToolbarBtn>

          {editor.isActive('table') && (
            <>
              <span className="note-tb-sep" aria-hidden="true" />
              <ToolbarBtn label="Add row below" onClick={() => editor.chain().focus().addRowAfter().run()}>
                <span style={{ fontSize: 11, fontWeight: 600 }}>+Row</span>
              </ToolbarBtn>
              <ToolbarBtn label="Add column right" onClick={() => editor.chain().focus().addColumnAfter().run()}>
                <span style={{ fontSize: 11, fontWeight: 600 }}>+Col</span>
              </ToolbarBtn>
              <ToolbarBtn label="Delete table" onClick={() => editor.chain().focus().deleteTable().run()}>
                <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--rose)' }}>Del</span>
              </ToolbarBtn>
            </>
          )}
        </div>
        )}

        {/* Inline Hyperlink Bar */}
        {linkPromptOpen && (
          <form onSubmit={applyLink} className="note-inline-popover">
            <Link2 size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <input
              autoFocus
              className="input"
              style={{ height: 28, fontSize: 12.5, flex: 1 }}
              placeholder="https://example.com (leave empty to remove link)"
              value={linkUrlDraft}
              onChange={(e) => setLinkUrlDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setLinkPromptOpen(false)
              }}
            />
            <button type="submit" className="btn btn-primary btn-sm" style={{ height: 28 }}>
              Apply
            </button>
            <button type="button" className="btn btn-sm" style={{ height: 28 }} onClick={() => setLinkPromptOpen(false)}>
              Cancel
            </button>
          </form>
        )}

        {/* Slash Command Floating Picker (/) */}
        {slashOpen && (
          <div className="note-command-popup" role="dialog" aria-label="Insert block command">
            <input
              autoFocus
              className="input"
              style={{ height: 30, fontSize: 12.5, marginBottom: 6 }}
              placeholder="Filter blocks (heading, table, checklist, code...)"
              value={slashQuery}
              onChange={(e) => {
                setSlashQuery(e.target.value)
                setSlashIdx(0)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  setSlashOpen(false)
                  editor.chain().focus().run()
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setSlashIdx((i) => Math.min(filteredSlash.length - 1, i + 1))
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setSlashIdx((i) => Math.max(0, i - 1))
                } else if (e.key === 'Enter') {
                  e.preventDefault()
                  const picked = filteredSlash[slashIdx]
                  if (picked) runSlashCommand(picked)
                }
              }}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 240, overflowY: 'auto' }}>
              {filteredSlash.map((cmd, idx) => {
                const Icon = cmd.icon
                return (
                  <button
                    key={cmd.id}
                    type="button"
                    className={`note-cmd-item ${idx === slashIdx ? 'selected' : ''}`}
                    onMouseEnter={() => setSlashIdx(idx)}
                    onClick={() => runSlashCommand(cmd)}
                  >
                    <Icon size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                    <span style={{ fontWeight: 600, fontSize: 12.5 }}>{cmd.label}</span>
                    <span style={{ marginLeft: 'auto', fontSize: 11.5, color: 'var(--text-muted)' }}>{cmd.hint}</span>
                  </button>
                )
              })}
              {filteredSlash.length === 0 && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '8px 10px' }}>No matching blocks.</div>
              )}
            </div>
          </div>
        )}

        {/* Obsidian [[Wikilink]] Note Picker */}
        {wikiOpen && (
          <div className="note-command-popup" role="dialog" aria-label="Link vault note">
            <input
              autoFocus
              className="input"
              style={{ height: 30, fontSize: 12.5, marginBottom: 6 }}
              placeholder="Search note to link [[...]] or type new title..."
              value={wikiQuery}
              onChange={(e) => {
                setWikiQuery(e.target.value)
                setWikiIdx(0)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  setWikiOpen(false)
                  editor.chain().focus().run()
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setWikiIdx((i) => Math.min(Math.max(0, filteredWikiNotes.length - 1), i + 1))
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setWikiIdx((i) => Math.max(0, i - 1))
                } else if (e.key === 'Enter') {
                  e.preventDefault()
                  const picked = filteredWikiNotes[wikiIdx]
                  if (picked) pickWikiTarget(picked.title)
                  else if (wikiQuery.trim()) pickWikiTarget(wikiQuery.trim())
                }
              }}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 220, overflowY: 'auto' }}>
              {filteredWikiNotes.map((n, idx) => (
                <button
                  key={n.id}
                  type="button"
                  className={`note-cmd-item ${idx === wikiIdx ? 'selected' : ''}`}
                  onMouseEnter={() => setWikiIdx(idx)}
                  onClick={() => pickWikiTarget(n.title)}
                >
                  <Link2 size={13} style={{ color: 'var(--cyan)', flexShrink: 0 }} />
                  <span style={{ fontWeight: 600, fontSize: 12.5 }}>{n.title}</span>
                  {n.folder && (
                    <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>{n.folder}</span>
                  )}
                </button>
              ))}
              {wikiQuery.trim() &&
                !filteredWikiNotes.some((n) => n.title.toLowerCase() === wikiQuery.trim().toLowerCase()) && (
                  <button
                    type="button"
                    className="note-cmd-item"
                    onClick={() => pickWikiTarget(wikiQuery.trim())}
                  >
                    <Link2 size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                    <span style={{ fontSize: 12.5 }}>
                      Create link <strong>[[{wikiQuery.trim()}]]</strong>
                    </span>
                  </button>
                )}
            </div>
          </div>
        )}

        {/* Editor Scroll Surface */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void insertImageFile(file)
            e.currentTarget.value = ''
          }}
        />
        <div
          className={`rich-note-scroll ${readableWidth ? 'readable-measure' : ''}`}
          onScroll={() => {
            if (bubblePos) setBubblePos(null)
          }}
        >
          <EditorContent editor={editor} />
        </div>
      </div>
    )
  },
)

import type { Task } from '@/types/phour'

export interface NoteTemplate {
  id: string
  name: string
  description: string
  defaultFolder: string
  build: (ctx: { today: string; formattedDate: string; openTasks: Task[] }) => {
    title: string
    folder: string
    content: string
  }
}

export function formatLongDate(date = new Date()): string {
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

export function toLocalIsoDate(date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function buildDailyNoteDraft(openTasks: Task[], date = new Date()) {
  const iso = toLocalIsoDate(date)
  const longDate = formatLongDate(date)
  const relevantTasks = openTasks
    .filter((t) => !t.completed && !t.archived)
    .slice(0, 6)

  const taskLines =
    relevantTasks.length > 0
      ? relevantTasks.map((t) => `- [ ] ${t.title}`).join('\n')
      : '- [ ] Define top 1–3 priorities for today'

  return {
    title: iso,
    folder: 'Daily',
    content: [
      `# ${longDate}`,
      '',
      '#daily',
      '',
      '## Top Focus',
      taskLines,
      '',
      '## Notes & Scratchpad',
      '- Key thoughts',
      '',
      '## Evening Check-In',
      '- **Win of the day:** ',
      '- **Carry over to tomorrow:** ',
      '',
    ].join('\n'),
  }
}

export const NOTE_TEMPLATES: NoteTemplate[] = [
  {
    id: 'daily',
    name: 'Daily Note',
    description: 'Today’s date, open tasks, scratchpad & evening check-in',
    defaultFolder: 'Daily',
    build: ({ openTasks }) => buildDailyNoteDraft(openTasks),
  },
  {
    id: 'meeting',
    name: 'Meeting Notes',
    description: 'Attendees, agenda, key decisions & action items',
    defaultFolder: 'Meetings',
    build: ({ today }) => ({
      title: `Meeting — ${today}`,
      folder: 'Meetings',
      content: [
        `# Meeting Notes (${today})`,
        '',
        '#meeting',
        '',
        '**Attendees:** ',
        '',
        '## Agenda',
        '- Topic 1',
        '',
        '## Key Decisions',
        '- Decision 1',
        '',
        '## Action Items',
        '- [ ] Next step',
        '',
      ].join('\n'),
    }),
  },
  {
    id: 'study',
    name: 'Study Summary',
    description: 'Core concepts, questions, examples & key takeaways',
    defaultFolder: 'Study',
    build: ({ today }) => ({
      title: `Study Notes — ${today}`,
      folder: 'Study',
      content: [
        '# Topic Title',
        '',
        '#study',
        '',
        '## Core Concepts',
        '- Concept 1',
        '',
        '## Examples / Code',
        '```plaintext',
        '',
        '```',
        '',
        '## Open Questions',
        '- [ ] Question to review',
        '',
        '## Summary in My Own Words',
        '',
      ].join('\n'),
    }),
  },
  {
    id: 'spec',
    name: 'Project Spec',
    description: 'Goal, scope, architecture, milestones & risks',
    defaultFolder: 'Projects',
    build: ({ today }) => ({
      title: `Project Spec — ${today}`,
      folder: 'Projects',
      content: [
        '# Project Spec',
        '',
        '#project #spec',
        '',
        '## Goal & Problem',
        'What are we solving and why does it matter?',
        '',
        '## Scope',
        '| In Scope | Out of Scope |',
        '| --- | --- |',
        '| Core MVP | Nice-to-haves |',
        '',
        '## Milestones',
        '- [ ] Milestone 1',
        '- [ ] Milestone 2',
        '',
        '## Open Risks',
        '- Risk 1',
        '',
      ].join('\n'),
    }),
  },
  {
    id: 'weekly',
    name: 'Weekly Review',
    description: 'Wins, lessons, unfinished items & next week priorities',
    defaultFolder: 'Reviews',
    build: ({ today }) => ({
      title: `Weekly Review (${today})`,
      folder: 'Reviews',
      content: [
        `# Weekly Review (${today})`,
        '',
        '#review #weekly',
        '',
        '## Biggest Wins',
        '- Win 1',
        '',
        '## What Slowed Me Down',
        '- Bottleneck 1',
        '',
        '## Next Week’s Top 3 Outcomes',
        '- [ ] ',
        '- [ ] ',
        '- [ ] ',
        '',
      ].join('\n'),
    }),
  },
]

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Wraps TipTap HTML into a clean standalone document suitable for
 * `.html` export or native Chromium/WebView2 Save-as-PDF printing.
 */
export function buildPrintableNoteHtml(title: string, bodyHtml: string): string {
  const safeTitle = escapeHtml(title || 'Untitled Note')
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <style>
    @page { margin: 20mm 18mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0 auto;
      max-width: 740px;
      padding: 32px 24px 56px;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 14.5px;
      line-height: 1.72;
      color: #161822;
      background: #ffffff;
    }
    h1.doc-title {
      font-size: 28px;
      line-height: 1.2;
      letter-spacing: -0.02em;
      margin: 0 0 18px;
      padding-bottom: 12px;
      border-bottom: 1px solid #e5e7eb;
    }
    h1 { font-size: 22px; margin: 22px 0 8px; }
    h2 { font-size: 18px; margin: 18px 0 6px; }
    h3 { font-size: 15.5px; margin: 14px 0 4px; }
    h4 { font-size: 14px; margin: 12px 0 4px; }
    p { margin: 0 0 10px; }
    blockquote {
      margin: 12px 0;
      padding: 8px 14px;
      border-left: 3px solid #7154d8;
      background: #f7f5ff;
      color: #374151;
    }
    pre {
      margin: 12px 0;
      padding: 12px 14px;
      border-radius: 8px;
      background: #f4f5f7;
      border: 1px solid #e5e7eb;
      overflow-x: auto;
      font-family: "JetBrains Mono", Consolas, monospace;
      font-size: 12.5px;
      line-height: 1.55;
    }
    code {
      font-family: "JetBrains Mono", Consolas, monospace;
      font-size: 0.9em;
      background: #f3f4f6;
      padding: 1px 4px;
      border-radius: 4px;
    }
    pre code { background: transparent; padding: 0; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 13.5px; }
    th, td { border: 1px solid #d1d5db; padding: 7px 10px; text-align: left; }
    th { background: #f3f4f6; font-weight: 600; }
    ul[data-type="taskList"] { list-style: none; padding-left: 0; }
    ul[data-type="taskList"] li { display: flex; align-items: flex-start; gap: 8px; margin: 4px 0; }
    mark { background: #fef08a; padding: 0 3px; border-radius: 3px; }
    img { max-width: 100%; height: auto; border-radius: 8px; margin: 10px 0; }
    hr { border: none; border-top: 1px solid #e5e7eb; margin: 18px 0; }
    a { color: #5b3cc4; text-decoration: underline; }
    @media print {
      body { padding: 0; max-width: none; }
    }
  </style>
</head>
<body>
  <h1 class="doc-title">${safeTitle}</h1>
  <main>${bodyHtml}</main>
</body>
</html>`
}

export function printNoteAsPdf(title: string, bodyHtml: string) {
  const html = buildPrintableNoteHtml(title, bodyHtml)
  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  document.body.appendChild(iframe)

  const doc = iframe.contentDocument || iframe.contentWindow?.document
  if (!doc || !iframe.contentWindow) {
    iframe.remove()
    return
  }
  doc.open()
  doc.write(html)
  doc.close()

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus()
      iframe.contentWindow?.print()
    } finally {
      window.setTimeout(() => iframe.remove(), 1200)
    }
  }, 150)
}

export type FileBadgeKind = 'md' | 'txt' | 'docx' | 'pdf' | 'data' | 'img' | 'other'

export function normalizeExt(raw: string | null | undefined): string {
  if (!raw) return ''
  return raw.trim().replace(/^\./, '').toLowerCase()
}

export function extFromFileName(name: string): string {
  const parts = name.split('.')
  if (parts.length < 2) return ''
  return normalizeExt(parts.pop())
}

export function getFileBadgeKind(extRaw: string | null | undefined): FileBadgeKind {
  const ext = normalizeExt(extRaw)
  if (ext === 'md' || ext === 'mdx' || ext === 'markdown') return 'md'
  if (ext === 'txt' || ext === 'text' || ext === 'log') return 'txt'
  if (ext === 'docx' || ext === 'doc' || ext === 'rtf' || ext === 'odt') return 'docx'
  if (ext === 'pdf') return 'pdf'
  if (
    [
      'json',
      'yaml',
      'yml',
      'toml',
      'csv',
      'xml',
      'ini',
      'env',
      'html',
      'htm',
      'css',
      'scss',
      'js',
      'mjs',
      'cjs',
      'ts',
      'tsx',
      'jsx',
      'py',
      'rs',
      'go',
      'java',
      'c',
      'cpp',
      'h',
      'sql',
      'sh',
      'ps1',
      'bat',
    ].includes(ext)
  ) {
    return 'data'
  }
  if (
    ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'ico', 'avif', 'mp4', 'webm', 'mov', 'mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(
      ext,
    )
  ) {
    return 'img'
  }
  return 'other'
}

export function getFileBadgeClass(extRaw: string | null | undefined): string {
  return `pill file-pill file-pill-${getFileBadgeKind(extRaw)}`
}

export function formatExtLabel(extRaw: string | null | undefined): string {
  const ext = normalizeExt(extRaw)
  return ext ? `.${ext}` : 'file'
}

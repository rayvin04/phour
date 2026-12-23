import { describe, expect, it } from 'vitest'
import {
  extFromFileName,
  formatExtLabel,
  getFileBadgeClass,
  getFileBadgeKind,
  normalizeExt,
} from '../file-badges'

describe('file-badges', () => {
  it('normalizes extensions and extracts from filenames', () => {
    expect(normalizeExt('.MD')).toBe('md')
    expect(normalizeExt('  .Docx ')).toBe('docx')
    expect(extFromFileName('notes.txt')).toBe('txt')
    expect(extFromFileName('archive.tar.gz')).toBe('gz')
    expect(extFromFileName('README')).toBe('')
  })

  it('maps file types to semantic color badge classes', () => {
    expect(getFileBadgeKind('md')).toBe('md')
    expect(getFileBadgeKind('txt')).toBe('txt')
    expect(getFileBadgeKind('docx')).toBe('docx')
    expect(getFileBadgeKind('pdf')).toBe('pdf')
    expect(getFileBadgeKind('ts')).toBe('data')
    expect(getFileBadgeKind('html')).toBe('data')
    expect(getFileBadgeKind('png')).toBe('img')
    expect(getFileBadgeKind('mp4')).toBe('img')
    expect(getFileBadgeKind('bin')).toBe('other')

    expect(getFileBadgeClass('pdf')).toBe('pill file-pill file-pill-pdf')
    expect(formatExtLabel('docx')).toBe('.docx')
    expect(formatExtLabel('')).toBe('file')
  })
})

import { describe, expect, it } from 'vitest'
import { fileNameOf } from '@/api/files'

describe('fileNameOf (Content-Disposition)', () => {
  it('reads a bare or quoted file name', () => {
    expect(fileNameOf('attachment; filename=statement-2026-08.pdf')).toBe('statement-2026-08.pdf')
    expect(fileNameOf('attachment; filename="energy 2026-09.csv"')).toBe('energy 2026-09.csv')
    expect(fileNameOf('attachment; filename="say \\"hi\\".csv"')).toBe('say "hi".csv')
  })

  it('prefers the UTF-8 name when there is one', () => {
    expect(fileNameOf(`attachment; filename="?cole.pdf"; filename*=UTF-8''%C3%89cole.pdf`)).toBe('École.pdf')
  })

  it('has none without a file name', () => {
    expect(fileNameOf('')).toBeNull()
    expect(fileNameOf('inline')).toBeNull()
  })
})

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadTmBuilds, withBuilds } from '../src/build/tm-builds.js'
import type { TmEntry } from '../src/manifest.js'

const A = '2026-10-17T03:12:39.241Z'
const B = '2026-11-01T03:23:40.359Z'
const C = '2026-12-01T03:31:08.554Z'
const entry = (built: string, builds?: unknown): TmEntry => ({
  locale: 'tr_TR', slug: 'tr', url: 'u', bytes: 1, bytesUncompressed: 1, sha512: 's', units: 1, built, projects: [],
  ...(builds === undefined ? {} : { builds: builds as string[] }),
})

describe('withBuilds', () => {
  it('starts with the own date', () => expect(withBuilds(entry(A), undefined).builds).toEqual([A]))
  it('joins the committed dates, the previous list and the own date, oldest first', () =>
    expect(withBuilds(entry(C), entry(B, [B]), [A]).builds).toEqual([A, B, C]))
  it('takes the built of a previous manifest without a list', () =>
    expect(withBuilds(entry(C), entry(B)).builds).toEqual([B, C]))
  it('lists each date once', () => expect(withBuilds(entry(B), entry(B, [A, B]), [A, B]).builds).toEqual([A, B]))
  it('keeps the committed dates without a previous manifest', () =>
    expect(withBuilds(entry(C), undefined, [A, B]).builds).toEqual([A, B, C]))
  it('ignores a malformed previous list', () => {
    expect(withBuilds(entry(C), entry(B, 'x')).builds).toEqual([B, C])
    expect(withBuilds(entry(C), entry(B, [A, 5, 'x'])).builds).toEqual([A, B, C])
  })
})

describe('loadTmBuilds', () => {
  it('reads the committed file: sorted, unique dates of locales that had a TM', () => {
    const m = loadTmBuilds(join(import.meta.dirname, '..'))
    expect([...m.keys()]).toEqual(['hi_IN', 'nl_NL', 'tr_TR'])
    for (const d of m.values()) expect(d).toEqual([...new Set(d)].sort())
  })
  it('refuses a value that is not a build date', () => {
    const root = mkdtempSync(join(tmpdir(), 'tm-builds-'))
    mkdirSync(join(root, 'data'))
    writeFileSync(join(root, 'data', 'tm-builds.json'), JSON.stringify({ locales: { tr_TR: ['2026-10-17'] } }))
    expect(() => loadTmBuilds(root)).toThrow(/tr_TR/)
  })
})

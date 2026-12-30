import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { TmEntry } from '../manifest.js'

/** Per WordPress locale code, the `built` values its TM was published with. */
export type TmBuilds = Map<string, string[]>

const DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
const isDate = (v: unknown): v is string => typeof v === 'string' && DATE_RE.test(v)

/** Throws on a bad file: a date lost here would be missing from the manifest without a sign. */
export function loadTmBuilds(root: string): TmBuilds {
  const data = JSON.parse(readFileSync(join(root, 'data', 'tm-builds.json'), 'utf8')) as { locales: Record<string, unknown> }
  return new Map(Object.entries(data.locales).map(([code, dates]) => {
    if (!Array.isArray(dates) || !dates.every(isDate)) throw new Error(`data/tm-builds.json: ${code} is not a list of build dates`)
    return [code, dates]
  }))
}

/**
 * The entry with every date its locale's TM was ever published with. polyglots
 * finds the rows it once fetched by these dates, compared as exact text, so
 * none may be dropped. The committed dates cover a rebuild that has no
 * previous manifest; the previous entry's own `built` covers a manifest from
 * before the list existed.
 */
export function withBuilds(entry: TmEntry, previous: TmEntry | undefined, committed: string[] = []): TmEntry {
  const listed: unknown = previous?.builds
  const dates = [...committed, ...(Array.isArray(listed) ? listed : []), previous?.built].filter(isDate)
  const builds = [...new Set([...dates, entry.built])].sort()
  return { ...entry, builds }
}

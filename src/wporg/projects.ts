import { z } from 'zod'
import { PATH_RE } from '../paths.js'
import type { HttpClient } from './client.js'
import { apiUrl, rootApiUrl } from './urls.js'

/**
 * One row of projects.json: every translate.wordpress.org project outside
 * plugins and themes. `translatable` is absent for a project the walk did not
 * open (the old wp branches); `active` is present only as false.
 */
export interface ProjectRow { path: string; name: string; parent?: string; translatable?: boolean; active?: false }
export type WalkResult = { ok: true; projects: ProjectRow[]; requests: number } | { ok: false; error: string; requests: number }

export const PROJECTS_SCHEMA = 1
/** A runaway guard: today's walk lists about 105 projects. */
export const MAX_PROJECTS = 2000
const SKIP = new Set(['wp-plugins', 'wp-themes', 'disabled', 'waiting'])
/** Under wp only wp/dev is opened: each old branch would cost several requests. */
const WP_OPEN = new Set(['wp/dev'])

const Sub = z.object({ path: z.string(), name: z.string(), active: z.union([z.number(), z.boolean(), z.string()]).nullable().optional() })
const RootSchema = z.array(Sub)
const NodeSchema = z.object({ translation_sets: z.array(z.unknown()), sub_projects: z.array(Sub) })

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' }

/** The entities GlotPress project names carry; anything else stays as written. */
export function decodeEntities(s: string): string {
  return s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (m, dec: string | undefined, hex: string | undefined, name: string | undefined) => {
    if (name) return NAMED[name.toLowerCase()] ?? m
    const cp = dec ? Number(dec) : parseInt(hex!, 16)
    return cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : m
  })
}

const isActive = (v: unknown) => v === 1 || v === true || v === '1'

function parse<T>(schema: z.ZodType<T>, body: Buffer): T | undefined {
  try {
    const r = schema.safeParse(JSON.parse(body.toString('utf8')))
    return r.success ? r.data : undefined
  } catch {
    return undefined
  }
}

/**
 * Walks the project tree. Any failed request, malformed answer or suspicious
 * path fails the whole walk: a partial list must never replace a full one.
 */
export async function walkProjects(client: HttpClient): Promise<WalkResult> {
  let requests = 0
  const rows = new Map<string, ProjectRow>()
  const fail = (error: string): WalkResult => ({ ok: false, error, requests })
  const add = (row: ProjectRow): string | undefined => {
    if (!PATH_RE.test(row.path)) return `not a project path: ${JSON.stringify(row.path.slice(0, 200))}`
    if (rows.has(row.path)) return `listed twice: ${row.path}`
    if (rows.size >= MAX_PROJECTS) return `more than ${MAX_PROJECTS} projects`
    rows.set(row.path, row)
    return undefined
  }

  requests++
  const r = await client.get(rootApiUrl())
  if (!r.ok) return fail(`/api/projects/: ${r.error}`)
  const top = parse(RootSchema, r.body)
  if (!top) return fail('/api/projects/: not a project list')

  const open = async (path: string): Promise<string | undefined> => {
    requests++
    const res = await client.get(apiUrl(path))
    if (!res.ok) return `${path}: ${res.error}`
    const n = parse(NodeSchema, res.body)
    if (!n) return `${path}: answer has no translation_sets or sub_projects`
    rows.get(path)!.translatable = n.translation_sets.length > 0
    for (const s of n.sub_projects) {
      if (!s.path.startsWith(path + '/') || s.path.slice(path.length + 1).includes('/')) return `${path}: child ${JSON.stringify(s.path.slice(0, 200))} is not directly under it`
      const err = add({ path: s.path, name: decodeEntities(s.name), parent: path, ...(isActive(s.active) ? {} : { active: false as const }) })
      if (err) return err
      if (path === 'wp' && !WP_OPEN.has(s.path)) continue
      const deeper = await open(s.path)
      if (deeper) return deeper
    }
    return undefined
  }

  // The root answer omits `active` for live projects (bbpress, glotpress), so top-level rows count as active.
  for (const t of top) {
    if (SKIP.has(t.path)) continue
    const err = add({ path: t.path, name: decodeEntities(t.name) })
    if (err) return fail(err)
    if (t.path.includes('/')) return fail(`top-level path ${JSON.stringify(t.path)} has a slash`)
    const walked = await open(t.path)
    if (walked) return fail(walked)
  }
  const projects = [...rows.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)).map(ordered)
  return { ok: true, projects, requests }
}

/** A fixed key order, so the same list always gives the same bytes. */
function ordered(p: ProjectRow): ProjectRow {
  return {
    path: p.path, name: p.name,
    ...(p.parent !== undefined ? { parent: p.parent } : {}),
    ...(p.translatable !== undefined ? { translatable: p.translatable } : {}),
    ...(p.active === false ? { active: false as const } : {}),
  }
}

/** No date inside: the bytes, and so the sha512, change only when the list does. */
export function projectsAsset(projects: ProjectRow[]): Buffer {
  return Buffer.from(JSON.stringify({ schema: PROJECTS_SCHEMA, projects: projects.map(ordered) }, null, 2) + '\n')
}

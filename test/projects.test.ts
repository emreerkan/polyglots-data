import { describe, expect, it } from 'vitest'
import { decodeEntities, MAX_PROJECTS, projectsAsset, walkProjects } from '../src/wporg/projects.js'
import type { HttpClient } from '../src/wporg/client.js'
import { apiUrl, rootApiUrl } from '../src/wporg/urls.js'

const sets = (n: number) => Array.from({ length: n }, () => ({ locale: 'tr', slug: 'default' }))
const node = (subs: Array<{ path: string; name: string; active?: number }>, translatable = 0) =>
  Buffer.from(JSON.stringify({ translation_sets: sets(translatable), sub_projects: subs.map((s) => ({ id: 1, slug: s.path.split('/').at(-1), description: '', ...s })) }))

function client(files: Record<string, Buffer | number>): HttpClient & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    async get(url) {
      calls.push(url)
      const f = files[url]
      if (f === undefined || typeof f === 'number') return { ok: false, status: typeof f === 'number' ? f : 404, error: `HTTP ${f ?? 404}` }
      return { ok: true, status: 200, body: f }
    },
  }
}

const root = Buffer.from(JSON.stringify([
  { path: 'meta', name: 'Meta', active: 1 },
  { path: 'bbpress', name: 'bbPress' }, // the root omits active for live projects
  { path: 'wp-plugins', name: 'Plugins', active: 1 },
  { path: 'wp-themes', name: 'Themes', active: 1 },
  { path: 'disabled', name: 'Disabled Projects', active: 0 },
  { path: 'waiting', name: 'Waiting', active: 1 },
  { path: 'wp', name: 'WordPress', active: 1 },
]))
const site = () => ({
  [rootApiUrl()]: root,
  [apiUrl('meta')]: node([{ path: 'meta/rosetta', name: 'Rosetta', active: 1 }, { path: 'meta/wp15', name: 'WP15' }]),
  [apiUrl('meta/rosetta')]: node([], 3),
  [apiUrl('meta/wp15')]: node([], 1),
  [apiUrl('bbpress')]: node([{ path: 'bbpress/2.6.x', name: 'bbPress 2.6.x', active: 1 }]),
  [apiUrl('bbpress/2.6.x')]: node([], 2),
  [apiUrl('wp')]: node([{ path: 'wp/dev', name: 'Development', active: 1 }, { path: 'wp/6.9.x', name: '6.9.x', active: 1 }, { path: 'wp/4.6.x', name: '4.6.x' }]),
  [apiUrl('wp/dev')]: node([{ path: 'wp/dev/admin', name: 'Administration', active: 1 }], 5),
  [apiUrl('wp/dev/admin')]: node([{ path: 'wp/dev/admin/network', name: 'Network Admin', active: 1 }], 5),
  [apiUrl('wp/dev/admin/network')]: node([], 5),
})

describe('walkProjects', () => {
  it('lists every project outside plugins and themes, sorted, with parents and flags', async () => {
    const c = client(site())
    const r = await walkProjects(c)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.projects).toEqual([
      { path: 'bbpress', name: 'bbPress', translatable: false },
      { path: 'bbpress/2.6.x', name: 'bbPress 2.6.x', parent: 'bbpress', translatable: true },
      { path: 'meta', name: 'Meta', translatable: false },
      { path: 'meta/rosetta', name: 'Rosetta', parent: 'meta', translatable: true },
      { path: 'meta/wp15', name: 'WP15', parent: 'meta', translatable: true, active: false },
      { path: 'wp', name: 'WordPress', translatable: false },
      { path: 'wp/4.6.x', name: '4.6.x', parent: 'wp', active: false },
      { path: 'wp/6.9.x', name: '6.9.x', parent: 'wp' },
      { path: 'wp/dev', name: 'Development', parent: 'wp', translatable: true },
      { path: 'wp/dev/admin', name: 'Administration', parent: 'wp/dev', translatable: true },
      { path: 'wp/dev/admin/network', name: 'Network Admin', parent: 'wp/dev/admin', translatable: true },
    ])
    expect(r.requests).toBe(10)
    expect(c.calls.some((u) => /wp-plugins|wp-themes|disabled|waiting|6\.9\.x|4\.6\.x/.test(u))).toBe(false)
  })

  it('fails as a whole when any request fails', async () => {
    const r = await walkProjects(client({ ...site(), [apiUrl('meta/wp15')]: 500 }))
    expect(r).toMatchObject({ ok: false })
    if (!r.ok) expect(r.error).toContain('meta/wp15')
  })

  it('fails on an answer that is not JSON or has no sub_projects', async () => {
    expect((await walkProjects(client({ ...site(), [apiUrl('meta')]: Buffer.from('<html>') }))).ok).toBe(false)
    expect((await walkProjects(client({ ...site(), [apiUrl('meta')]: Buffer.from('{"translation_sets":[]}') }))).ok).toBe(false)
    expect((await walkProjects(client({ ...site(), [rootApiUrl()]: Buffer.from('{}') }))).ok).toBe(false)
  })

  it('fails on a child path outside its parent, a bad path, or a duplicate', async () => {
    const bad = (subs: Array<{ path: string; name: string; active?: number }>) => walkProjects(client({ ...site(), [apiUrl('meta')]: node(subs) }))
    expect((await bad([{ path: 'wp/x', name: 'X', active: 1 }])).ok).toBe(false)
    expect((await bad([{ path: 'meta/../x', name: 'X', active: 1 }])).ok).toBe(false)
    expect((await bad([{ path: 'meta/Up', name: 'X', active: 1 }])).ok).toBe(false)
    expect((await bad([{ path: 'meta/rosetta', name: 'R', active: 1 }, { path: 'meta/rosetta', name: 'R', active: 1 }])).ok).toBe(false)
  })

  it('stops at MAX_PROJECTS instead of walking without end', async () => {
    const many = Array.from({ length: MAX_PROJECTS + 1 }, (_, i) => ({ path: `meta/p${i}`, name: `P${i}`, active: 1 }))
    const files: Record<string, Buffer> = { ...site(), [apiUrl('meta')]: node(many) }
    for (const p of many) files[apiUrl(p.path)] = node([], 1)
    const r = await walkProjects(client(files))
    expect(r.ok).toBe(false)
  })

  it('decodes HTML entities in names', async () => {
    const r = await walkProjects(client({ ...site(), [apiUrl('meta')]: node([{ path: 'meta/rosetta', name: 'Rosetta &amp; Co &#8211; &#x2019;s', active: 1 }]) }))
    expect(r.ok && r.projects.find((p) => p.path === 'meta/rosetta')?.name).toBe('Rosetta & Co – ’s')
  })
})

describe('decodeEntities', () => {
  it('decodes the common named and numeric entities and leaves unknown ones', () => {
    expect(decodeEntities('a &lt;b&gt; &quot;c&quot; &#039;d&#39; &nbsp;&hellip;&ndash;&mdash;&unknown; &#99999999;')).toBe('a <b> "c" \'d\' \u00a0…–—&unknown; &#99999999;')
  })
})

describe('projectsAsset', () => {
  it('writes the agreed shape, with no date, so the bytes change only with the list', () => {
    const list = [{ path: 'meta', name: 'Meta', translatable: false }]
    const b = projectsAsset(list)
    expect(JSON.parse(b.toString('utf8'))).toEqual({ schema: 1, projects: list })
    expect(projectsAsset(list).equals(b)).toBe(true)
  })
})

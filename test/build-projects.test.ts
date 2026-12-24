import { describe, expect, it } from 'vitest'
import type { Previous } from '../src/build/previous.js'
import { runBuild, type BuildInput } from '../src/build/run.js'
import { selfCheck } from '../src/build/selfcheck.js'
import { sha512 } from '../src/build/state.js'
import { releaseUrl, type ProjectsEntry } from '../src/manifest.js'
import type { HttpClient } from '../src/wporg/client.js'
import { projectsAsset } from '../src/wporg/projects.js'
import { apiUrl, rootApiUrl } from '../src/wporg/urls.js'

const now = new Date('2026-12-23T03:00:00Z')
const TAG = 'data-20261223-030000'
const OLD = 'data-20261201-031700'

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
const j = (v: unknown) => Buffer.from(JSON.stringify(v))
/** A site with `n` projects under meta. */
function site(n: number): Record<string, Buffer> {
  const subs = Array.from({ length: n }, (_, i) => ({ path: `meta/p${i}`, name: `P${i}`, active: 1 }))
  const files: Record<string, Buffer> = {
    [rootApiUrl()]: j([{ path: 'meta', name: 'Meta', active: 1 }]),
    [apiUrl('meta')]: j({ translation_sets: [], sub_projects: subs }),
  }
  for (const s of subs) files[apiUrl(s.path)] = j({ translation_sets: [{}], sub_projects: [] })
  return files
}
const listOf = (n: number) => [
  { path: 'meta', name: 'Meta', translatable: false },
  ...Array.from({ length: n }, (_, i) => ({ path: `meta/p${i}`, name: `P${i}`, parent: 'meta', translatable: true })).sort((a, b) => (a.path < b.path ? -1 : 1)),
]
const entryFor = (n: number, tag = OLD): ProjectsEntry => {
  const b = projectsAsset(listOf(n))
  return { url: releaseUrl(tag, 'projects.json'), bytes: b.length, sha512: sha512(b), schema: 1, count: n + 1 }
}
const empty = { root: '/x', core: ['wp/dev'], locales: new Map() }
const previous = (projects?: ProjectsEntry): Previous => ({
  first: false, problems: [], units: new Map(), state: { schema: 1, locales: {} },
  index: { schema: 1, generated: '2026-12-01T03:17:00.000Z', tm: [], rules: [], ...(projects ? { projects } : {}) },
})
const input = (over: Partial<BuildInput> = {}): BuildInput => ({
  repo: empty, wp: new Map(), previous: previous(), rebuild: [], force: false, accept: new Set(), tag: TAG,
  toolVersion: 'abc', minPolyglots: '1.0.0', rules: new Map(), now, ...over,
})

describe('runBuild: projects.json', () => {
  it('does not walk without walkProjects, and carries the previous entry forward', async () => {
    const c = client(site(3))
    const r = await runBuild(input({ previous: previous(entryFor(3)) }), c)
    expect(c.calls).toEqual([])
    expect(r.manifest.projects).toEqual(entryFor(3))
    expect(r.assets.has('projects.json')).toBe(false)
    expect(r.publish).toBe(false)
  })

  it('leaves the key out with no walk and no previous list', async () => {
    const r = await runBuild(input(), client({}))
    expect(r.manifest).not.toHaveProperty('projects')
  })

  it('publishes a first list as an asset of this release and passes the self-check', async () => {
    const r = await runBuild(input({ walkProjects: true }), client(site(3)))
    expect(r.manifest.projects).toEqual(entryFor(3, TAG))
    expect(r.assets.get('projects.json')).toEqual(projectsAsset(listOf(3)))
    expect(r.publish).toBe(true)
    expect(r.warnings).toEqual([])
    expect(selfCheck(r.assets, r.manifest, r.state, TAG)).toEqual([])
  })

  it('keeps the previous entry, and does not publish, when the walked list is the same', async () => {
    const r = await runBuild(input({ walkProjects: true, previous: previous(entryFor(3)) }), client(site(3)))
    expect(r.manifest.projects).toEqual(entryFor(3))
    expect(r.assets.has('projects.json')).toBe(false)
    expect(r.publish).toBe(false)
  })

  it('publishes when only the list changed', async () => {
    const r = await runBuild(input({ walkProjects: true, previous: previous(entryFor(3)) }), client(site(4)))
    expect(r.manifest.projects).toEqual(entryFor(4, TAG))
    expect(r.publish).toBe(true)
  })

  it('keeps the previous list and warns, never red, when the walk fails', async () => {
    const r = await runBuild(input({ walkProjects: true, previous: previous(entryFor(3)) }), client({ ...site(3), [apiUrl('meta/p1')]: 500 }))
    expect(r.manifest.projects).toEqual(entryFor(3))
    expect(r.red).toEqual([])
    expect(r.warnings.join('\n')).toMatch(/projects\.json.*meta\/p1/)
    expect(r.publish).toBe(false)
  })

  it('leaves the key out when the walk fails with no previous list', async () => {
    const r = await runBuild(input({ walkProjects: true }), client({}))
    expect(r.manifest).not.toHaveProperty('projects')
    expect(r.warnings.length).toBe(1)
  })

  it('refuses a list more than 10% shorter than the previous one', async () => {
    const r = await runBuild(input({ walkProjects: true, previous: previous(entryFor(20)) }), client(site(17)))
    expect(r.manifest.projects).toEqual(entryFor(20))
    expect(r.warnings.join('\n')).toMatch(/shorter/)
  })

  it('ignores a malformed previous entry', async () => {
    const bad = previous({ url: 'x' } as unknown as ProjectsEntry)
    const r = await runBuild(input({ previous: bad }), client({}))
    expect(r.manifest).not.toHaveProperty('projects')
  })

  it('self-check catches a projects.json that does not match its entry', async () => {
    const r = await runBuild(input({ walkProjects: true }), client(site(3)))
    r.assets.set('projects.json', projectsAsset(listOf(2)))
    expect(selfCheck(r.assets, r.manifest, r.state, TAG).join('\n')).toMatch(/projects\.json/)
  })
})

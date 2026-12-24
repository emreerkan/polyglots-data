/**
 * Compares the published projects.json with core/tm.yaml and writes one issue
 * per active meta project that core does not have to --out, as JSON. It opens
 * nothing itself: the Build workflow does that, in a step of its own that is
 * the only one with a token.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { sha512 } from '../build/state.js'
import { missingMeta, newProjectIssue } from '../check/new-projects.js'
import { loadRepo } from '../config/load.js'
import { loadWpLocales } from '../locales.js'
import { LATEST, type Manifest } from '../manifest.js'
import { parseProjectApi } from '../wporg/api.js'
import { createClient } from '../wporg/client.js'
import { PROJECTS_SCHEMA, type ProjectRow } from '../wporg/projects.js'
import { apiUrl } from '../wporg/urls.js'

const { values } = parseArgs({ options: { out: { type: 'string', default: 'dist/new-projects.json' } } })
const root = process.cwd()
const wp = loadWpLocales(root)
const { repo, issues } = loadRepo(root, wp)
if (issues.length) throw new Error(issues.map((i) => `${i.file}: ${i.message}`).join('\n'))

const github = createClient({ host: 'github.com', delayMs: 0 })
const read = async (url: string): Promise<Buffer> => {
  const r = await github.get(url)
  if (!r.ok) throw new Error(`${url}: ${r.error}`)
  return r.body
}
const entry = (JSON.parse((await read(`${LATEST}/index.json`)).toString('utf8')) as Manifest).projects
if (!entry) throw new Error('the latest release has no projects.json')
const bytes = await read(entry.url)
if (sha512(bytes) !== entry.sha512) throw new Error(`${entry.url}: does not match its checksum in index.json`)
const list = JSON.parse(bytes.toString('utf8')) as { schema: number; projects: ProjectRow[] }
if (list.schema !== PROJECTS_SCHEMA) throw new Error(`projects.json has schema ${list.schema}, not ${PROJECTS_SCHEMA}`)

const tmLocales = [...repo.locales.values()].filter((l) => l.tm && wp.has(l.code)).map((l) => ({ code: l.code, ...wp.get(l.code)! }))
const wporg = createClient()
const out = []
for (const p of missingMeta(list.projects, repo.core)) {
  const r = await wporg.get(apiUrl(p.path))
  const parsed = r.ok ? parseProjectApi(r.body) : undefined
  out.push(newProjectIssue(p, parsed?.ok ? parsed.sets : undefined, tmLocales))
}
mkdirSync(dirname(values.out!), { recursive: true })
writeFileSync(values.out!, JSON.stringify(out, null, 2) + '\n')
console.log(out.length ? `Not in core/tm.yaml: ${out.map((i) => i.path).join(', ')}` : 'core/tm.yaml has every active meta project.')

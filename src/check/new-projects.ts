import type { SetInfo } from '../wporg/api.js'
import type { ProjectRow } from '../wporg/projects.js'
import { esc } from '../summary.js'
import { MIN_PERCENT } from './new-paths.js'

/** Only meta: patterns/core is demo text, and wp and apps have old branches that never belong in a TM. */
const PREFIX = 'meta/'

export interface NewProjectIssue { path: string; title: string; body: string }

/** Active, translatable meta projects that core/tm.yaml does not have. */
export function missingMeta(projects: ProjectRow[], core: string[]): ProjectRow[] {
  const have = new Set(core)
  return projects.filter((p) => p.path.startsWith(PREFIX) && p.translatable === true && p.active !== false && !have.has(p.path))
}

/**
 * The issue for one project. The title is how a later run finds it again, so
 * it holds the path only. `sets` is undefined when the numbers could not be
 * read: the project is still worth an issue.
 */
export function newProjectIssue(p: ProjectRow, sets: SetInfo[] | undefined, tmLocales: Array<{ code: string; slug: string; set: string }>): NewProjectIssue {
  const lines = [`translate.wordpress.org has an active meta project that \`core/tm.yaml\` does not: [${esc(p.name)}](https://translate.wordpress.org/projects/${p.path}/).`, '']
  if (sets) {
    const strings = Math.max(0, ...sets.map((s) => s.allCount))
    lines.push(
      '| | |', '|---|---|',
      `| Strings | ${strings.toLocaleString('en')} |`,
      `| Locales at ${MIN_PERCENT}% or more | ${sets.filter((s) => s.percent >= MIN_PERCENT).length} |`,
      `| Locales with approved strings | ${sets.filter((s) => s.currentCount > 0).length} |`,
      ...tmLocales.map((l) => `| ${esc(l.code)} | ${sets.find((s) => s.locale === l.slug && s.slug === l.set)?.percent ?? 0}% |`),
    )
  } else lines.push('Its numbers could not be read in this run.')
  lines.push('', `To add it, put \`- path: ${p.path}\` in \`core/tm.yaml\` and close this issue. Remove it from any \`locales/*/tm.yaml\` that lists it.`,
    'To leave it out, close this issue. The check does not open a second one for the same project.')
  return { path: p.path, title: `New meta project: ${p.path}`, body: lines.join('\n') + '\n' }
}

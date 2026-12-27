import type { LocaleData } from '../config/load.js'

const HEADER = '| Locale | TM | Rules |'

const rowOf = (l: LocaleData): string => `| ${l.code} | ${l.tm ? 'yes' : '–'} | ${l.rulesFile ? (l.meta?.rules.status ?? 'draft') : '–'} |`

/**
 * Where the README's locale table differs from the locale files, one line for
 * each row to change. The build only warns: a contributor may not edit the
 * README, so neither their pull request nor a release can wait for it.
 */
export function readmeWarnings(readme: string, locales: Iterable<LocaleData>): string[] {
  const lines = readme.split(/\r?\n/).map((l) => l.trim())
  const start = lines.indexOf(HEADER)
  if (start === -1) return [`README.md: no locale table, which starts with "${HEADER}"`]
  const rows = new Map<string, string>()
  const warnings: string[] = []
  // The header is followed by its separator row.
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith('|')) break
    const code = line.split('|')[1]?.trim() ?? ''
    if (rows.has(code)) warnings.push(`README.md: the locale table lists ${code} twice`)
    rows.set(code, line)
  }
  for (const l of [...locales].sort((a, b) => (a.code < b.code ? -1 : 1))) {
    const want = rowOf(l)
    const have = rows.get(l.code)
    rows.delete(l.code)
    if (have === undefined) warnings.push(`README.md: the locale table has no row for ${l.code}; add "${want}"`)
    else if (have !== want) warnings.push(`README.md: the locale table has "${have}"; change it to "${want}"`)
  }
  for (const code of rows.keys()) warnings.push(`README.md: the locale table lists ${code}, which has no folder in locales/`)
  return warnings
}

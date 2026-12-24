import { glossaryAlternatives } from 'polyglots/dist/audit/rules/index.js'
import { applyFixPatterns, customFindings, isSkipFinding } from 'polyglots/dist/rules/custom.js'
import { parseLocaleRules, type LocalePattern } from 'polyglots/dist/rules/load.js'
import { parseGlossaryCsv } from 'polyglots/dist/wporg/glossary.js'
import type { Finding } from '../findings.js'
import { manifestSlug, type WpLocale } from '../locales.js'
import type { HttpClient } from '../wporg/client.js'
import { glossaryExportUrl } from '../wporg/urls.js'

/** polyglots keeps mistakes and patterns in one list. */
const patternsOf = (rules: string): LocalePattern[] => parseLocaleRules(rules, 'rules.yaml').patterns ?? []

/**
 * The translations in a locale's glossary that its own mistakes and patterns
 * match, one line each. polyglots checks every translation against both, so a
 * match means that no wording of that term passes. The matching is
 * polyglots' own, with the glossary term as the source string.
 */
export function compareWithGlossary(rules: string, csv: string, loc: WpLocale): string[] {
  // An error or login page can come back with a 200.
  if (!/^\uFEFF?"?en"?,/i.test(csv)) throw new Error('not a glossary export')
  const locale = manifestSlug(loc)
  const patterns = patternsOf(rules)
  const lines = new Set<string>()
  for (const { sourceTerm, translation } of parseGlossaryCsv(csv, locale)) {
    // The whole entry, then each wording it lists, for a regex tied to the start or the end.
    for (const text of new Set([translation, ...glossaryAlternatives(translation)])) {
      const entry = { msgid: sourceTerm, msgstr: [text] }
      const messages = customFindings(entry, patterns, locale).filter((f) => !isSkipFinding(f)).map((f) => f.message)
      const fixed = applyFixPatterns(entry, patterns, locale)
      if (fixed) messages.push(`would be changed to "${fixed.forms[0]}" (${fixed.notes.join('; ')})`)
      for (const m of messages) lines.add(`glossary "${sourceTerm}" = "${translation}": ${m}`)
    }
  }
  return [...lines]
}

/**
 * Warnings only: some matches are fine, such as a name that the glossary keeps
 * in English, and a glossary that cannot be fetched is not the rules file's
 * fault. One request, none when the file has nothing to compare.
 */
export async function glossaryFindings(rules: string, loc: WpLocale, client: HttpClient): Promise<Finding[]> {
  const warning = (message: string): Finding => ({ level: 'warning', check: 'glossary', message })
  try {
    if (patternsOf(rules).length === 0) return []
    const r = await client.get(glossaryExportUrl(loc))
    if (!r.ok) return [warning(`not compared with the glossary: ${r.error}`)]
    return compareWithGlossary(rules, r.body.toString('utf8'), loc).map(warning)
  } catch (err) {
    return [warning(`not compared with the glossary: ${err instanceof Error ? err.message : String(err)}`)]
  }
}

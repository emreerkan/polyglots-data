// The parts of the pinned polyglots used here as modules. It ships no types.

declare module 'polyglots/dist/rules/load.js' {
  export interface LocalePattern { kind?: string; level?: string }
  export function parseLocaleRules(text: string, path: string): { patterns?: LocalePattern[] }
}

declare module 'polyglots/dist/rules/custom.js' {
  import type { LocalePattern } from 'polyglots/dist/rules/load.js'
  interface Entry { msgid: string; msgstr: string[] }
  interface CustomFinding { rule: string; severity: string; message: string }
  export function customFindings(entry: Entry, patterns: LocalePattern[], locale: string): CustomFinding[]
  export function applyFixPatterns(entry: Entry, patterns: LocalePattern[], locale: string): { forms: string[]; notes: string[] } | undefined
  export function isSkipFinding(finding: CustomFinding): boolean
}

declare module 'polyglots/dist/audit/rules/index.js' {
  export function glossaryAlternatives(translation: string): string[]
}

declare module 'polyglots/dist/wporg/glossary.js' {
  export interface GlossaryEntry { sourceTerm: string; translation: string }
  export function parseGlossaryCsv(text: string, locale: string): GlossaryEntry[]
}

import YAML, { isMap, isScalar, isSeq, type Document } from 'yaml'

/**
 * The oldest rules schema the manifest still serves. A rules file newer than
 * this is also published at every schema from here up to its own, so a
 * client that cannot read the newest file keeps getting updates. Raise it
 * when the clients that read only the older schema are gone.
 */
export const OLDEST_SCHEMA = 2

/**
 * The first polyglots release that reads each schema: the minPolyglots of a
 * row at that schema. A schema missing here is new with the pinned version,
 * and its rows take the pin.
 */
export const SCHEMA_MIN_POLYGLOTS: Readonly<Record<number, string>> = { 2: '1.0.0', 3: '1.2.0', 4: '1.13.0', 5: '1.15.0' }

/**
 * Later polyglots releases that a file needs for what it says, not for its
 * schema. Before 1.8.0 the rules check, which also runs when a client loads
 * the file, read any non-ASCII letter in a dateTime.formats value as an
 * unknown PHP date letter and refused the file ("G:i น."). Such a row takes
 * 1.8.0, so an older client takes the schema 2 row instead.
 */
const FEATURE_MIN_POLYGLOTS: ReadonlyArray<{ version: string; needs: (rules: unknown) => boolean }> = [
  {
    version: '1.8.0',
    needs: (rules) => {
      const formats = (rules as { dateTime?: { formats?: Record<string, unknown> } } | null)?.dateTime?.formats
      // An escaped letter ("\น") was always text; drop those, then the ASCII, and look for a letter.
      const unescaped = (v: unknown) => typeof v === 'string' ? v.replace(/\\./gsu, '').replace(/[\x00-\x7F]/gu, '') : ''
      return Object.values(formats ?? {}).some((v) => /\p{L}/u.test(unescaped(v)))
    },
  },
]

export function minPolyglotsFor(schema: number, pin: string, text?: string): string {
  let min = SCHEMA_MIN_POLYGLOTS[schema] ?? pin
  if (text === undefined) return min
  const rules: unknown = YAML.parse(text)
  for (const f of FEATURE_MIN_POLYGLOTS) if (f.needs(rules) && compareVersions(f.version, min) > 0) min = f.version
  return min
}

function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0)
  return 0
}

export interface Downlevel { schema: number; bytes: Buffer }

/** The rule names schema 3 added; a schema 2 reader refuses them in rules.enable and rules.disable. */
const SCHEMA_3_RULES = ['date-format', 'name-order']
const NBSP = ' '
const CLOCK_24H_FIND = '(?<![A-Za-z\\\\])[gh]:i(?![A-Za-z])'

interface Pattern { text?: string; find?: string; level?: string; note?: string; when?: { source?: string; notSource?: string } }

/**
 * Every older schema this file is also published at, from OLDEST_SCHEMA up
 * to one below its own, each as the bytes to publish. Comments are kept, and
 * each lowered file opens with one header that names the file to edit. A
 * file at OLDEST_SCHEMA or below has none; a schema this build cannot lower
 * throws, and the build reports it.
 */
export function downlevels(text: string, schema: number): Downlevel[] {
  const out: Downlevel[] = []
  const doc = YAML.parseDocument(text)
  if (doc.errors.length) throw new Error(`rules file does not parse: ${doc.errors[0]!.message}`)
  for (let s = schema; s > OLDEST_SCHEMA; s--) {
    const step = STEPS[s]
    if (!step) throw new Error(`no conversion from rules schema ${s} to ${s - 1}`)
    step(doc, schema)
    doc.set('schema', s - 1)
    const lowered = doc.clone()
    const header = ` Generated from the schema ${schema} file for polyglots releases that read schema ${s - 1}.\n Edit the schema ${schema} file, not this one.`
    lowered.commentBefore = lowered.commentBefore ? `${header}\n\n${lowered.commentBefore}` : header
    out.unshift({ schema: s - 1, bytes: Buffer.from(lowered.toString({ lineWidth: 0 })) })
  }
  return out
}

/** Each step lowers the document from its key schema by one; origin is the hand-written file's schema. */
const STEPS: Readonly<Record<number, (doc: Document, origin: number) => void>> = { 5: fiveToFour, 4: fourToThree, 3: threeToTwo }

/**
 * Schema 5 to 4: existingTranslations goes. It has no schema 4 form: an older
 * client trusts the approved translations, as it did before the key existed.
 */
function fiveToFour(doc: Document): void {
  doc.delete('existingTranslations')
}

/**
 * Schema 4 to 3: glossaryForms goes. It has no schema 3 form: an older client
 * reports those glossary terms as it did before the section existed.
 */
function fourToThree(doc: Document): void {
  doc.delete('glossaryForms')
}

/**
 * Schema 3 to 2: dateTime goes, and what a schema 2 file can say of it
 * becomes hints. clock: 24h is the 12-hour time hint; each formats entry is a
 * hint on the copied source, and again with the non-breaking space core
 * writes before am/pm ("g:i\u00a0a"), which a plain space does not match. order has no schema 2 form
 * beyond those entries. names has no schema 2 form and goes. date-format and
 * name-order leave rules.enable and rules.disable.
 */
function threeToTwo(doc: Document, origin: number): void {
  const dateTime = (doc.toJS() as { dateTime?: { clock?: string; formats?: Record<string, string> } } | null)?.dateTime
  doc.delete('dateTime')
  doc.delete('names')
  for (const key of ['enable', 'disable']) {
    const seq = doc.getIn(['rules', key], true)
    if (isSeq(seq)) seq.items = seq.items.filter((i) => !(isScalar(i) && SCHEMA_3_RULES.includes(i.value as string)))
  }
  const added = datePatterns(dateTime)
  if (added.length) appendPatterns(doc, added, origin)
}

function datePatterns(dateTime: { clock?: string; formats?: Record<string, string> } | undefined): Pattern[] {
  if (!dateTime) return []
  const out: Pattern[] = []
  if (dateTime.clock === '24h') {
    const example = dateTime.formats?.['g:i a'] ?? 'H:i'
    out.push({ find: CLOCK_24H_FIND, level: 'hint', when: { source: ':i' }, note: `Use 24-hour time in a time format, as "${example}" for "g:i a"` })
  }
  for (const [source, target] of Object.entries(dateTime.formats ?? {})) {
    const core = source.replace(/ (?=[aA](?![A-Za-z]))/g, NBSP)
    for (const v of core === source ? [source] : [source, core]) out.push({ text: v, level: 'hint', when: { source: v }, note: `Use "${target}" for "${source}"` })
  }
  return out
}

/** The hand-written files' style: quoted text and expressions, `when` on one line. */
function styled(node: unknown, inWhen = false): void {
  if (isMap(node)) {
    node.flow = inWhen
    for (const pair of node.items) {
      const key = isScalar(pair.key) ? pair.key.value : undefined
      if (key === 'when') styled(pair.value, true)
      else if (isScalar(pair.value) && key !== 'level') pair.value.type = 'QUOTE_SINGLE'
    }
    if (inWhen) for (const pair of node.items) if (isScalar(pair.value)) pair.value.type = 'QUOTE_SINGLE'
  }
}

const same = (a: Pattern, b: Pattern) =>
  a.text === b.text && a.find === b.find && a.when?.source === b.when?.source && a.when?.notSource === b.when?.notSource

/** Appends the patterns the file does not already have, under one comment. */
function appendPatterns(doc: Document, patterns: Pattern[], origin: number): void {
  let seq = doc.get('patterns', true)
  if (!isSeq(seq)) {
    seq = doc.createNode([])
    doc.set('patterns', seq)
  }
  const existing = (doc.toJS() as { patterns?: Pattern[] }).patterns ?? []
  const fresh = patterns.filter((p) => !existing.some((e) => same(e, p)))
  fresh.forEach((p, i) => {
    const node = doc.createNode(p)
    styled(node)
    if (i === 0) { node.spaceBefore = true; node.commentBefore = ` From dateTime in the schema ${origin} file.` }
    ;(seq as YAML.YAMLSeq).items.push(node)
  })
}

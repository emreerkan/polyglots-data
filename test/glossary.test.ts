import { describe, expect, it } from 'vitest'
import { compareWithGlossary, glossaryFindings } from '../src/rules/glossary.js'
import type { HttpClient, HttpResult } from '../src/wporg/client.js'
import { glossaryExportUrl } from '../src/wporg/urls.js'

const HI = { slug: 'hi', set: 'default' }
const NL_BE = { slug: 'nl-be', set: 'default' }
const csv = (...rows: string[]) => ['en,hi,pos,description', ...rows].join('\n') + '\n'
const install = csv('install,"इंस्टॉल करें",verb,', 'site,साइट,noun,')
const outOfDate = 'schema: 2\nmistakes:\n  - wrong: इंस्टॉल\n    right: स्थापित\n    note: The glossary writes install as "स्थापित"\n'

function client(result: HttpResult): HttpClient & { calls: string[] } {
  const calls: string[] = []
  return { calls, async get(url) { calls.push(url); return result } }
}
const ok = (body: string): HttpResult => ({ ok: true, status: 200, body: Buffer.from(body) })

describe('glossaryExportUrl', () => {
  it('names the locale and its set, with the trailing slash', () => {
    expect(glossaryExportUrl(HI)).toBe('https://translate.wordpress.org/locale/hi/default/glossary/-export/')
    expect(glossaryExportUrl({ slug: 'nl', set: 'formal' })).toBe('https://translate.wordpress.org/locale/nl/formal/glossary/-export/')
  })
})

describe('compareWithGlossary', () => {
  it('names a mistake that the glossary itself writes', () => {
    expect(compareWithGlossary(outOfDate, install, HI)).toEqual([
      'glossary "install" = "इंस्टॉल करें": "इंस्टॉल" -> "स्थापित" (The glossary writes install as "स्थापित")',
    ])
  })

  it('says nothing when the rules and the glossary agree', () => {
    expect(compareWithGlossary('schema: 2\nmistakes:\n  - wrong: स्थापित\n    right: इंस्टॉल\n', install, HI)).toEqual([])
  })

  it('names a hint, an error and a fix pattern', () => {
    const rules = 'schema: 2\npatterns:\n  - find: \\bsite\\b\n    note: write website\n    level: hint\n  - text: plug-in\n    note: write plugin\n    level: error\n  - text: e-mail\n    replace: email\n    note: no hyphen\n    level: fix\n'
    const glossary = csv('Full Site Editing,Full site editing,noun,', 'plugin,plug-in,noun,', 'email,e-mail,noun,')
    expect(compareWithGlossary(rules, glossary, NL_BE)).toEqual([
      'glossary "Full Site Editing" = "Full site editing": write website',
      'glossary "plugin" = "plug-in": write plugin',
      'glossary "email" = "e-mail": would be changed to "email" (no hyphen)',
    ])
  })

  it('follows a when condition, with the glossary term as the source', () => {
    const rules = 'schema: 2\npatterns:\n  - text: bericht\n    note: a post is a "blogbericht"\n    level: hint\n    when:\n      source: post\n'
    expect(compareWithGlossary(rules, csv('post,bericht,noun,', 'message,bericht,noun,'), NL_BE)).toEqual(['glossary "post" = "bericht": a post is a "blogbericht"'])
  })

  it('tries each wording of an entry, and lists a match once', () => {
    const rules = 'schema: 2\npatterns:\n  - find: ^thuis$\n    note: write start\n    level: hint\n  - text: huis\n    note: write woning\n    level: hint\n'
    expect(compareWithGlossary(rules, csv('home,"start, thuis",noun,'), NL_BE)).toEqual([
      'glossary "home" = "start, thuis": write woning',
      'glossary "home" = "start, thuis": write start',
    ])
  })

  it('refuses a page that is not a glossary export', () => {
    expect(() => compareWithGlossary(outOfDate, '<html>login</html>', HI)).toThrow('not a glossary export')
  })

  it('accepts a glossary with no entries', () => {
    expect(compareWithGlossary(outOfDate, csv(), HI)).toEqual([])
  })
})

describe('glossaryFindings', () => {
  it('asks once and reports matches as warnings', async () => {
    const c = client(ok(install))
    const f = await glossaryFindings(outOfDate, HI, c)
    expect(c.calls).toEqual([glossaryExportUrl(HI)])
    expect(f).toEqual([expect.objectContaining({ level: 'warning', check: 'glossary' })])
  })

  it('only warns when the glossary cannot be fetched or read', async () => {
    expect(await glossaryFindings(outOfDate, HI, client({ ok: false, status: 503, error: 'HTTP 503 after 4 attempts' }))).toEqual([
      { level: 'warning', check: 'glossary', message: 'not compared with the glossary: HTTP 503 after 4 attempts' },
    ])
    expect(await glossaryFindings(outOfDate, HI, client(ok('<html></html>')))).toEqual([
      { level: 'warning', check: 'glossary', message: 'not compared with the glossary: not a glossary export' },
    ])
  })

  it('makes no request for a file with no mistakes and no patterns', async () => {
    const c = client(ok(install))
    expect(await glossaryFindings('schema: 2\nguidance: Be short.\n', HI, c)).toEqual([])
    expect(c.calls).toEqual([])
  })
})

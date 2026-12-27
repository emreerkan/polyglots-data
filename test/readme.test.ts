import { describe, expect, it } from 'vitest'
import { readmeWarnings } from '../src/check/readme.js'
import type { LocaleData } from '../src/config/load.js'

const locale = (code: string, status: 'maintained' | 'draft', tm = false): LocaleData => ({
  code, rulesFile: `locales/${code}/rules.yaml`, meta: { locale: code, maintainers: [], rules: { status } },
  ...(tm ? { tm: { projects: [], exclude: [] } } : {}),
})
const readme = (...rows: string[]) => ['# x', '', '| Locale | TM | Rules |', '|---|---|---|', ...rows, '', '| Other | table |', '|---|---|', '| zz | – |'].join('\n')
const locales = [locale('tr_TR', 'maintained', true), locale('el', 'draft')]

describe('readmeWarnings', () => {
  it('is silent when every row matches, in any order', () => {
    expect(readmeWarnings(readme('| tr_TR | yes | maintained |', '| el | – | draft |'), locales)).toEqual([])
    expect(readmeWarnings(readme('| el | – | draft |', '| tr_TR | yes | maintained |'), locales)).toEqual([])
  })
  it('gives the row to add for a locale the table does not have', () => {
    expect(readmeWarnings(readme('| tr_TR | yes | maintained |'), locales)).toEqual(['README.md: the locale table has no row for el; add "| el | – | draft |"'])
  })
  it('gives the row to change for another status or TM', () => {
    expect(readmeWarnings(readme('| tr_TR | – | draft |', '| el | – | draft |'), locales)).toEqual([
      'README.md: the locale table has "| tr_TR | – | draft |"; change it to "| tr_TR | yes | maintained |"',
    ])
  })
  it('names a row with no locale folder, and a row listed twice', () => {
    expect(readmeWarnings(readme('| tr_TR | yes | maintained |', '| el | – | draft |', '| el | – | draft |', '| xx | – | draft |'), locales)).toEqual([
      'README.md: the locale table lists el twice',
      'README.md: the locale table lists xx, which has no folder in locales/',
    ])
  })
  it('says so when the table is gone, and reads CRLF', () => {
    expect(readmeWarnings('# x\n', locales)).toEqual(['README.md: no locale table, which starts with "| Locale | TM | Rules |"'])
    expect(readmeWarnings(readme('| tr_TR | yes | maintained |', '| el | – | draft |').replaceAll('\n', '\r\n'), locales)).toEqual([])
  })
})

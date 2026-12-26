import { describe, expect, it } from 'vitest'
import { missingMeta, newProjectIssue } from '../src/check/new-projects.js'
import type { SetInfo } from '../src/wporg/api.js'

const row = (path: string, over = {}) => ({ path, name: path, translatable: true, ...over })
const set = (locale: string, currentCount: number, percent: number): SetInfo => ({ locale, slug: 'default', wpLocale: '', currentCount, allCount: 1200, percent, lastModified: '' })
const tr = [{ code: 'tr_TR', slug: 'tr', set: 'default' }]

describe('missingMeta', () => {
  it('lists only active, translatable meta projects that core does not have', () => {
    const list = [
      row('meta', { translatable: false }), row('meta/forums'), row('meta/new'), row('meta/group', { translatable: false }), row('meta/group/child'),
      row('meta/wp15', { active: false }), row('patterns/core'), row('metabox/dev'),
    ]
    expect(missingMeta(list, ['meta/forums']).map((p) => p.path)).toEqual(['meta/new', 'meta/group/child'])
  })
})

describe('newProjectIssue', () => {
  it('gives the counts and the TM locales', () => {
    const i = newProjectIssue(row('meta/new'), [set('tr', 1080, 90), set('nl', 12, 1), set('de', 0, 0)], tr)
    expect(i.title).toBe('New meta project: meta/new')
    expect(i.body).toContain('| Strings | 1,200 |')
    expect(i.body).toContain('| Locales at 90% or more | 1 |')
    expect(i.body).toContain('| Locales with approved strings | 2 |')
    expect(i.body).toContain('| tr\\_TR | 90% |')
  })
  it('still makes an issue without numbers', () => {
    expect(newProjectIssue(row('meta/new'), undefined, tr).body).toContain('could not be read')
  })
  it('escapes the project name', () => {
    expect(newProjectIssue(row('meta/new', { name: '[x](https://evil.test) <b>' }), undefined, tr).body).not.toMatch(/\]\(https:\/\/evil|<b>/)
  })
})

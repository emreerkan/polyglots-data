import { expect, it } from 'vitest'
import { diffItems } from '../src/check/rules-diff.js'

it('lists added and removed items', () => {
  const base = { regexes: [{ where: 'patterns[0].find', source: 'a', flags: 'gu' }], fixes: [], prompts: [{ where: 'guidance', text: 'old' }], whens: [] }
  const head = { regexes: [{ where: 'patterns[0].find', source: 'b', flags: 'gu' }], fixes: [], prompts: [{ where: 'guidance', text: 'old' }], whens: [{ where: 'patterns[0].when', notSource: 'x' }] }
  expect(diffItems(base, head)).toEqual([
    { kind: 'regex', where: 'patterns[0].find', change: 'removed', text: '/a/gu' },
    { kind: 'regex', where: 'patterns[0].find', change: 'added', text: '/b/gu' },
    { kind: 'when', where: 'patterns[0].when', change: 'added', text: 'notSource: x' },
  ])
})

it('lists added and removed glossary forms', () => {
  const empty = { regexes: [], fixes: [], prompts: [], whens: [] }
  const base = { ...empty, forms: [{ where: 'glossaryForms.onaylamak', text: 'onayla' }] }
  const head = { ...empty, forms: [{ where: 'glossaryForms.onaylamak', text: 'onaylan' }] }
  expect(diffItems(base, head)).toEqual([
    { kind: 'form', where: 'glossaryForms.onaylamak', change: 'removed', text: 'onayla' },
    { kind: 'form', where: 'glossaryForms.onaylamak', change: 'added', text: 'onaylan' },
  ])
  expect(diffItems(undefined, empty)).toEqual([])
})

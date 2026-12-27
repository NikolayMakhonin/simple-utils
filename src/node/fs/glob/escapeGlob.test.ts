import { describe, expect, it } from 'vitest'
import { createMatchPath } from './createMatchPath'
import { escapeGlob } from './escapeGlob'

describe('escapeGlob', () => {
  it('base', () => {
    expect(escapeGlob('')).toBe('')
    expect(escapeGlob('a/b.c-d')).toBe('a/b.c-d')
    expect(escapeGlob('a (1)/[b]*?')).toBe('a[ ][(]1[)]/[[]b[]][*][?]')
    expect(escapeGlob('{a|"b"}')).toBe('[{]a[|]["]b["][}]')
  })

  it('gives a glob of createMatchPath that matches this name and no similar one', () => {
    // The two slashes divide names, so they cannot be in one
    const characters = ' !"#$%&\'()*+,-.:;<=>?@[]^_`{|}~a'.split('')
    const wrong: string[] = []
    for (const a of characters) {
      for (const b of characters) {
        const name = `x${a}${b}`
        const matchPath = createMatchPath({ globs: [escapeGlob(name)] })
        const similar = [
          'x',
          `x${a}`,
          `x${b}`,
          `x${b}${a}`,
          `x${a}y${b}`,
          'xyz',
        ]
        if (!matchPath(name) || similar.some(o => o !== name && matchPath(o))) {
          wrong.push(name)
        }
        // At the start of the glob, ./ keeps createMatchPath from reading ! and ^ as marks
        const matchStart = createMatchPath({
          globs: [`./${escapeGlob(a + b)}`],
        })
        if (`${a}${b}` !== '..' && !matchStart(`${a}${b}`)) {
          wrong.push(`${a}${b}`)
        }
      }
    }
    expect(wrong).toEqual([])
  })
})

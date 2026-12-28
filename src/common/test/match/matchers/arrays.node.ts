import { describe, it, expect } from 'vitest'
import * as vm from 'node:vm'
import { match } from '../match'
import { matchArray, matchArrayItem } from './arrays'
import { matchAny } from './values'

describe('matchArray and matchArrayItem', () => {
  it('an array of another realm', () => {
    const array: unknown = vm.runInNewContext('[1, 2]')
    expect(array).not.toBeInstanceOf(Array)
    expect(match(array, matchArray([1, 2])).result).toBe(true)
    expect(match(array, matchArrayItem(2, matchAny())).result).toBe(true)
  })
})

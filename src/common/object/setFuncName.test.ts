import { describe, expect, it } from 'vitest'
import { setFuncName } from './setFuncName'

describe('setFuncName', () => {
  function test(func: () => void, name: string) {
    expect(setFuncName(func, name)).toBe(func)
    // The name keeps the attributes that the language gives the name of a function
    expect(Object.getOwnPropertyDescriptor(func, 'name')).toEqual({
      value: name,
      writable: false,
      enumerable: false,
      configurable: true,
    })
  }

  it('base', () => {
    function func() {}
    test(func, 'renamed')
    // The name stays configurable, so a second call renames the function again
    test(func, 'renamedAgain')
    function funcWithoutName() {}
    Reflect.deleteProperty(funcWithoutName, 'name')
    test(funcWithoutName, 'named')
  })
})

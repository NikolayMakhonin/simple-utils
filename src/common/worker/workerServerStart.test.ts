import { afterEach, describe, expect, it, vi } from 'vitest'
import { workerServerRegister, workerServerStart } from './workerServerStart'
import { EMPTY_FUNC } from 'src/common/constants'

describe('workerServerRegister', () => {
  it('a name of a member of Object.prototype registers like any other name', () => {
    workerServerRegister({ toString: EMPTY_FUNC })
    expect(() => workerServerRegister({ toString: EMPTY_FUNC })).toThrow(
      'handler for connectionName toString already exists',
    )
  })
})

describe('workerServerStart', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('leaves alone a message of other code that is not a connect request, such as null', () => {
    const listeners: Array<(event: { data: unknown }) => void> = []
    // A page or a web worker gets its messages through self
    vi.stubGlobal('self', {
      addEventListener(
        _type: string,
        listener: (event: { data: unknown }) => void,
      ) {
        listeners.push(listener)
      },
    })
    workerServerStart()
    expect(listeners).toHaveLength(1)
    expect(() => listeners[0]({ data: null })).not.toThrow()
  })
})

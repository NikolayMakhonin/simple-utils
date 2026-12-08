import { afterEach, describe, expect, it, vi } from 'vitest'
import { alertReplace } from './alertReplace'

describe('alertReplace', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  // A stub in place of the alert of the environment, because the alert of a browser waits for a person, and Node has
  // neither alert nor window, which in a page is globalThis
  function stubAlert() {
    const alertStub = vi.fn()
    vi.stubGlobal('alert', alertStub)
    if (typeof window === 'undefined') {
      vi.stubGlobal('window', globalThis)
    }
    return alertStub
  }

  it('base', () => {
    const alertStub = stubAlert()
    const handler = vi.fn()
    const restore = alertReplace(handler)
    /* eslint-disable no-alert -- the calls go to the replacement that the test checks, never to a dialog */
    window.alert('message')
    window.alert()
    /* eslint-enable no-alert */
    expect(handler.mock.calls).toEqual([
      [alertStub, 'message'],
      [alertStub, undefined],
    ])
    expect(alertStub).not.toHaveBeenCalled()
    restore()
    expect(alert).toBe(alertStub)
  })
})

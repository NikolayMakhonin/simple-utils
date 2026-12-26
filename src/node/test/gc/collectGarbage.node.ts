import { describe, expect, it } from 'vitest'
import { collectGarbage } from './collectGarbage'

describe('collectGarbage', () => {
  // Creates the object here, so that no variable of the test refers to it
  function createObjectRef() {
    return new WeakRef({})
  }

  it('collects an object that nothing refers to, and keeps the others', async () => {
    const kept = {}
    const keptRef = new WeakRef(kept)
    // The first call finds the function gc, and the second one uses it again
    for (let i = 0; i < 2; i++) {
      const ref = createObjectRef()
      await collectGarbage()
      expect(ref.deref()).toBeUndefined()
      expect(keptRef.deref()).toBe(kept)
    }
  })
})

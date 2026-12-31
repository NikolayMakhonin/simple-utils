import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { describe, expect, it } from 'vitest'
import { Pool } from 'src/common/async/pool/Pool'
import { priorityCreate } from 'src/common/async/priority/Priority'
import { toPromise } from 'src/common/async/promise/toPromise'
import { ObjectPool } from './ObjectPool'
import { ObjectPoolWrapper } from './ObjectPoolWrapper'

describe('ObjectPoolWrapper', () => {
  it('does what its object pool does', async () => {
    const destroyed: object[] = []
    const objectPool = new ObjectPool<object>({
      pool: new Pool(2),
      heldObjects: true,
      create: () => ({}),
      destroy: o => {
        destroyed.push(o)
      },
    })
    const wrapper = new ObjectPoolWrapper(objectPool)
    expect(wrapper.slots).toBe(objectPool.slots)
    expect(wrapper.heldObjects).toBe(objectPool.heldObjects)
    expect(wrapper.tick()).toBeUndefined()

    expect(wrapper.allocate(1)).toBe(1)
    expect(wrapper.availableObjects).toBe(objectPool.availableObjects)
    const [free] = wrapper.availableObjects
    wrapper.slots.hold(1)
    const [taken] = wrapper.get(1)
    expect(taken).toBe(free)
    expect(wrapper.release([taken])).toBeUndefined()

    const items = await wrapper.getWait(2)
    expect(items).toHaveLength(2)
    const abortController = new AbortControllerFast()
    const { signal } = abortController
    const aborted = [
      wrapper.getWait(1, null, signal),
      toPromise(wrapper.tick(signal)),
    ]
    abortController.abort('reason')
    await Promise.all(aborted.map(o => expect(o).rejects.toBe('reason')))

    const order: number[] = []
    const waiting = [2, 1].map(async priority => {
      const given = await wrapper.getWait(2, priorityCreate(priority))
      order.push(priority)
      void wrapper.release(given)
    })
    void wrapper.release(items, 0, 1)
    void wrapper.release(items, 1)
    await Promise.all(waiting)
    expect(order).toEqual([1, 2])

    const [held] = await wrapper.getWait(1)
    const [created] = await wrapper.replace([held])
    expect(destroyed).toEqual([held])
    await wrapper.destroy([created])
    expect(destroyed).toEqual([held, created])
    await wrapper.clear()
    expect(destroyed).toHaveLength(3)
  })
})

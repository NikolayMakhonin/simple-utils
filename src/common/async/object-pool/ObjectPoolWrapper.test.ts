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
    expect(wrapper.pool).toBe(objectPool.pool)
    expect(wrapper.heldObjects).toBe(objectPool.heldObjects)
    expect(wrapper.tick()).toBeUndefined()

    expect(wrapper.allocate(1)).toBe(1)
    expect(wrapper.availableObjects).toBe(objectPool.availableObjects)
    const [free] = wrapper.availableObjects
    wrapper.pool.hold(1)
    const [taken] = wrapper.get(1)
    expect(taken).toBe(free)
    expect(wrapper.release([taken])).toBeUndefined()

    const items = await wrapper.getWait(2)
    expect(items).toHaveLength(2)
    const abortController = new AbortControllerFast()
    const { signal } = abortController
    const aborted = [
      wrapper.getWait(1, null, signal),
      wrapper.use(1, () => {}, null, signal),
      toPromise(wrapper.tick(signal)),
    ]
    abortController.abort('reason')
    await Promise.all(aborted.map(o => expect(o).rejects.toBe('reason')))

    const order: string[] = []
    async function getAndRelease() {
      const given = await wrapper.getWait(2, priorityCreate(2))
      order.push('getWait')
      void wrapper.release(given)
    }
    function use(priority: number) {
      return wrapper.use(
        2,
        () => {
          order.push(`use ${priority}`)
        },
        priorityCreate(priority),
      )
    }
    const waiting = [use(3), getAndRelease(), use(1)]
    void wrapper.release(items, 0, 1)
    void wrapper.release(items, 1)
    await Promise.all(waiting)
    expect(order).toEqual(['use 1', 'getWait', 'use 3'])

    expect(await wrapper.use(1, o => o.length)).toBe(1)
    await wrapper.clear()
    expect(destroyed).toHaveLength(2)
  })
})

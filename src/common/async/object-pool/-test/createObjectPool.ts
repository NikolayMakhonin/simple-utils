import { Pool } from 'src/common/async/pool/Pool'
import { ObjectPool, type ObjectPoolArgs } from '../ObjectPool'

export type Item = { id: number }

/**
 * Creates an object pool of 3 slots, whose objects get the ids 1, 2, and so on. Gives also the ids of the objects for
 * which destroy was called, and a function for its state
 */
export function createObjectPool(options?: Partial<ObjectPoolArgs<Item>>) {
  let createdCount = 0
  const destroyedIds: number[] = []
  const objectPool = new ObjectPool<Item>({
    pool: new Pool(3),
    create: () => {
      createdCount++
      return { id: createdCount }
    },
    destroy: o => {
      destroyedIds.push(o.id)
    },
    ...options,
  })
  return {
    objectPool,
    destroyedIds,
    getState: () => ({
      freeIds: getIds(objectPool.availableObjects),
      heldCount: objectPool.slots.heldCount,
    }),
  }
}

export function getIds(items: readonly Item[]): number[] {
  return items.map(o => o.id)
}

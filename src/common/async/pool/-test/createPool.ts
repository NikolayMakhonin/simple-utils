import { Pool } from '../Pool'

/** Creates a pool with size slots, of which held slots are held */
export function createPool(size: number, held: number): Pool {
  const pool = new Pool(size)
  pool.hold(held)
  return pool
}

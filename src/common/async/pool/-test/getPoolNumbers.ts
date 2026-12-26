import { type IPool } from '../Pool'

/** The numbers of a pool as a plain object, whose differences vitest can print. It cannot print those of a class */
export function getPoolNumbers({
  heldCountMax,
  heldCount,
  holdAvailable,
  releaseAvailable,
}: IPool) {
  return { heldCountMax, heldCount, holdAvailable, releaseAvailable }
}

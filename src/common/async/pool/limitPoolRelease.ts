import { checkPoolCount } from './checkPoolCount'

/**
 * Gives how many slots a release of count slots gives back, or throws if the method release of IPool has to throw. The
 * message of an error starts with the given prefix. If count is an item of a list, `index` is its place there. The
 * message about a count above releaseAvailable then names this place
 */
export function limitPoolRelease(
  count: number,
  releaseAvailable: number,
  dontThrow: null | undefined | boolean,
  prefix: string,
  index?: null | number,
): number {
  checkPoolCount(count, prefix)
  if (count <= releaseAvailable) {
    return count
  }
  if (dontThrow) {
    return releaseAvailable
  }
  const name = index == null ? 'count' : `count[${index}]`
  throw new Error(
    `${prefix} ${name} (${count}) > releaseAvailable (${releaseAvailable})`,
  )
}

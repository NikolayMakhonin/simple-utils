import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'
import type { ConverterAsync } from 'src/common/converter'
import type { IStorage } from './types'

/** What a storage keeps for a key: a value, an error, or a stat. It stands in an object, because it can be null itself */
export type Kept<Result> = { readonly result: Result }

/**
 * Gives null if the storage has nothing for the key, or, after a warning, if the converter cannot read what it has. The
 * argument `name` stands in the text of this warning
 */
export async function readStored<Key, Result, Stored>(
  name: 'value' | 'error' | 'stat',
  key: Key,
  storage: null | undefined | IStorage<Key, Stored>,
  converter: null | undefined | ConverterAsync<Result, Stored>,
): Promise<Kept<Result> | null> {
  const storedOrPromise = storage?.get(key)
  // With a wait also for a value that is no promise, a call of getOrCreate with a kept value in memory took 8% longer
  const stored = isPromiseLike(storedOrPromise)
    ? await storedOrPromise
    : storedOrPromise
  // Not null, because func can also give null
  if (stored === undefined) {
    return null
  }
  try {
    return {
      result: converter
        ? await converter.from(stored)
        : (stored as unknown as Result),
    }
  } catch (error) {
    // The data can be damaged, or come from another version of the converter. After null, the cache runs func again and
    // replaces the data. After an error, every call for this key would fail
    console.warn(
      `[Cache] converter.from failed for the stored ${name} of key`,
      key,
      error,
    )
    return null
  }
}

/**
 * Tells whether the error is an AbortError, either that of @flemist/abort-controller-fast or that of the platform. An
 * aborted fetch, for example, throws the second one
 */
export function isAbortError(error: unknown): boolean {
  // Both have this name, but they are of different classes
  return error instanceof Error && error.name === 'AbortError'
}

/**
 * Warns that a storage has failed to keep something on which the result of a call does not depend. The caller still gets
 * this result, so an error of the storage must not take its place
 */
export function warnNotStored(
  key: unknown,
  description: string,
  error: unknown,
): void {
  // The key goes to the console as it is, because String(key) throws for an object without a prototype, and the caller
  // would get this error in place of the result
  console.warn(`[Cache] storing ${description} failed for key`, key, error)
}

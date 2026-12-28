import type { Matcher } from '../Matcher'
import type { Expected } from '../types'
import { matchArray } from './arrays'
import { MatcherObject, type MatchObject } from './MatcherObject'
import { MatcherObjectEntry } from './MatcherObjectEntry'
import { matchPart } from './matchPart'
import { matchWithType } from './matchWithType'
import { matchAny } from './values'

/**
 * Matches an object if each expected property is as expected, and if the object has no other own properties. A missing
 * property counts as undefined. An array or an object as an expected property matches only itself, so put a matcher in
 * its place, such as matchArray. Without `expected`, it matches every object but no array
 */
export function matchObject<T>(expected?: null | MatchObject<T>) {
  return new MatcherObject<T>({ expected })
}

/** Like matchObject, but the object can have other properties too */
export function matchObjectPartial<T>(
  expected?: null | MatchObject<Partial<T>>,
) {
  return new MatcherObject<T>({
    // The type allows no missing key, but MatcherObject only reads the keys that are there
    expected: expected as null | undefined | MatchObject<T>,
    ignoreExtraKeys: true,
  })
}

/** Checks that the value is an object and no array, and then matches it with the matcher */
export function matchObjectWith<T>(matcher: Matcher<T>) {
  return matchWithType('object', matcher)
}

/**
 * Matches an object by the list of its own keys in their order, for example `matchObjectKeys(matchArray(['a', 'b']))`.
 * Each check makes a new list, so a plain array in place of matchArray never matches it
 */
export function matchObjectKeys<T extends object>(
  expected: Expected<(keyof T)[]>,
) {
  return matchObjectWith(
    matchPart<T, (keyof T)[]>('object keys', getKeys, expected),
  )
}

/** Like matchObjectKeys, but without the keys whose value is null or undefined */
export function matchObjectKeysNotNull<T extends object>(
  expected: Expected<(keyof T)[]>,
) {
  return matchObjectWith(
    matchPart<T, (keyof T)[]>(
      'object keys not null',
      o => getKeys(o).filter(key => o[key] != null),
      expected,
    ),
  )
}

/** Like matchObjectKeys, but by the list of the values */
export function matchObjectValues<T extends object>(
  expected: Expected<T[keyof T][]>,
) {
  return matchObjectWith(
    matchPart<T, T[keyof T][]>(
      'object values',
      o => getKeys(o).map(key => o[key]),
      expected,
    ),
  )
}

/**
 * Like matchObjectKeys, but by the list of the properties as arrays `[key, value]`, for example
 * `matchObjectEntries(matchDeep([['a', 1]]))`
 */
export function matchObjectEntries<T extends object>(
  expected: Expected<[keyof T, T[keyof T]][]>,
) {
  return matchObjectWith(
    matchPart<T, [keyof T, T[keyof T]][]>(
      'object entries',
      o => getKeys(o).map(key => [key, o[key]]),
      expected,
    ),
  )
}

function getKeys<T extends object>(obj: T): (keyof T)[] {
  return Object.keys(obj) as (keyof T)[]
}

/**
 * Matches an object if each of its own properties, as an array `[key, value]`, is as expected, for example
 * `matchObjectEntry(matchArray([matchString(), 1]))`
 */
export function matchObjectEntry<T extends object>(
  expected: Expected<[keyof T, T[keyof T]]>,
) {
  return new MatcherObjectEntry<T>({ expected })
}

/** Matches an object if the key of each of its own properties is as expected */
export function matchObjectKey<T extends object>(expected: Expected<keyof T>) {
  return matchObjectEntry<T>(matchArray([expected, matchAny()]))
}

/** Matches an object if the value of each of its own properties is as expected */
export function matchObjectValue<T extends object>(
  expected: Expected<T[keyof T]>,
) {
  return matchObjectEntry<T>(matchArray([matchAny(), expected]))
}

/** Matches an object if the key and the value of each of its own properties are as expected */
export function matchObjectKeyValue<T extends object>(
  expectedKey: Expected<keyof T>,
  expectedValue: Expected<T[keyof T]>,
) {
  return matchObjectEntry<T>(matchArray([expectedKey, expectedValue]))
}

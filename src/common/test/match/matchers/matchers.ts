import { ValueState } from 'src/common/async/value-state/ValueState'
import { getEnumValues } from 'src/common/object/getEnumValues'
import { isPlainObject } from 'src/common/object/isPlainObject'
import { setOwnProperty } from 'src/common/object/setOwnProperty'
import type { NumberRangeOptional } from 'src/common/types/common'
import { expectedToString, isMatcher } from '../helpers'
import type { Matcher, MatcherArgsName } from '../Matcher'
import type { Expected, MatcherResult } from '../types'
import { getTypeMismatch } from './getTypeMismatch'
import { MatcherAny } from './MatcherAny'
import { type MatchArray, MatcherArray } from './MatcherArray'
import { MatcherArrayItem } from './MatcherArrayItem'
import { MatcherConvert } from './MatcherConvert'
import { MatcherCustom } from './MatcherCustom'
import { MatcherFew } from './MatcherFew'
import { MatcherIn } from './MatcherIn'
import { MatcherInstanceOf } from './MatcherInstanceOf'
import { MatcherIs } from './MatcherIs'
import { MatcherNever } from './MatcherNever'
import { MatcherNot } from './MatcherNot'
import {
  MatcherNumber,
  type MatcherNumberArgs,
  type MatcherNumberArgsRange,
} from './MatcherNumber'
import { MatcherObject, type MatchObject } from './MatcherObject'
import { MatcherObjectEntry } from './MatcherObjectEntry'
import { MatcherRef } from './MatcherRef'
import { MatcherString, type MatchStringPattern } from './MatcherString'

/**
 * Matches an array that has the expected items at the same places, and no other items. An array or an object among the
 * expected items matches only itself, so put a matcher in its place, such as matchArray. Without `expected`, it matches
 * every array
 */
export function matchArray<T extends unknown[]>(
  expected?: null | MatchArray<T>,
) {
  return new MatcherArray<T>({ expected })
}

/**
 * Like matchArray, but the array can have the expected items at any places, and other items too. One item can do for
 * several expected ones, so `[1]` matches `matchArrayIncludes([1, 1])`
 */
export function matchArrayIncludes<T extends unknown[]>(
  expected: MatchArray<T>,
) {
  return new MatcherArray<T>({ expected, matchType: 'includes' })
}

/** Matches every value, also undefined, which a missing property counts as */
export function matchAny() {
  return new MatcherAny()
}

/**
 * Creates a matcher that gets its expected value later: `ref.expected = value`. So the expected value can hold this
 * matcher itself, which serves to check a structure of any depth, such as a tree
 */
export function matchRef<T>() {
  return new MatcherRef<T>()
}

/** Matches no value. With `checkFunc(func)(matchNever(), expectedError)`, a check passes only if func throws */
export function matchNever(name?: MatcherArgsName<unknown>) {
  return new MatcherNever({ name })
}

/**
 * Matches an array if each of its items is as expected.
 * @param expectedLength the same as for matchArrayLength. With null, the array can have any length
 */
export function matchArrayItem<T>(
  expectedLength: null | undefined | Expected<number> | MatchIntArgs,
  expected: Expected<T>,
): Matcher<T[]> {
  const matcherItem = new MatcherArrayItem<T>({ expected })
  return expectedLength == null
    ? matcherItem
    : matchAndPipe<T[]>(matchArrayLength(expectedLength), matcherItem)
}

/**
 * Matches what the function convert makes of the value, for example one of its properties. The function can get a value
 * of a wrong type. If it throws an error, the check throws it too. To check the type first, wrap this matcher in
 * matchArrayWith or matchObjectWith
 */
export function matchConvert<Actual, Converted>(
  name: MatcherArgsName<Actual>,
  convert: (actual: Actual) => Converted,
  expected: Expected<Converted>,
) {
  return new MatcherConvert<Actual, Converted>({ name, convert, expected })
}

/**
 * Like matchIs, but it also matches every value for which `actual == expected` is true, for example undefined for null,
 * or `"1"` for 1
 */
export function matchIsNonStrict<T>(expected: T) {
  return new MatcherIs<T>({ expected, nonStrict: true })
}

/**
 * Matches only the expected value itself, in the same way as the plain value in place of the matcher. So an object
 * matches only itself, not another one with the same content
 */
export function matchIs<T>(expected: T) {
  return new MatcherIs<T>({ expected })
}

/**
 * Matches an integer, and with the option float also a number with a fraction. The number must not be less than min or
 * greater than max. NaN matches only with allowNaN, and an infinite number only with allowInfinity
 */
export function matchNumber(args?: null | MatcherNumberArgs) {
  return new MatcherNumber(args)
}

export type MatchIntArgs = MatcherNumberArgsRange

/** Like matchNumber without the option float, so a number with a fraction never matches */
export function matchInt(args?: null | MatchIntArgs) {
  return matchNumber({ ...args, float: false })
}

export type MatchFloatArgs = MatcherNumberArgsRange

/** Like matchNumber with the option float, so a number with a fraction matches too */
export function matchFloat(args?: null | MatchFloatArgs) {
  return matchNumber({ ...args, float: true })
}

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

/**
 * Gives what matchDeep has to expect in place of a value: a matcher, another value, or the value itself to keep it.
 * It gets the whole expected value first, with the key null. Then it gets each value inside what it has given, except
 * matchers, with the key of the property or the index of the item
 */
export type MatchDeepToExpected = (
  value: unknown,
  key: null | string | number,
) => unknown

/**
 * Matches a value with the same content. Plain objects, arrays, and ValueState are compared by everything inside them,
 * and any other object matches only itself. Here null and undefined match each other, while in matchObject and
 * matchArray they do not. A matcher can stand at any place inside `expected`.
 * @param toExpected can replace values inside `expected`, for example by matchers
 */
export function matchDeep<T>(
  expected?: null | Expected<T>,
  toExpected?: null | MatchDeepToExpected,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- With unknown, matchOptional(matchDeep(value)) would be of the type unknown, which fits no property
): Matcher<any> {
  const deepExpected = toDeepExpected(expected, toExpected, null)
  return isMatcher(deepExpected) ? deepExpected : matchIs(deepExpected)
}

function toDeepExpected(
  value: unknown,
  toExpected: null | undefined | MatchDeepToExpected,
  key: null | string | number,
): unknown {
  const expected: unknown =
    toExpected && !isMatcher(value) ? toExpected(value, key) : value
  if (expected == null) {
    return matchNullish()
  }
  if (Array.isArray(expected)) {
    // The method map would leave the holes of a sparse array as they are, so they would not match null. With Array.from,
    // a check with a new matchDeep of a small object took 1.5 times as long
    const items: unknown[] = []
    for (let i = 0, len = expected.length; i < len; i++) {
      items.push(toDeepExpected(expected[i], toExpected, i))
    }
    return matchArray(items)
  }
  if (isPlainObject(expected) || expected instanceof ValueState) {
    const properties: Record<string, unknown> = {}
    Object.entries(expected).forEach(([name, item]: [string, unknown]) => {
      setOwnProperty(properties, name, toDeepExpected(item, toExpected, name))
    })
    return matchObject(properties)
  }
  return expected
}

/** Matches every text, or only those in which the regular expression finds something or which the function accepts */
export function matchString(pattern?: null | MatchStringPattern) {
  return new MatcherString({ pattern })
}

/** Matches every object for which `actual instanceof expected` is true, so also an object of a subclass */
export function matchInstanceOf<T>(
  expected: abstract new (...args: never[]) => T,
) {
  return new MatcherInstanceOf<T>({ expected })
}

/** Matches every value for which `actual.constructor === expected` is true, so no object of a subclass */
export function matchConstructor<T>(
  expected: abstract new (...args: never[]) => T,
) {
  return matchCustom<T>(
    `constructor(${expected.name})`,
    actual =>
      actual?.constructor === expected ||
      `Expected constructor ${expected.name}`,
  )
}

/** Matches by the type that typeof gives, for example `matchTypeOf('string')`. The type of null is `null` here */
export function matchTypeOf(expected: Expected<string>) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- With unknown, matchOptional(matchTypeOf('string')) would be of the type unknown, which fits no property
  return matchPart<any, string>(
    'typeof',
    actual => (actual === null ? 'null' : typeof actual),
    expected,
  )
}

/** Matches true and false */
export function matchBoolean() {
  return matchCustom<boolean>(
    'boolean',
    actual => getTypeMismatch(actual, 'boolean') ?? true,
  )
}

/** Matches null and undefined */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- With unknown, it would not fit a property of every type
export function matchNullish(): Matcher<any> {
  return matchIsNonStrict<unknown>(null).name('nullish')
}

/** Matches every value except null and undefined */
export function matchNotNullish() {
  return matchNot(matchNullish())
}

/** Matches a value that matches at least one of the expected values. If you pass none, it matches nothing */
export function matchOr<T>(...expecteds: Expected<T>[]) {
  return new MatcherFew({ type: 'or', expecteds })
}

/** Matches a value that matches all expected values. If you pass none, it matches every value */
export function matchAnd<T>(...expecteds: Expected<T>[]) {
  return new MatcherFew({ type: 'and', expecteds })
}

/** Like matchOr, but it stops at the first match, so a report does not show the expected values after it */
export function matchOrPipe<T>(...expecteds: Expected<T>[]) {
  return new MatcherFew({ type: 'or', expecteds, pipe: true })
}

/**
 * Like matchAnd, but it stops at the first mismatch. So each matcher can rely on those before it, for example on a check
 * of the type
 */
export function matchAndPipe<T>(...expecteds: Expected<T>[]) {
  return new MatcherFew({ type: 'and', expecteds, pipe: true })
}

/**
 * Matches null, undefined, and every value that is as expected.
 * @param required tells that the value must be there, or that it must not. With true, it has to be as expected, and with
 * false, it has to be null or undefined
 */
export function matchOptional<T>(
  expected: Expected<T>,
  required?: null | boolean,
): Expected<T> {
  return required == null
    ? matchOrPipe(matchNullish(), expected)
    : required
      ? expected
      : matchNullish()
}

/**
 * Matches an array by the number of its items, for example `matchArrayLength(3)` or `matchArrayLength({ max: 5 })`.
 * Without args, it matches every array that is not empty
 */
export function matchArrayLength(
  args?: null | MatchIntArgs | Expected<number>,
) {
  return matchArrayWith(
    matchPart<unknown[], number>(
      'array length',
      o => o.length,
      getExpectedLength(args),
    ),
  )
}

/** Matches a text by its length. It takes the same args as matchArrayLength. Without them, the text must not be empty */
export function matchStringLength(
  args?: null | MatchIntArgs | Expected<number>,
) {
  return matchWithType(
    'string',
    matchPart<string, number>(
      'string length',
      o => o.length,
      getExpectedLength(args),
    ),
  )
}

function getExpectedLength(
  args: null | undefined | MatchIntArgs | Expected<number>,
): Expected<number> {
  return typeof args === 'number' || isMatcher(args)
    ? args
    : matchInt(args ?? { min: 1 })
}

/** Checks that the value is an object and no array, and then matches it with the matcher */
export function matchObjectWith<T>(matcher: Matcher<T>) {
  return matchWithType('object', matcher)
}

/** Checks that the value is an array, and then matches it with the matcher */
export function matchArrayWith<T extends unknown[]>(matcher: Matcher<T>) {
  return matchWithType('array', matcher)
}

/** The matcher gets only values of the type. A report shows it as if it stood alone */
function matchWithType<T>(
  type: 'array' | 'object' | 'string',
  matcher: Matcher<T>,
): Matcher<T> {
  return matchCustom<T>(
    actual => matcher.toString(actual),
    actual => getTypeMismatch(actual, type) ?? matcher.match(actual),
  )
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

/** Like matchConvert, but its name also tells what is expected, for example `array length(3)` */
function matchPart<Actual, Part>(
  name: string,
  getPart: (actual: Actual) => Part,
  expected: Expected<Part>,
) {
  return matchConvert<Actual, Part>(
    () => `${name}(${expectedToString(expected)})`,
    getPart,
    expected,
  )
}

/** Matches every value of a Set or of another list, compared as a Set does */
export function matchIn<T>(expected: Set<T> | Iterable<T>) {
  return new MatcherIn<T>({ expected })
}

/** Matches every value of an enum, but not the names of its members */
export function matchEnum<T>(enumObject: Record<string, T>) {
  return matchIn(getEnumValues(enumObject))
}

/**
 * Matches by a function, which gives true, false, or a text with the reason why the value does not match. The function
 * can get a value of a wrong type. If it throws an error, the check throws it too.
 * With a matcher in place of the function, it gives a new matcher with the same results under another name. The given
 * matcher keeps its own name
 */
export function matchCustom<T>(
  name: MatcherArgsName<T>,
  matcher: Matcher<T> | ((actual: T) => MatcherResult),
): MatcherCustom<T> {
  return new MatcherCustom({ matcher, name })
}

export type MatchRangeValueOptions = {
  min?: null | number
  max?: null | number
  /** Lets the value be null or undefined too */
  optional?: null | boolean
  /** Lets the value have a fraction */
  float?: null | boolean
}

export type MatchRangeOptions = {
  /** Applies to both values. An option of `from` or `to` overrides the same one here */
  common?: null | MatchRangeValueOptions
  from?: null | MatchRangeValueOptions
  to?: null | MatchRangeValueOptions
}

// 10 years of 365.25 days in milliseconds
const DATE_DISTANCE_MAX = 315576000000
const RANGE_DATE_YEAR_MIN = 2020
// 15 minutes in milliseconds
const RANGE_DATE_FUTURE_MAX = 900000

/**
 * Matches a date as an integer number of milliseconds, as Date.now() gives it. Without min or max, this limit is 10
 * years before or after the time of the call
 */
export function matchIntDate(options?: null | MatchIntArgs): Matcher<number> {
  // The time is read at each call, because a test can set another time for Date.now()
  const date = Date.now()
  return matchInt({
    ...options,
    min: options?.min ?? date - DATE_DISTANCE_MAX,
    max: options?.max ?? date + DATE_DISTANCE_MAX,
  }).name('int date')
}

/** Matches an array `[from, to]` of two integers, where `from` is not greater than `to` */
export function matchRange(options?: null | MatchRangeOptions) {
  const { common, from, to } = options ?? {}
  const expected = [matchRangeValue(common, from), matchRangeValue(common, to)]
  return matchAndPipe<NumberRangeOptional>(
    matchArray(expected),
    matchCustom('from <= to', actual => {
      const [actualFrom, actualTo] = actual
      return actualFrom != null && actualTo != null && actualFrom > actualTo
        ? `Expected from <= to, got [${actualFrom}, ${actualTo}]`
        : true
    }),
  ).name(() => `range ${expectedToString(expected)}`)
}

function matchRangeValue(
  common: null | undefined | MatchRangeValueOptions,
  own: null | undefined | MatchRangeValueOptions,
): Expected<number> {
  const defaults = common ?? {}
  const options = own ?? {}
  const matcher = matchNumber({
    min: options.min ?? defaults.min,
    max: options.max ?? defaults.max,
    float: options.float ?? defaults.float,
  })
  const isOptional = options.optional ?? defaults.optional
  return isOptional ? matchOptional(matcher) : matcher
}

/**
 * Matches an array `[from, to]` of two dates in milliseconds. Without other limits in `common`, they have to lie between
 * the start of 2020 and 15 minutes after the call
 */
export function matchRangeDate(args?: null | MatchRangeOptions) {
  return matchRange({
    ...args,
    common: {
      ...args?.common,
      min: args?.common?.min ?? new Date(RANGE_DATE_YEAR_MIN, 0, 1).getTime(),
      max: args?.common?.max ?? Date.now() + RANGE_DATE_FUTURE_MAX,
    },
  }).name('range date')
}

/** Matches every value that does not match the expected one */
export function matchNot<T>(expected: Expected<T>) {
  return new MatcherNot({ expected })
}

/** Matches a text that is a UUID, with its four dashes or without any, in lower or upper case */
export function matchUuid(): Matcher<string> {
  return matchString(
    /^(?:[\da-fA-F]{8}-[\da-fA-F]{4}-[\da-fA-F]{4}-[\da-fA-F]{4}-[\da-fA-F]{12}|[\da-fA-F]{32})$/u,
  ).name('uuid')
}

/**
 * Matches a ValueState by its properties. The properties that args leaves out can have every value of their type, or be
 * missing
 */
export function matchValueState<T>(args: MatchObject<Partial<ValueState<T>>>) {
  return matchObject<ValueState<T>>({
    // Only the type needs this key, because the comparison takes no symbols
    [Symbol.toStringTag]: matchAny(),
    loading: matchOptional(matchBoolean()),
    hasValue: matchOptional(matchBoolean()),
    value: matchAny(),
    hasError: matchOptional(matchBoolean()),
    error: matchAny(),
    ...args,
  })
}

type Bytes = { readonly byteLength: number }

/**
 * Matches an ArrayBuffer or a view of one, such as a Uint8Array, by its bytes. If `expected` is a text, its bytes in
 * UTF-8 are compared. Without `expected`, it matches every ArrayBuffer and every view
 */
export function matchArrayBuffer<T extends Bytes>(
  expected?: null | string | Bytes,
): Matcher<T> {
  const expectedBytes = expected == null ? null : getBytes(expected)
  return matchCustom('array buffer', actual =>
    isBytes(actual)
      ? (getBytesMismatch(getBytes(actual), expectedBytes) ?? true)
      : 'Expected array buffer',
  )
}

function isBytes(value: unknown): value is Bytes {
  const bytes = value as null | undefined | Partial<Bytes>
  return typeof bytes?.byteLength === 'number'
}

function getBytes(value: string | Bytes): Uint8Array {
  if (typeof value === 'string') {
    return new TextEncoder().encode(value)
  }
  return ArrayBuffer.isView(value)
    ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
    : new Uint8Array(value as ArrayBufferLike)
}

/** Gives the reason why the bytes are not as expected, or null if they are */
function getBytesMismatch(
  actual: Uint8Array,
  expected: null | Uint8Array,
): string | null {
  if (expected == null) {
    return null
  }
  if (actual.length !== expected.length) {
    return `Expected array buffer length to be ${expected.length}, got ${actual.length}`
  }
  for (let i = 0, len = expected.length; i < len; i++) {
    if (actual[i] !== expected[i]) {
      return `Expected array buffer byte ${i} to be ${expected[i]}, got ${actual[i]}`
    }
  }
  return null
}

// Это похоже на письменные размышления о структуре интерфейса:
// matchAndPipe(name)(
//   expected1,
//   expected2,
// )
//
// matchAndPipe()(
//   expected1,
//   expected2,
// )
//
// matchAndPipe({
//   expecteds: [
//     expected1,
//     expected2,
//   ],
// })()
//
// matchAndPipe.set({
//   expecteds: [
//     expected1,
//     expected2,
//   ],
// })()
//
// matchAndPipe(
//   expected1,
//   expected2,
// ).set({
//   name: 'name',
// })
//
// matchAndPipe(
//   expected1,
//   expected2,
// ).name(o => `name(${o})`)
//
// matchAndPipe(
//   expected1,
//   expected2,
// ).name('name')

import { type MatchArray, MatcherArray } from './MatcherArray'
import { MatcherAny } from './MatcherAny'
import type { Expected, MatcherResult } from '../types'
import { MatcherArrayItem } from './MatcherArrayItem'
import { MatcherConvert } from './MatcherConvert'
import { MatcherIs } from './MatcherIs'
import {
  MatcherNumber,
  type MatchNumberArgs,
  type MatchNumberArgsRange,
} from './MatcherNumber'
import { MatcherObject, type MatchObject } from './MatcherObject'
import { MatcherString, type MatchStringPattern } from './MatcherString'
import { MatcherInstanceOf } from './MatcherInstanceOf'
import { MatcherIn } from './MatcherIn'
import { MatcherFew } from './MatcherFew'
import { MatcherCustom } from './MatcherCustom'
import { isMatcher } from '../helpers'
import { MatcherNot } from './MatcherNot'
import { Matcher, type MatcherArgsName } from '../Matcher'
import { MatcherNever } from './MatcherNever'
import { type NumberRangeOptional } from 'src/common/types/common'
import { ValueState } from 'src/common/async/value-state/ValueState'
import { MatcherObjectEntry } from './MatcherObjectEntry'
import { MatcherRef } from './MatcherRef'
import { isPlainObject } from 'src/common/object/isPlainObject'
import { setOwnProperty } from 'src/common/object/setOwnProperty'
import { getEnumValues } from 'src/common/object/getEnumValues'

export function matchArray<T extends any[]>(expected?: null | MatchArray<T>) {
  return new MatcherArray<T>({ expected })
}

export function matchArrayIncludes<T extends any[]>(expected: MatchArray<T>) {
  return new MatcherArray<T>({ expected, matchType: 'includes' })
}

export function matchAny() {
  return new MatcherAny()
}

export function matchRef<T>() {
  return new MatcherRef<T>()
}

export function matchNever(name?: null | MatcherArgsName<any>) {
  return new MatcherNever({ name })
}

/** Check array length and then check each item with expected */
export function matchArrayItem<T>(
  expectedLength: Expected<number> | MatchIntArgs | null | undefined,
  expected: Expected<T>,
): Matcher<T[]> {
  const matcherItem = new MatcherArrayItem<T>({ expected })
  if (expectedLength == null) {
    return matcherItem
  }
  return matchAndPipe(
    matchArrayLength(
      isMatcher(expectedLength) || typeof expectedLength === 'number'
        ? expectedLength
        : matchInt(expectedLength),
    ),
    matcherItem,
  ).name(`array item`)
}

export function matchConvert<T, U>(
  name: MatcherArgsName<T>,
  convert: (actual: T) => U,
  expected: Expected<U>,
) {
  return new MatcherConvert<T, U>({ name, convert, expected })
}

export function matchIsNonStrict<T>(expected: T) {
  return new MatcherIs<T>({ expected, nonStrict: true })
}

export function matchIs<T>(expected: T) {
  return new MatcherIs<T>({ expected, nonStrict: false })
}

/**
 * Matches a number, like typeof actual === 'number',
 * but rejects a fraction unless float is true,
 * NaN unless allowNaN is true,
 * and an infinite number unless allowInfinity is true
 */
export function matchNumber(args?: null | MatchNumberArgs) {
  return new MatcherNumber(args)
}

export type MatchIntArgs = MatchNumberArgsRange

export function matchInt(args?: null | MatchIntArgs) {
  return matchNumber({
    ...args,
    float: false,
  })
}

export type MatchFloatArgs = MatchNumberArgsRange

export function matchFloat(args?: null | MatchFloatArgs) {
  return matchNumber({
    ...args,
    float: true,
  })
}

export function matchObject<T>(expected?: null | MatchObject<T>) {
  return new MatcherObject<T>({ expected })
}

export function matchDeep<T>(
  expected?: null | Expected<T>,
  toExpected?:
    null | (<T>(value: T, key: string | number | null) => Expected<T> | null),
  key: string | number | null = null,
): Matcher<any> {
  if (expected instanceof Matcher) {
    return expected
  }
  if (toExpected) {
    expected = toExpected(expected, key)
    if (expected instanceof Matcher) {
      return expected
    }
  }
  if (expected == null) {
    return matchNullish()
  }
  if (Array.isArray(expected)) {
    const newExpected = expected.map((o, i) => matchDeep(o, toExpected, i))
    return matchArray(newExpected)
  }
  // The cast to unknown keeps TypeScript from narrowing expected by this check,
  // because the code below must still accept class instances such as ValueState
  if (isPlainObject(expected as unknown)) {
    const newExpected: any = {}
    for (const key in expected) {
      if (Object.prototype.hasOwnProperty.call(expected, key)) {
        setOwnProperty(
          newExpected,
          key,
          matchDeep(expected[key], toExpected, key),
        )
      }
    }
    return matchObject(newExpected)
  }
  if (expected instanceof ValueState) {
    return matchValueState({
      ...expected,
      value: matchDeep(expected.value, toExpected, 'value'),
    })
  }
  return matchIs(expected)
}

export function matchObjectPartial<T>(
  expected?: null | MatchObject<Partial<T>>,
) {
  return matchObject<T>(expected as any).set({
    ignoreExtraKeys: true,
  })
}

export function matchString(
  pattern?: null | MatchStringPattern,
): MatcherString {
  return new MatcherString({
    pattern,
  })
}

export function matchInstanceOf<T>(expected: { new (...args: any[]): T }) {
  return new MatcherInstanceOf<T>({ expected })
}

export function matchTypeOf(expected: Expected<string>) {
  return matchConvert(
    'typeof',
    (actual: any) => (actual === null ? 'null' : typeof actual),
    expected,
  )
}

export function matchConstructor<T>(expected: { new (...args: any[]): T }) {
  return matchConvert(
    'constructor',
    // A null or undefined actual has no constructor.
    // It is compared as it is, which gives a mismatch in place of a TypeError
    (actual: T) => (actual == null ? actual : actual.constructor),
    expected,
  )
}

export function matchBoolean() {
  return matchTypeOf('boolean')
}

export function matchNullish() {
  return matchIsNonStrict<any>(null)
}

export function matchNotNullish() {
  return matchNot(matchNullish())
}

export function matchOr<T>(...expecteds: Array<Expected<T>>) {
  return new MatcherFew({
    expecteds,
    type: 'or',
    pipe: false,
  })
}

export function matchAnd<T>(...expecteds: Array<Expected<T>>) {
  return new MatcherFew({
    expecteds,
    type: 'and',
    pipe: false,
  })
}

export function matchOrPipe<T>(...expecteds: Array<Expected<T>>) {
  return new MatcherFew({
    expecteds,
    type: 'or',
    pipe: true,
  })
}

export function matchAndPipe<T>(...expecteds: Array<Expected<T>>) {
  return new MatcherFew({
    expecteds,
    type: 'and',
    pipe: true,
  })
}

export function matchOptional<T>(
  expected: Expected<T>,
  required?: null | boolean,
): Expected<T> {
  return required == null
    ? matchOrPipe<T | undefined | null>(matchNullish(), expected as any)
    : required
      ? expected
      : matchNullish()
}

export function matchArrayLength(
  args?: null | MatchIntArgs | Expected<number>,
) {
  const expected =
    typeof args === 'number' || isMatcher(args)
      ? args
      : matchInt((args as any) ?? { min: 1 })
  return matchAndPipe(
    matchArray(),
    matchConvert<any[], number>('length', o => o.length, expected),
  ).name('array length')
}

export function matchStringLength(
  args?: null | MatchIntArgs | Expected<number>,
) {
  const expected =
    typeof args === 'number' || isMatcher(args)
      ? args
      : matchInt((args as any) ?? { min: 1 })
  return matchAndPipe(
    matchString(),
    matchConvert<string, number>('length', o => o.length, expected),
  ).name('string length')
}

export function matchObjectWith<T>(matcher: Matcher<T>) {
  return matchAndPipe(matchObject<T>(), matcher)
}

/** Check if it is an array and then check with matcher */
export function matchArrayWith<T extends any[]>(matcher: Matcher<T[]>) {
  return matchAndPipe(matchArray<T>(), matcher)
}

export function matchObjectKeys<T extends object>(
  expected: Expected<Array<keyof T>>,
) {
  return matchAndPipe<T>(
    matchObject(),
    matchConvert<T, Array<keyof T>>(
      'keys',
      o => Object.keys(o) as any,
      expected,
    ),
  )
}

export function matchObjectValues<T extends object>(
  expected: Expected<Array<T[keyof T]>>,
) {
  return matchAndPipe<T>(
    matchObject(),
    matchConvert<T, Array<T[keyof T]>>(
      'values',
      o => Object.values(o) as any,
      expected,
    ),
  )
}

export function matchObjectEntries<T extends object>(
  expected: Expected<Array<[keyof T, T[keyof T]]>>,
) {
  return matchAndPipe<T>(
    matchObject(),
    matchConvert<T, Array<[keyof T, T[keyof T]]>>(
      'entries',
      o => Object.entries(o) as any,
      expected,
    ),
  )
}

export function matchObjectEntry<T extends object>(
  expected: Expected<[keyof T, T[keyof T]]>,
) {
  return new MatcherObjectEntry<T>({ expected })
}

export function matchObjectKey<T extends object>(expected: Expected<keyof T>) {
  return matchObjectEntry<T>(matchArray([expected, matchAny()]))
}

export function matchObjectValue<T extends object>(
  expected: Expected<T[keyof T]>,
) {
  return matchObjectEntry<T>(matchArray([matchAny(), expected]))
}

export function matchObjectKeyValue<T extends object>(
  expectedKey: Expected<keyof T>,
  expectedValue: Expected<T[keyof T]>,
) {
  return matchObjectEntry<T>(matchArray([expectedKey, expectedValue]))
}

export function matchObjectKeysNotNull<T extends object>(
  expected: Expected<Array<keyof T>>,
) {
  return matchAndPipe<T>(
    matchObject(),
    matchConvert<T, Array<keyof T>>(
      'keys not null',
      o => (Object.keys(o) as Array<keyof T>).filter(key => o[key] != null),
      expected,
    ),
  )
}

export function matchIn<T>(expected: Set<T> | Iterable<T>) {
  return new MatcherIn<T>({ expected })
}

export function matchEnum<T>(enumObject: { [key: string]: T }) {
  return matchIn(getEnumValues(enumObject))
}

export function matchCustom<T>(
  name: MatcherArgsName<T>,
  matcher: Matcher<T> | ((actual: T) => MatcherResult),
): MatcherCustom<T> {
  return new MatcherCustom({ matcher, name })
}

export type MatchRangeValueOptions = {
  min?: null | number
  max?: null | number
  optional?: null | boolean
  float?: null | boolean
}

export type MatchRangeOptions = {
  common?: null | MatchRangeValueOptions
  from?: null | MatchRangeValueOptions
  to?: null | MatchRangeValueOptions
}

const DATE_DISTANCE_MAX = 10 * 365.25 * 24 * 60 * 60 * 1000
export function matchIntDate(options?: null | MatchIntArgs): Matcher<number> {
  // Date.now() is read at every call, not at module level,
  // because package.json declares "sideEffects": false.
  // It is not read once either, because the range must follow
  // a time that a test sets for Date.now()
  const date = Date.now()
  return matchInt({
    ...options,
    min: options?.min ?? date - DATE_DISTANCE_MAX,
    max: options?.max ?? date + DATE_DISTANCE_MAX,
  }).name('int date')
}

export function matchRange(options?: null | MatchRangeOptions) {
  const fromOptions = {
    min: options?.from?.min ?? options?.common?.min,
    max: options?.from?.max ?? options?.common?.max,
    float: options?.from?.float ?? options?.common?.float,
    optional: options?.from?.optional ?? options?.common?.optional,
  }
  const toOptions = {
    min: options?.to?.min ?? options?.common?.min,
    max: options?.to?.max ?? options?.common?.max,
    float: options?.to?.float ?? options?.common?.float,
    optional: options?.to?.optional ?? options?.common?.optional,
  }
  return matchAndPipe(
    matchArray([matchRangeValue(fromOptions), matchRangeValue(toOptions)]),
    matchCustom('min <= max', (actual: NumberRangeOptional) => {
      if (actual[0] != null && actual[1] != null && actual[0] > actual[1]) {
        return `Expected range to be [min, max], got [${actual.join(', ')}]`
      }
      return true
    }),
  ).name('range')
}

function matchRangeValue(options: MatchRangeValueOptions) {
  const matcher = matchNumber({
    min: options.min,
    max: options.max,
    float: options.float,
  })
  return options.optional ? matchOptional(matcher) : matcher
}

export function matchRangeDate(args?: null | MatchRangeOptions) {
  return matchRange({
    ...args,
    common: {
      min: new Date(2020, 0, 1).getTime(),
      max: Date.now() + 15 * 60 * 1000,
      ...args?.common,
    },
  }).name('range date')
}

export function matchNot<T>(expected: Expected<T>) {
  return new MatcherNot({ expected })
}

export function matchUuid(): Matcher<string> {
  return matchString(
    /^(?:[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}|[\da-f]{32})$/i,
  ).name('uuid')
}

export function matchValueState<T>(args: MatchObject<Partial<ValueState<T>>>) {
  return matchObject<ValueState<T>>({
    [Symbol.toStringTag]: matchOptional(matchAny()),
    loading: matchOptional(matchBoolean()),
    hasValue: matchOptional(matchBoolean()),
    value: matchAny(),
    hasError: matchOptional(matchBoolean()),
    error: matchAny(),
    ...args,
  })
}

export function matchArrayBuffer<
  T extends {
    readonly byteLength: number
  },
>(
  expected?:
    | null
    | {
        readonly byteLength: number
      }
    | string,
): Matcher<T> {
  const expectedBytes =
    expected == null
      ? null
      : typeof expected === 'string'
        ? new TextEncoder().encode(expected)
        : getBytes(expected)
  return matchCustom('array buffer', (actual: T) => {
    if (
      actual == null ||
      typeof actual !== 'object' ||
      typeof actual.byteLength !== 'number'
    ) {
      // String converts a symbol too, for which a template literal throws
      return `Expected array buffer, got "${String(actual)}"`
    }
    if (expectedBytes == null) {
      return true
    }
    if (actual.byteLength !== expectedBytes.length) {
      return `Expected array buffer length to be ${expectedBytes.length}, got ${actual.byteLength}`
    }
    const actualBytes = getBytes(actual)
    for (let i = 0, len = expectedBytes.length; i < len; i++) {
      if (actualBytes[i] !== expectedBytes[i]) {
        return `Expected array buffer byte ${i} to be ${expectedBytes[i]}, got ${actualBytes[i]}`
      }
    }
    return true
  })
}

function getBytes(buffer: { readonly byteLength: number }): Uint8Array {
  return ArrayBuffer.isView(buffer)
    ? new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
    : new Uint8Array(buffer as ArrayBufferLike)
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

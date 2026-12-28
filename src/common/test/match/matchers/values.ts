import { getEnumValues } from 'src/common/object/getEnumValues'
import type { Matcher, MatcherArgsName } from '../Matcher'
import type { Expected } from '../types'
import { matchCustom } from './custom'
import { getTypeMismatch } from './getTypeMismatch'
import { matchNot, matchOrPipe } from './logic'
import { MatcherAny } from './MatcherAny'
import { MatcherIn } from './MatcherIn'
import { MatcherInstanceOf } from './MatcherInstanceOf'
import { MatcherIs } from './MatcherIs'
import { MatcherNever } from './MatcherNever'
import { MatcherRef } from './MatcherRef'
import { matchPart } from './matchPart'

/** Matches every value, also undefined, which a missing property counts as */
export function matchAny() {
  return new MatcherAny()
}

/** Matches no value. With `checkFunc(func)(matchNever(), expectedError)`, a check passes only if func throws */
export function matchNever(name?: MatcherArgsName<unknown>) {
  return new MatcherNever({ name })
}

/**
 * Creates a matcher that gets its expected value later: `ref.expected = value`. So the expected value can hold this
 * matcher itself, which serves to check a structure of any depth, such as a tree
 */
export function matchRef<T>() {
  return new MatcherRef<T>()
}

/**
 * Matches only the expected value itself, in the same way as the plain value in place of the matcher. So an object
 * matches only itself, not another one with the same content
 */
export function matchIs<T>(expected: T) {
  return new MatcherIs<T>({ expected })
}

/**
 * Like matchIs, but it also matches every value for which `actual == expected` is true, for example undefined for null,
 * or `"1"` for 1
 */
export function matchIsNonStrict<T>(expected: T) {
  return new MatcherIs<T>({ expected, nonStrict: true })
}

/** Matches null and undefined */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- With unknown, it would not fit a property of every type
export function matchNullish(): Matcher<any> {
  return new MatcherIs<unknown>({
    expected: null,
    nonStrict: true,
    name: 'nullish',
  })
}

/** Matches every value except null and undefined */
export function matchNotNullish() {
  return matchNot(matchNullish())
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

/** Matches every value of a Set or of another list, compared as a Set does */
export function matchIn<T>(expected: Set<T> | Iterable<T>) {
  return new MatcherIn<T>({ expected })
}

/** Matches every value of an enum, but not the names of its members */
export function matchEnum<T>(enumObject: Record<string, T>) {
  return matchIn(getEnumValues(enumObject))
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

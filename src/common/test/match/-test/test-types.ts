// fallow-ignore-file unused-file -- tsc reads this file with the rest of src
// Typical checks, which only have to compile. Each type of a matcher can be right by itself, while the matchers do not
// fit together. For example, if matchAny were a matcher of unknown, matchOptional(matchAny()) would fit no property.
// Nothing imports or runs this file, but tsc reads it with the rest of src
import type { ValueState } from 'src/common/async/value-state/ValueState'
import {
  check,
  type Expected,
  match,
  matchAnd,
  matchAndPipe,
  matchAny,
  matchArray,
  matchArrayBuffer,
  matchArrayIncludes,
  matchArrayItem,
  matchArrayLength,
  matchArrayWith,
  matchBoolean,
  matchConstructor,
  matchConvert,
  matchCustom,
  matchDeep,
  matchEnum,
  type Matcher,
  matchFloat,
  matchIn,
  matchInstanceOf,
  matchInt,
  matchIntDate,
  matchIs,
  matchNever,
  matchNot,
  matchNotNullish,
  matchNullish,
  matchNumber,
  matchObject,
  matchObjectEntries,
  matchObjectEntry,
  matchObjectKey,
  matchObjectKeys,
  matchObjectKeysNotNull,
  matchObjectKeyValue,
  matchObjectPartial,
  matchObjectValue,
  matchObjectValues,
  matchObjectWith,
  matchOptional,
  matchOr,
  matchRange,
  matchRangeDate,
  matchRef,
  matchString,
  matchStringLength,
  matchTypeOf,
  matchUuid,
  matchValueState,
} from '..'

type Meta = {
  parentId?: null | string
  type: string
  size?: null | number
  isShared?: null | boolean
}
type Item = {
  id: string
  metadata?: null | Meta
  content?: null | Uint8Array
  tags: string[]
  date: number
}
type Page = { items: Item[]; nextPageToken?: null | string }
type Tree = { value: number; childs: Tree[] }
/** Tells for each property whether it has to be there or must not be there */
type PropsRequired<T> = { [K in keyof T]?: boolean }

function matchId() {
  return matchString(/^\w+$/u)
}

function matchMeta({
  required,
  values,
}: {
  required?: null | PropsRequired<Meta>
  values?: null | Partial<Meta>
} = {}) {
  return matchObject<Meta>({
    parentId: matchOptional(matchId(), required?.parentId),
    type: matchString(),
    size: matchOptional(matchInt({ min: 0 }), required?.size),
    ...values,
    isShared: matchOptional(matchBoolean()),
  }).name('Meta')
}

function matchItem(required?: null | PropsRequired<Item>) {
  return matchAndPipe(
    matchObject<Item>({
      id: matchId(),
      metadata: matchOptional(matchMeta(), required?.metadata),
      content: matchOptional(matchArrayBuffer<Uint8Array>()),
      tags: matchArrayItem(null, matchString()),
      date: matchIntDate(),
    }).name('Item props'),
    matchCustom('Item date', actual =>
      actual.date > 0 ? true : `Expected date, got ${actual.date}`,
    ),
  )
}

function matchPage(): Expected<Page> {
  return matchObject<Page>({
    items: matchArrayItem(null, matchItem()),
    nextPageToken: matchOptional(matchId()),
  }).name('Page')
}

export function usage(item: Item, page: Page, value: unknown) {
  check(item)(matchItem())
  check(page)(matchPage())
  check(page.items)(matchArray([matchItem(), item]))
  check(page.items)(matchArrayLength({ max: 5 }), () => {})
  check(page.items)(matchArrayLength(5))
  check(page.items)(matchArrayLength(matchInt({ max: 5 })))
  check(page.items)(matchArrayItem({ min: 1 }, matchItem()))
  check(page.items)(matchArrayIncludes([item]))
  check(value)(matchObjectPartial({ a: matchInt(), b: matchInstanceOf(Date) }))
  check(item)(matchObjectPartial({ id: 'a' }))
  check(item)(matchObjectPartial<Item>({ id: matchId(), tags: matchAny() }))
  check(item.content)(matchOptional(matchArrayBuffer(new Uint8Array(1))))
  check(item.metadata)(matchNotNullish())
  check(item.metadata)(matchNot(matchNullish()))
  check(item.id)(matchStringLength({ min: 1 }))
  check(item.id)(matchOr(matchUuid(), 'a', matchIn(['b'])))
  check(item.date)(matchAnd(matchInt(), matchFloat(), matchNumber()))
  check(item)(matchObjectKeys(matchArray(['id', 'date'])))
  check(item)(matchObjectKeysNotNull(matchArray(['id'])))
  check(item)(matchObjectValues(matchArrayItem(null, matchNotNullish())))
  check(item)(matchObjectEntries(matchArrayItem(null, matchAny())))
  check(item)(matchObjectKey(matchString()))
  check({ a: 1, b: 2 })(matchObjectValue(matchInt()))
  check({ a: 1, b: 2 })(matchObjectKeyValue(matchString(), matchInt()))
  check({ a: 1, b: 2 })(matchObjectEntry(matchAny()))
  check([1, 2] as [number, number])(matchRange({ common: { min: 0 } }))
  check([1, 2] as [number, number])(matchRangeDate())
  check(new Date())(matchConstructor(Date))
  check(new Date())(matchObjectWith(matchInstanceOf(Date)))
  check(item)(matchObjectWith(matchCustom<Item>('a', o => o.date > 0)))
  check(item.tags)(matchConvert('first', o => o[0], matchString()))
  check(value)(matchTypeOf('string'))
  check(value)(matchTypeOf(matchOr('string', 'number')))
  check(value)(matchEnum({ a: 1, b: 'c' }))
  check(value)(matchNever())
  check<null | number>(1)(matchInt())
  check(item)(matchDeep(item))
  check(match(1, 2).result)(false)
}

export function usageState(state: ValueState<Item>) {
  return matchValueState({
    hasValue: state.hasValue,
    value: matchDeep(state.value, (value, key) => {
      if (key === 'id') {
        return matchString()
      }
      return key === 'date' ? matchOptional(value) : value
    }),
    error: state.error
      ? matchAndPipe(matchInstanceOf(Error).name(String(state.error)))
      : null,
  })
}

export function usageTree() {
  const ref = matchRef<Tree>()
  ref.expected = matchObject<Tree>({
    value: matchInt(),
    childs: matchArrayItem(null, ref),
  })
  const tree: Matcher<Tree> = ref
  return [tree, matchIs<null | Tree>(null), matchArrayWith(matchArray([1]))]
}

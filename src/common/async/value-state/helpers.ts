import { ValueState } from './ValueState'
import type {
  AsyncOrValue,
  IValueState,
  OfValueStateOrValues,
  StateOrValue,
  ValueStateUpdater,
} from './contracts'
import type { PromiseLikeOrValue } from 'src/common/types/common'
import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'

export function createValueState<TValue>(
  props: IValueState<TValue> = {},
): ValueState<TValue> {
  return new (ValueState as any)(props)
}

export function toValueState<TValue>(value: TValue) {
  return createValueState({
    value,
    hasValue: true,
  })
}

export function toValueStateError<TValue = any>(error: any) {
  return createValueState<TValue>({
    error,
    hasError: true,
  })
}

function resolveValueStates<TValues extends ValueState<any>[]>(
  values: TValues,
): ValueState<OfValueStateOrValues<TValues>> {
  const state = createValueState<OfValueStateOrValues<TValues>>({
    value: [] as any,
    hasValue: true,
  })

  for (let i = 0, len = values.length; i < len; i++) {
    const value = values[i]
    if (!(value instanceof ValueState)) {
      throw new Error(
        `[resolveValueStates] values[${i}] should be a ValueState`,
      )
    }
    state.hasValue &&= value.hasValue
    state.loading ||= value.loading
    state.hasError ||= value.hasError
    state.error ||= value.error
    state.value![i] = value.value
  }

  return state
}

/**
 * Like Promise.all(values).then(values => func(...values)), but for states.
 * When every state has a value, the result has the value that func returns for them,
 * or the error that func throws and no value.
 * Otherwise the result has no value, and func is not called.
 * The result is loading when any state is loading,
 * and has the first error of the states when func throws none.
 * Throws for an item of values that is not a ValueState
 */
export function resolveValueStatesFunc<
  TValues extends ValueState<any>[],
  TResult,
>(
  values: TValues,
  func: (...values: OfValueStateOrValues<TValues>) => TResult,
): ValueState<TResult> {
  const state = resolveValueStates(values)
  if (state.hasValue) {
    try {
      state.value = func(
        ...(state.value as OfValueStateOrValues<TValues>),
      ) as any
    } catch (error) {
      state.value = void 0
      state.hasValue = false
      state.error = error
      state.hasError = true
    }
  } else {
    state.value = void 0
  }
  return state as ValueState<TResult>
}

/**
 * Sets loading on the state, waits for valueAsync, and writes its value or its error
 * into the state, through the updater when one is given.
 * An error of valueAsync goes into the state, so the returned promise resolves with it
 */
export async function asyncToValueState<TValue>(
  valueAsync: AsyncOrValue<TValue>,
  stateOrUpdater?:
    | null
    | ValueState<TValue>
    | ValueStateUpdater<ValueState<TValue>>,
): Promise<ValueState<TValue>> {
  const updater: ValueStateUpdater<ValueState<TValue>> =
    typeof stateOrUpdater === 'function'
      ? stateOrUpdater
      : update => {
          stateOrUpdater = update(stateOrUpdater as ValueState<TValue>)
        }
  let state: ValueState<TValue>

  try {
    updater(o => {
      state = o || createValueState<TValue>()
      state.loading = true
      return state
    })

    const valuePromise: PromiseLikeOrValue<StateOrValue<TValue>> =
      typeof valueAsync === 'function' ? (valueAsync as any)() : valueAsync

    let value: StateOrValue<TValue>

    if (isPromiseLike(valuePromise)) {
      value = await valuePromise
    } else {
      value = valuePromise
    }

    if (value instanceof ValueState) {
      updater(o => {
        state = o || createValueState<TValue>()
        state.value = value.value
        state.hasValue = value.hasValue
        state.error = value.error
        state.hasError = value.hasError
        state.loading = value.loading
        return state
      })
    } else {
      updater(o => {
        state = o || createValueState<TValue>()
        state.value = value as TValue
        state.hasValue = true
        state.error = null
        state.hasError = false
        state.loading = false
        return state
      })
    }
  } catch (error) {
    updater(o => {
      state = o || createValueState<TValue>()
      state.error = error
      state.hasError = true
      state.loading = false
      return state
    })
  }

  return state!
}

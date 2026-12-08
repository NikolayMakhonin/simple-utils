/** Like the check that await makes for a thenable, but false for a function with a then method */
/* eslint-disable @typescript-eslint/no-explicit-any -- Callers narrow a union of a promise and another type, such as
   IAbortSignalFast | PromiseLike<any>, by this guard, and tsc rejects both narrower predicates: PromiseLike<unknown>
   leaves the promise in the false branch, and a parameter T | PromiseLike<T> refuses such a union */
export function isPromiseLike(value: unknown): value is PromiseLike<any> {
  return (
    value != null &&
    typeof value === 'object' &&
    // TypeScript reads then of an object exclusively after the check 'then' in value. The cast spares that check,
    // which would look the property up a second time at every call
    typeof (value as { then?: unknown }).then === 'function'
  )
}
/* eslint-enable @typescript-eslint/no-explicit-any */

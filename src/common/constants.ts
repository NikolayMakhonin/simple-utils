// eslint-disable-next-line func-style, @typescript-eslint/no-empty-function -- a constant, empty by its purpose
export const EMPTY_FUNC = () => {}
/* eslint-disable @typescript-eslint/no-explicit-any -- The empty collections serve hot code, where [] would create a
   new array at every use. A constant has one type in all its uses, and any alone fits every collection type without
   errors in correct code, while a generic function that types each use is measurably slower in browsers */
export const EMPTY_ARRAY: readonly any[] = /* @__PURE__ */ Object.freeze([])
export const EMPTY_SET: ReadonlySet<any> = new Set()
export const EMPTY_MAP: ReadonlyMap<any, any> = new Map()
/* eslint-enable @typescript-eslint/no-explicit-any */

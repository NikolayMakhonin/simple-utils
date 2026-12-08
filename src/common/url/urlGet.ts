// TODO: использовать эти хэлперы везде где требуется брать параметры из URL

function normalizeParamName(name: string): string {
  // Keeps underscores and the letters, marks, and digits of every script.
  // A replace of \W would keep the ASCII ones alone.
  // Two different names in Cyrillic or another script would become equal
  return name.replace(/[^\p{L}\p{M}\p{N}_]/gu, '').toLowerCase()
}

/**
 * The search params of urlOrParams, of location without it, or empty params
 * where no location exists, such as in Node.js. Throws on a string that is no
 * absolute URL
 */
export function urlGetParams(
  urlOrParams?: null | string | URL | URLSearchParams,
): URLSearchParams {
  if (urlOrParams instanceof URL) {
    return urlOrParams.searchParams
  }
  if (urlOrParams instanceof URLSearchParams) {
    return urlOrParams
  }
  if (typeof urlOrParams === 'string') {
    return new URL(urlOrParams).searchParams
  }
  if (typeof location !== 'undefined') {
    return new URL(location.href).searchParams
  }
  return new URLSearchParams()
}

/**
 * Gives true for true, 1, and yes, false for false, 0, and no, in any case and
 * with spaces around them, and null for every other text
 */
export function urlParamToBoolean(
  paramValue: string | null | undefined,
): boolean | null {
  if (paramValue == null) {
    return null
  }
  paramValue = paramValue.toLowerCase().trim()
  return paramValue === 'true' || paramValue === '1' || paramValue === 'yes'
    ? true
    : paramValue === 'false' || paramValue === '0' || paramValue === 'no'
      ? false
      : null
}

/**
 * The number that the whole text writes, when it is a safe integer, or null,
 * so that a text never gives a number that it does not hold
 */
export function urlParamToInt(
  paramValue: string | null | undefined,
): number | null {
  const value = urlParamToFloat(paramValue)
  // An integer outside the safe integers can differ from the text
  // of the param, because Number rounds it
  return value != null && Number.isSafeInteger(value) ? value : null
}

/**
 * The number that the whole text writes, or null for an empty text and for a
 * text that holds anything besides a number
 */
export function urlParamToFloat(
  paramValue: string | null | undefined,
): number | null {
  if (paramValue == null) {
    return null
  }
  paramValue = paramValue.trim()
  // Number reads an empty text as 0, while an empty param holds no number
  if (paramValue === '') {
    return null
  }
  // Number gives NaN for a text that holds anything besides a number,
  // while parseFloat would read 1 from 1,5
  const value = Number(paramValue)
  return isNaN(value) ? null : value
}

export type UrlGetStringsOptions = {
  /**
   * Compare names ignoring case and every character other than letters,
   * digits, and _, as a name typed by hand can differ in them
   */
  looseNames?: null | boolean
}

export type UrlGetOptions = UrlGetStringsOptions & {
  /**
   * Throw on a name that the URL sets more than once, in place of taking its
   * last value, and on a value that the getter cannot read, in place of null
   */
  strict?: null | boolean
}

/**
 * Like URLSearchParams.get, but takes the last value of a name that the URL
 * sets more than once, which a person who adds the param again expects
 * to apply
 */
export function urlGetString(
  paramName: string,
  urlOrParams?: null | string | URL | URLSearchParams,
  options?: null | UrlGetOptions,
): string | null {
  const values = urlGetStrings(paramName, urlOrParams, options)
  if (values == null) {
    return null
  }
  if (options?.strict && values.length > 1) {
    throw new Error(
      `[urlGetString] the URL sets the param (${paramName})` +
        ` ${values.length} times`,
    )
  }
  return values[values.length - 1]
}

/**
 * Like URLSearchParams.getAll, but null for a name that the URL lacks
 */
export function urlGetStrings(
  paramName: string,
  urlOrParams?: null | string | URL | URLSearchParams,
  options?: null | UrlGetStringsOptions,
): string[] | null {
  const params = urlGetParams(urlOrParams)
  if (!options?.looseNames) {
    const values = params.getAll(paramName)
    return values.length === 0 ? null : values
  }
  const normalizedParamName = normalizeParamName(paramName)
  const values: string[] = []
  params.forEach((value, key) => {
    if (normalizeParamName(key) === normalizedParamName) {
      values.push(value)
    }
  })
  return values.length === 0 ? null : values
}

/**
 * Like urlGetString, but reads the value by urlParamToBoolean
 */
export function urlGetBoolean(
  paramName: string,
  urlOrParams?: null | string | URL | URLSearchParams,
  options?: null | UrlGetOptions,
): boolean | null {
  const paramValue = urlGetString(paramName, urlOrParams, options)
  const value = urlParamToBoolean(paramValue)
  if (value == null && paramValue != null && options?.strict) {
    throw new Error(
      `[urlGetBoolean] the param (${paramName}) has the value` +
        ` (${paramValue}), which is no boolean`,
    )
  }
  return value
}

/**
 * Like urlGetString, but reads the value by urlParamToInt
 */
export function urlGetInt(
  paramName: string,
  urlOrParams?: null | string | URL | URLSearchParams,
  options?: null | UrlGetOptions,
): number | null {
  const paramValue = urlGetString(paramName, urlOrParams, options)
  const value = urlParamToInt(paramValue)
  if (value == null && paramValue != null && options?.strict) {
    throw new Error(
      `[urlGetInt] the param (${paramName}) has the value` +
        ` (${paramValue}), which is no safe integer`,
    )
  }
  return value
}

/**
 * Like urlGetString, but reads the value by urlParamToFloat
 */
export function urlGetFloat(
  paramName: string,
  urlOrParams?: null | string | URL | URLSearchParams,
  options?: null | UrlGetOptions,
): number | null {
  const paramValue = urlGetString(paramName, urlOrParams, options)
  const value = urlParamToFloat(paramValue)
  if (value == null && paramValue != null && options?.strict) {
    throw new Error(
      `[urlGetFloat] the param (${paramName}) has the value` +
        ` (${paramValue}), which is no number`,
    )
  }
  return value
}

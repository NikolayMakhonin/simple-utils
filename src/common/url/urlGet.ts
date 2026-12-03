// TODO: использовать эти хэлперы везде где требуется брать параметры из URL

function normalizeParamName(name: string): string {
  // Keeps underscores and the letters, marks, and digits of every script.
  // A replace of \W would keep the ASCII ones alone.
  // Two different names in Cyrillic or another script would become equal
  return name.replace(/[^\p{L}\p{M}\p{N}_]/gu, '').toLowerCase()
}

// TODO: write doc comments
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

// TODO: write doc comments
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

// TODO: write doc comments
export function urlParamToInt(
  paramValue: string | null | undefined,
): number | null {
  const value = urlParamToFloat(paramValue)
  // An integer outside the safe integers can differ from the text
  // of the param, because Number rounds it
  return value != null && Number.isSafeInteger(value) ? value : null
}

// TODO: write doc comments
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

// TODO: write doc comments
export function urlGetString(
  paramName: string,
  urlOrParams?: null | string | URL | URLSearchParams,
) {
  const params = urlGetParams(urlOrParams)
  const normalizedParamName = normalizeParamName(paramName)

  for (const [key, value] of params.entries()) {
    if (normalizeParamName(key) === normalizedParamName) {
      return value
    }
  }

  return null
}

// TODO: write doc comments
export function urlGetBoolean(
  paramName: string,
  urlOrParams?: null | string | URL | URLSearchParams,
) {
  return urlParamToBoolean(urlGetString(paramName, urlOrParams))
}

// TODO: write doc comments
export function urlGetInt(
  paramName: string,
  urlOrParams?: null | string | URL | URLSearchParams,
) {
  return urlParamToInt(urlGetString(paramName, urlOrParams))
}

// TODO: write doc comments
export function urlGetFloat(
  paramName: string,
  urlOrParams?: null | string | URL | URLSearchParams,
) {
  return urlParamToFloat(urlGetString(paramName, urlOrParams))
}

import { gunzipSync } from 'fflate'

/**
 * Like the check of the file tool for gzip data: whether the data starts with the two bytes that every gzip file starts
 * with, so a cut or damaged file passes it too
 */
export function isGzipCompressed(data: Uint8Array): boolean {
  // eslint-disable-next-line @typescript-eslint/no-magic-numbers -- RFC 1952 fixes these bytes at the start of every gzip member to identify the format, which the name of the function says
  return data[0] === 0x1f && data[1] === 0x8b
}

export function decompressGzip(data: Uint8Array): Uint8Array {
  return gunzipSync(data)
}

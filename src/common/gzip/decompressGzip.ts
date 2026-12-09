import { gunzipSync } from 'fflate'

/**
 * Like the check of the file tool for gzip data: whether the data starts with the two bytes that every gzip file starts
 * with, so a cut or damaged file passes it too
 */
export function isGzipCompressed(data: Uint8Array): boolean {
  // eslint-disable-next-line @typescript-eslint/no-magic-numbers -- RFC 1952 fixes these bytes at the start of every gzip member to identify the format, which the name of the function says
  return data[0] === 0x1f && data[1] === 0x8b
}

/**
 * Like gunzipSync of the Node.js module zlib, also in browsers, but exclusively for one gzip file as compressGzip makes
 * it. Gzip files joined one after another, bytes after the file, and changed bytes inside it can give a wrong result
 * without an error. Data that is cut short or is no gzip data throws
 */
export function decompressGzip(data: Uint8Array): Uint8Array {
  // The function gunzipSync of fflate decompresses the first gzip file alone, cuts its result to the length in the last
  // 4 bytes of the data, and checks no checksum. The streaming class Gunzip of fflate reads gzip files joined one after
  // another, but a decompression through it took 9.3 to 10.4 times as long on files of 100 bytes
  return gunzipSync(data)
}

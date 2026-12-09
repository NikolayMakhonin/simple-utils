import { gunzipSync } from 'fflate'

export function isGzipCompressed(data: Uint8Array): boolean {
  // eslint-disable-next-line @typescript-eslint/no-magic-numbers -- RFC 1952 fixes these bytes at the start of every gzip member to identify the format, which the name of the function says
  return data[0] === 0x1f && data[1] === 0x8b
}

export function decompressGzip(buffer: Uint8Array): Uint8Array {
  return gunzipSync(buffer)
}

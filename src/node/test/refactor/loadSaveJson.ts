import * as path from 'path'
import * as fs from 'fs'

export async function saveJson(filePath: string, json) {
  const dir = path.dirname(filePath)
  await fs.promises.mkdir(dir, { recursive: true })
  await fs.promises.writeFile(filePath, JSON.stringify(json, null, 4), {
    encoding: 'utf-8',
  })
}

/**
 * Reads a JSON file and parses it, or gives null when the file does not exist.
 * Every other error of the read rejects
 */
export async function loadJson(filePath: string) {
  let jsonStr: string
  try {
    jsonStr = await fs.promises.readFile(filePath, { encoding: 'utf-8' })
  } catch (err) {
    if (err.code === 'ENOENT') {
      return null
    }
    throw err
  }
  return JSON.parse(jsonStr)
}

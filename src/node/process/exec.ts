import { spawn, type SpawnOptions } from 'child_process'

export function exec(command: string, params: SpawnOptions = {}) {
  return new Promise<string>((resolve, reject) => {
    const proc = spawn(command, {
      shell: true,
      ...params,
    })

    const chunks: Buffer[] = []
    const chunksError: Buffer[] = []

    proc.stdout!.on('data', data => {
      chunks.push(data)
    })
    // A child whose pipe nobody reads blocks once the pipe is full
    proc.stderr!.on('data', data => {
      chunksError.push(data)
    })

    proc.on('error', err => {
      reject(err)
    })

    // 'close' comes after the output streams of the child have ended,
    // while 'exit' can come before their last data
    proc.on('close', (code, signal) => {
      const result = Buffer.concat(chunks).toString('utf8')
      if (code !== 0) {
        const stderr = Buffer.concat(chunksError).toString('utf8')
        reject(
          new Error(
            `[exec] command (${command}) exited with ${code != null ? 'code ' + code : 'signal ' + signal}` +
              `\nstderr:\n${stderr}\n`,
          ),
        )
        return
      }
      resolve(result)
    })
  })
}

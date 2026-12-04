import { spawn, type SpawnOptions } from 'child_process'

/**
 * Like the promise form of exec of child_process, but resolves with the stdout
 * alone, decoded as UTF-8, and takes the options of spawn, with shell on by default.
 * The output has no size limit, unlike maxBuffer of exec.
 * For an exit code other than 0, or an end by a signal, it rejects with an error
 * whose message holds the command, the code or the signal, the stdout, and the stderr.
 * The option stdio must keep stdout and stderr as pipes, because exec reads both
 */
export function exec(command: string, options?: null | SpawnOptions) {
  return new Promise<string>((resolve, reject) => {
    const proc = spawn(command, {
      shell: true,
      ...options,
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
              `\nstdout:\n${result}\n` +
              `\nstderr:\n${stderr}\n`,
          ),
        )
        return
      }
      resolve(result)
    })
  })
}

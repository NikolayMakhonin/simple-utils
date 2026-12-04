import { describe, it, expect } from 'vitest'
import { exec } from './exec'

describe('exec', () => {
  it(
    'finishes also when the command writes much to stderr',
    { timeout: 20 * 1000 },
    async () => {
      const size = 10 * 1024 * 1024
      const output = await exec(
        `node -e "process.stderr.write('x'.repeat(${size})); process.stdout.write('done')"`,
      )
      expect(output).toBe('done')
    },
  )

  it('rejects with the command, the exit code, the stdout, and the stderr of a failed command', async () => {
    const command = `node -e "process.stdout.write('stdout text'); process.stderr.write('stderr text'); process.exit(3)"`
    await expect(exec(command)).rejects.toThrow(
      `[exec] command (${command}) exited with code 3\nstdout:\nstdout text\n\nstderr:\nstderr text\n`,
    )
  })
})

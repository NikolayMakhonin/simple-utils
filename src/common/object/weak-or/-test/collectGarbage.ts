import * as v8 from 'v8'
import * as vm from 'vm'

let contextGc: GCFunction | null = null

/**
 * Like gc() of node --expose-gc, without the flag on the command line, and in a later task, because a WeakRef keeps
 * its target alive until the end of the task that created or read it
 */
export async function collectGarbage(): Promise<void> {
  await new Promise<void>(resolve => {
    setTimeout(resolve, 0)
  })
  if (contextGc == null) {
    // The flag exposes gc exclusively in the contexts created after it, and runInNewContext types its result as any
    v8.setFlagsFromString('--expose-gc')
    contextGc = vm.runInNewContext('gc') as GCFunction
  }
  contextGc()
}

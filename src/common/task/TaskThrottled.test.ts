import { describe, it } from 'vitest'
import { createTaskThrottled } from './TaskThrottled'
import { checkRunAtEveryMoment } from './-test/checkRunAtEveryMoment'

describe('TaskThrottled', () => {
  it('a run() at any moment of a run gets an execution that starts after it', async () => {
    await checkRunAtEveryMoment(
      execute => createTaskThrottled(execute, null).throttled,
      true,
    )
  })
})

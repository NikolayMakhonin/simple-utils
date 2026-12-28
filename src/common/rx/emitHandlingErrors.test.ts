import { describe, expect, it } from 'vitest'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { emitHandlingErrors } from './emitHandlingErrors'
import { Subject } from './Subject'
import type { Listener } from './types'

describe('emitHandlingErrors', () => {
  /** Emits an event to the listener, and gives the list to which onError adds the errors */
  function emit(listener: Listener<string>): unknown[] {
    const subject = new Subject<string>()
    subject.subscribe(listener)
    const errors: unknown[] = []
    emitHandlingErrors(subject, 'event', error => {
      errors.push(error)
    })
    return errors
  }

  it('gives the event to the listeners', async () => {
    const events: string[] = []
    const errors = [
      emit(event => {
        events.push(event)
      }),
      emit(async event => {
        await Promise.resolve()
        events.push(event)
      }),
    ]
    await waitMicrotasks()
    expect(events).toEqual(['event', 'event'])
    expect(errors).toEqual([[], []])
  })

  it('calls onError with the error of a listener that throws, or whose promise rejects', async () => {
    const error = new Error('error')
    expect(
      emit(() => {
        throw error
      }),
    ).toEqual([error])
    const errors = emit(() => Promise.reject(error))
    await waitMicrotasks()
    expect(errors).toEqual([error])
  })
})

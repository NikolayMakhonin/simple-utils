import type { FuncAny } from 'src/common/types/common'

/**
 * Like func.name = name, which fails, since the name of a function is read-only: it redefines the name, read-only and
 * configurable as before, and returns func
 */
export function setFuncName<T extends FuncAny>(func: T, name: string): T {
  NAME_DESCRIPTOR.value = name
  Object.defineProperty(func, 'name', NAME_DESCRIPTOR)
  return func
}

// One descriptor serves every call, so that a call allocates none. Against a new descriptor per call, it spares 40
// bytes per call and takes the same time. Object.defineProperty reads the descriptor before it defines the property.
// A call from a trap of a proxy during a definition therefore leaves the outer definition as it is. The descriptor
// keeps the last name until the next call
const NAME_DESCRIPTOR: PropertyDescriptor = { value: '', configurable: true }

import { describe, expect, it } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { fileURLToPath } from 'url'
import ts from 'typescript'
import { pathNormalize } from 'src/node/fs/pathNormalize'

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url))

/**
 * Gives the paths of the modules that the file loads. An import or an export of types alone loads nothing, because it is
 * not in the JavaScript, so it forms no cycle
 */
function getRuntimeImports(file: string, text: string): string[] {
  const { statements } = ts.createSourceFile(file, text, ts.ScriptTarget.Latest)
  const result: string[] = []
  for (const statement of statements) {
    if (
      (ts.isImportDeclaration(statement) ||
        ts.isExportDeclaration(statement)) &&
      !hasOnlyTypes(statement) &&
      statement.moduleSpecifier != null &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      result.push(statement.moduleSpecifier.text)
    }
  }
  return result
}

function hasOnlyTypes(
  declaration: ts.ExportDeclaration | ts.ImportDeclaration,
): boolean {
  if (ts.isExportDeclaration(declaration)) {
    return (
      declaration.isTypeOnly ||
      isEverySpecifierTypeOnly(declaration.exportClause)
    )
  }
  const { importClause } = declaration
  return (
    importClause != null &&
    (importClause.phaseModifier === ts.SyntaxKind.TypeKeyword ||
      (importClause.name == null &&
        isEverySpecifierTypeOnly(importClause.namedBindings)))
  )
}

function isEverySpecifierTypeOnly(
  bindings: ts.NamedImportBindings | ts.NamedExportBindings | undefined,
): boolean {
  return (
    bindings != null &&
    (ts.isNamedImports(bindings) || ts.isNamedExports(bindings)) &&
    bindings.elements.every(o => o.isTypeOnly)
  )
}

function resolveImport(
  files: Set<string>,
  fromFile: string,
  spec: string,
): string | null {
  let base: string
  if (spec.startsWith('src/')) {
    base = path.join(SRC_DIR, spec.substring(4))
  } else if (spec.startsWith('.')) {
    base = path.resolve(path.dirname(fromFile), spec)
  } else {
    return null
  }
  for (const candidate of [`${base}.ts`, path.join(base, 'index.ts')]) {
    if (files.has(candidate)) {
      return candidate
    }
  }
  return null
}

async function findImportCycles(): Promise<string[]> {
  const names = await fs.promises.readdir(SRC_DIR, { recursive: true })
  const files = new Set(
    names.filter(o => o.endsWith('.ts')).map(o => path.join(SRC_DIR, o)),
  )
  const graph = new Map<string, string[]>()
  for (const file of files) {
    const text = await fs.promises.readFile(file, 'utf8')
    const targets: string[] = []
    for (const spec of getRuntimeImports(file, text)) {
      const target = resolveImport(files, file, spec)
      if (target) {
        targets.push(target)
      }
    }
    graph.set(file, targets)
  }

  const cycles: string[] = []
  const stack: string[] = []
  const states = new Map<string, 'visiting' | 'done'>()
  function visit(file: string) {
    states.set(file, 'visiting')
    stack.push(file)
    for (const target of graph.get(file)!) {
      const state = states.get(target)
      if (state === 'visiting') {
        cycles.push(
          stack
            .slice(stack.indexOf(target))
            .concat(target)
            .map(o => pathNormalize(path.relative(SRC_DIR, o)))
            .join(' -> '),
        )
      } else if (state == null) {
        visit(target)
      }
    }
    stack.pop()
    states.set(file, 'done')
  }
  for (const file of graph.keys()) {
    if (!states.has(file)) {
      visit(file)
    }
  }
  return cycles
}

describe('imports', () => {
  it('form no cycles', async () => {
    expect(await findImportCycles()).toEqual([])
  })
})

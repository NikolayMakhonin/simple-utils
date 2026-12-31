import { describe, it, expect } from 'vitest'
import { createMatchPath } from './createMatchPath'
import { globToRelative } from './globToRelative'
import * as path from 'path'

/** The nearest one comes first. The last one is the folder from which the relative paths count. Its path is empty */
function getFoldersAbove(itemPath: string): string[] {
  const folder = path.posix.dirname(itemPath)
  return folder === '.' ? [''] : [folder, ...getFoldersAbove(folder)]
}

describe('createMatchPath - errors', () => {
  it('throws for a wrong combination of marks, and says how to write a name that starts with one', () => {
    for (const glob of ['!^*.js', '^^*.js', '!!*.js', '^!!a', '^!^a', '! !a']) {
      expect(() => createMatchPath({ globs: ['a', glob] })).toThrow(
        `[createMatchPath] Invalid glob (${glob}). A glob can start with one of the marks !, ^, and ^!. If a name starts with ! or ^, write ./ before it`,
      )
    }
    for (const rootDir of [null, path.resolve('root')]) {
      const matchPath = createMatchPath({ globs: ['./!a', '!./^b'], rootDir })
      expect(matchPath(path.join(rootDir ?? '', '!a'))).toBe(true)
      expect(matchPath(path.join(rootDir ?? '', '^b'))).toBe(false)
      expect(matchPath(path.join(rootDir ?? '', 'c'))).toBeNull()
    }
  })

  it('throws for a bracket without a pair and for a range that goes backwards, and says how to write a bracket', () => {
    for (const glob of [
      '[',
      '**[',
      '[[]id]',
      'a]',
      'a(b',
      'a)',
      '{a',
      '[z-a]',
    ]) {
      expect(() => createMatchPath({ globs: ['a', `x/${glob}`] })).toThrow(
        `[createMatchPath] Invalid glob (x/${glob}). Each bracket needs its pair, and a range such as [a-z] has to go forward. To match a bracket itself, put it into a class, such as [(] or [[]`,
      )
    }
  })
})

describe('createMatchPath - globs of globToRelative', () => {
  it('matches the paths that git matches by the lines of a .gitignore file', () => {
    function test(
      line: string,
      folder: string,
      matched: string,
      notMatched: string,
    ) {
      const matchPath = createMatchPath({
        globs: [globToRelative(line, folder)],
      })
      expect(matchPath(matched)).toBe(true)
      expect(matchPath(notMatched)).toBeNull()
    }
    // A backslash escape of a line, as in the Emacs line for autosave files such as #notes#
    test('\\#*\\#', '', '#notes#', 'notes')
    test('\\|x', '', '|x', 'x')
    // Characters that git reads literally, while picomatch reads them as a group,
    // an extglob, a list of variants, and alternatives
    test('a(b).txt', '', 'a(b).txt', 'ab.txt')
    test('a+(b)', '', 'a+(b)', 'abb')
    test('*.{js,ts}', '', 'x.{js,ts}', 'x.js')
    test('a|b', '', 'a|b', 'a')
    // An anchored line whose name starts with !, which git reads as a part of the name
    test('/!foo', 'src', 'src/!foo', 'src/foo')
    test('/!foo', '', '!foo', 'foo')
    test('*.log', '!old', '!old/x.log', 'old/x.log')
    // An escaped space at the end
    test('foo\\ ', '', 'foo ', 'foo')
    // Git reads ** at the end as everything inside the folder, without the folder itself
    test('foo/**', '', 'foo/a/b', 'foo')
    test('[!a]*.log', '', 'b.log', 'a.log')
    // Characters of glob syntax in the folder of the file
    test('*.log', 'app/[id]', 'app/[id]/x.log', 'app/i/x.log')
    test('*.log', 'app/(group)', 'app/(group)/x.log', 'app/group/x.log')
    test('*.log', 'a|b', 'a|b/x.log', 'b/x.log')
  })
})

describe('createMatchPath - folders that no glob matches', () => {
  /** Checks which folders get null, because a glob can include something inside them, and which get false */
  function test(
    globs: string[],
    foldersNull: string[],
    foldersFalse: string[],
  ) {
    for (const rootDir of [null, path.resolve('a (1)/[b]')]) {
      const matchPath = createMatchPath({ globs, rootDir })
      const results = [...foldersNull, ...foldersFalse].map(o => [
        o,
        matchPath(rootDir ? path.join(rootDir, o) : o, true),
      ])
      expect(results, `${globs.join(' ')} with rootDir ${rootDir}`).toEqual([
        ...foldersNull.map(o => [o, null]),
        ...foldersFalse.map(o => [o, false]),
      ])
    }
  }

  it('get false if no glob can include anything inside them', () => {
    test(['*.ts'], [''], ['a', 'a/b'])
    test(['a/'], [''], ['b', 'a/b'])
    test(['a/b/*.ts'], ['', 'a', 'a/b'], ['b', 'a/c', 'a/b/c'])
    test(['/a/b.ts'], ['', 'a'], ['b', 'a/b'])
    test(['a/*/c/*.ts'], ['', 'a', 'a/x', 'a/x/c'], ['a/x/d', 'a/x/c/d'])
    test(['a/**/*.ts'], ['', 'a', 'a/b', 'a/b/c'], ['b', 'ab'])
    test(['**/*.ts'], ['', 'a', 'a/b'], [])
    test(
      ['a/*.ts', 'b/**/*.ts', '!c/*.ts'],
      ['', 'a', 'b', 'b/c'],
      ['c', 'a/b'],
    )
  })

  it('stay open if braces or an extglob of a glob hold a slash', () => {
    test(['a/b{.ts,/c/d.ts}'], ['', 'a', 'a/b', 'a/b/c'], ['b'])
    test(['a/@(b|c/d)/*.ts'], ['', 'a', 'a/b', 'a/c/d'], ['b'])
  })

  it('stay open for a glob that matches its own text', () => {
    test(['(a)/[...b]/*.ts'], ['', '(a)', '(a)/[...b]'], ['a', '(a)/(b)'])
    test(['(a)/[...b]/c.ts'], ['', '(a)', '(a)/[...b]'], ['a', '(a)/(b)'])
    test(['a}/b.ts'], ['', 'a}'], ['a', 'c'])
    // The second glob gives the same pattern for its folder as the first one, because [(] is only another way to write
    // a parenthesis. But the folder with the name [b-c] stays open only by the text of the first glob
    test(['(a)/[b-c]/*.ts', '[(]a[)]/[b-c]/*.js'], ['(a)/[b-c]'], ['a'])
  })

  it('stay open above each path that a glob includes, for every kind of syntax', () => {
    const names = [
      ...['a', '*', '**', '?', '[ab]', '[!a]', 'a*', '**a', '(a)', '{a,b}'],
      ...['{a/b,c}', '{a,b/**}', '{a,{b,c}/a}', '!(a)', '!(a/b)', '+(a|b)'],
      ...['@(a/b|c)', '@(a|+(b)/c)', '[(]a[)]'],
    ]
    const globs = [...names, ...names.flatMap(a => names.map(b => `${a}/${b}`))]
    const pathNames = ['a', 'b', 'c', '(a)']
    let paths = ['']
    const pathsAll: string[] = []
    for (let i = 0; i < 4; i++) {
      paths = paths.flatMap(a => pathNames.map(b => path.posix.join(a, b)))
      pathsAll.push(...paths)
    }
    const included = new Set<string>()
    const closed: string[] = []
    for (const glob of globs) {
      const matchPath = createMatchPath({ globs: [`./${glob}`] })
      for (const itemPath of pathsAll.filter(o => matchPath(o))) {
        included.add(glob)
        closed.push(
          ...getFoldersAbove(itemPath)
            .filter(o => matchPath(o, true) === false)
            .map(o => `${o} for ${itemPath} by ${glob}`),
        )
      }
    }
    expect(closed).toEqual([])
    expect(globs.filter(o => !included.has(o))).toEqual([])
  })

  it('get null above rootDir, and false beside it', () => {
    const rootDir = path.resolve('a/b')
    const matchPath = createMatchPath({ globs: ['*.ts'], rootDir })
    for (const folder of ['a', '.', path.parse(rootDir).root]) {
      expect(matchPath(path.resolve(folder), true)).toBeNull()
    }
    expect(matchPath(path.resolve('a/c'), true)).toBe(false)
    expect(matchPath(path.resolve('b'), true)).toBe(false)
  })

  it('get null if the caller does not say that they are folders', () => {
    const matchPath = createMatchPath({ globs: ['a/*.ts'] })
    expect(matchPath('b')).toBeNull()
    expect(matchPath('b', false)).toBeNull()
    expect(matchPath('b', true)).toBe(false)
    // A slash at the end says so too
    expect(matchPath('b/')).toBe(false)
  })
})

describe('createMatchPath - excluded folders', () => {
  /** Gives the paths that a walk finds. It asks for each folder above a path first, and skips the folder with false */
  function find(globs: string[], paths: string[]): string[] {
    const matchPath = createMatchPath({ globs })
    return paths.filter(
      o =>
        getFoldersAbove(o).every(dir => matchPath(dir, true) !== false) &&
        matchPath(o),
    )
  }

  it('are open for what a later glob includes, and everything else inside them stays excluded', () => {
    const paths = ['a.txt', 'dist/keep.txt', 'dist/a.txt', 'dist/b/keep.txt']
    for (const glob of ['!dist', '!dist/', '!dist/**', '^dist', '^dist/**']) {
      expect(find(['**/*', glob, 'dist/keep.txt'], paths), glob).toEqual([
        'a.txt',
        'dist/keep.txt',
      ])
      expect(find(['**/*', 'dist/keep.txt', glob], paths), glob).toEqual([
        'a.txt',
      ])
    }
    expect(find(['!dist', '**/keep.txt'], paths)).toEqual([
      'dist/keep.txt',
      'dist/b/keep.txt',
    ])
  })

  it('get null only if a later glob can include something inside them', () => {
    const matchPath = createMatchPath({
      globs: ['**/*', '!a', 'a/b/c.txt', '!d', '!a/b/e'],
    })
    for (const folder of ['a', 'a/b']) {
      expect(matchPath(folder, true), folder).toBeNull()
    }
    for (const folder of ['a/f', 'a/b/e', 'a/b/f', 'd']) {
      expect(matchPath(folder, true), folder).toBe(false)
    }
    // A file has nothing inside it
    expect(matchPath('a', false)).toBe(false)
  })

  it('exclude also a path that no glob matches, if they are open', () => {
    for (const glob of ['!a', '^a']) {
      const matchPath = createMatchPath({ globs: [glob, 'a/b'] })
      expect(matchPath('a/b'), glob).toBe(true)
      expect(matchPath('a/c'), glob).toBe(false)
      expect(matchPath('c'), glob).toBeNull()
    }
  })

  it('a folder inside them that a later glob includes holds what it holds without the exclusion', () => {
    const paths = ['dist/keep/a.txt', 'dist/keep/b/c.log', 'dist/a.txt']
    expect(find(['**/*', '!dist', 'dist/keep'], paths)).toEqual([
      'dist/keep/a.txt',
      'dist/keep/b/c.log',
    ])
    expect(find(['**/*.txt', '!dist', 'dist/keep'], paths)).toEqual([
      'dist/keep/a.txt',
    ])
    // But dist/** excludes also each path inside the folder by itself
    expect(find(['**/*', '!dist/**', 'dist/keep'], paths)).toEqual([])
    expect(find(['**/*', '!dist/**', 'dist/keep/**'], paths)).toEqual([
      'dist/keep/a.txt',
      'dist/keep/b/c.log',
    ])
  })

  it('^! brings back nothing inside a folder that is ignored, as in git', () => {
    const paths = ['dist/a.txt', 'dist/keep.txt']
    for (const glob of ['^dist', '^dist/**']) {
      const globs = ['**/*', glob, '^!dist/a.txt']
      expect(find(globs, paths), glob).toEqual([])
    }
    // Also if another glob has opened the folder
    const globs = ['**/*', '^dist', '^!dist/a.txt', 'dist/keep.txt']
    expect(find(globs, paths)).toEqual(['dist/keep.txt'])
    expect(find(['**/*', '^dist/*', '^!dist/a.txt'], paths)).toEqual([
      'dist/a.txt',
    ])
  })

  it('a walk finds what the rules say, for every list of up to 3 globs', () => {
    type Condition = [mark: string, glob: string]
    const paths = ['a', 'b', 'a/a', 'a/b', 'b/a', 'a/a/b', 'a/b/a', 'b/a/b']
    const conditions = ['', '!', '^', '^!'].flatMap(mark =>
      ['a', 'a/b', 'a/**', '*', '**'].map((glob): Condition => [mark, glob]),
    )
    // A single glob tells which items it matches
    const matched = new Set(
      conditions.flatMap(([, glob]) => {
        const matchPath = createMatchPath({ globs: [glob] })
        const items = ['', ...paths]
        return items.filter(o => matchPath(o)).map(o => `${glob} ${o}`)
      }),
    )

    /** Goes from the upper folder down to the path. An excluded folder passes its exclusion on to what is inside it */
    function isIncluded(list: Condition[], itemPath: string): boolean {
      let excludingIndex = -1
      let isItemIncluded = false
      for (const item of [itemPath, ...getFoldersAbove(itemPath)].reverse()) {
        let index = -1
        let ignoringIndex = -1
        list.forEach(([mark, glob], i) => {
          if (matched.has(`${glob} ${item}`)) {
            ignoringIndex = mark === '^' ? i : -1
            index = mark.startsWith('^') ? index : i
          }
        })
        const isExcluded = ignoringIndex >= 0 || list[index]?.[0] === '!'
        index = Math.max(index, ignoringIndex)
        if (index >= excludingIndex) {
          excludingIndex = isExcluded ? index : -1
          isItemIncluded =
            !isExcluded && (index >= 0 || list.every(([mark]) => mark))
        } else {
          isItemIncluded = false
        }
      }
      return isItemIncluded
    }

    let lists: Condition[][] = [[]]
    for (let length = 1; length <= 3; length++) {
      lists = lists.flatMap(list => conditions.map(o => [...list, o]))
      for (const list of lists) {
        const globs = list.map(o => o.join(''))
        expect(find(globs, paths), globs.join(' ')).toEqual(
          paths.filter(o => isIncluded(list, o)),
        )
      }
    }
  })

  it('a path inside a folder with false is judged by itself, because a walk can begin inside the folder', () => {
    const matchPath = createMatchPath({ globs: ['**/*', '^node_modules'] })
    expect(matchPath('node_modules', true)).toBe(false)
    expect(matchPath('node_modules/a', true)).toBe(true)
    expect(matchPath('node_modules/a/b.js', false)).toBe(true)
  })
})

describe('createMatchPath - marks', () => {
  /** Checks which paths the globs include, which they exclude, and about which they say nothing */
  function test(
    globs: string[],
    included: string[],
    excluded: string[],
    rest: string[],
    noCase?: boolean,
  ) {
    const matchPath = createMatchPath({ globs, noCase })
    const results = [...included, ...excluded, ...rest].map(o => [
      o,
      matchPath(o),
    ])
    expect(results, globs.join(' ')).toEqual([
      ...included.map(o => [o, true]),
      ...excluded.map(o => [o, false]),
      ...rest.map(o => [o, null]),
    ])
  }

  it('a glob without a mark includes', () => {
    test(['*.js', '*.ts'], ['a.js', 'b.ts'], [], ['a.txt', 'src/a.js'])
  })

  it('! excludes, and a later glob overrides an earlier one', () => {
    test(['!*.js'], ['a.ts'], ['a.js'], [])
    test(['*.js', '!*.test.js'], ['a.js'], ['a.test.js'], ['a.ts'])
    test(
      ['*.js', '!*.test.js', 'a.test.js'],
      ['a.js', 'a.test.js'],
      ['b.test.js'],
      ['a.ts'],
    )
    // The folder a/ is open, because the second glob includes a file inside it
    test(['!**', '**/*.js'], ['a.js', 'a/b.js'], ['a', 'a.ts'], ['a/'])
    test(
      ['**/*', '!dist/**', 'dist/keep.txt', '!.env*', '.env.example'],
      ['a.js', 'src/a.js', 'dist/keep.txt', '.env.example'],
      ['dist', 'dist/a.js', '.env', '.env.local'],
      [],
    )
  })

  it('^ excludes too, and ^! gives back what the globs without ^ say', () => {
    test(['^*.js'], ['a.ts'], ['a.js'], [])
    test(['^!*.js'], ['a.js', 'a.ts'], [], [])
    test(['*.js', '^*.test.js'], ['a.js'], ['a.test.js'], ['a.ts'])
    test(
      ['a/*', '!a/b*', '^a/**', '^b', '^!a/*.js', '^!b'],
      ['a/a.js'],
      ['a/a.ts', 'a/b.js', 'a/b.ts'],
      ['b', 'c'],
    )
    test(
      ['**/*', '^a/**', '^!a/b/**', '^a/b/secret.js'],
      ['c.js', 'a/b/c.js'],
      ['a/c.js', 'a/b/secret.js'],
      [],
    )
  })

  it('a later glob without ^ overrides ^ too', () => {
    test(['^a/**', 'a/b', '!a/c'], ['a/b'], ['a/a', 'a/c'], ['b'])
    test(['^a/**', '!a/c', '^!a/**'], ['a/a'], ['a/c'], [])
    test(['a/*', '^a/b', 'a/b', '^a/b'], ['a/a'], ['a/b'], [])
  })

  it('spaces around a glob and its marks do not count', () => {
    test([' * ', ' ! a ', '^ b', '^ ! c'], ['c', 'd'], ['a', 'b'], ['a/d'])
  })

  it('a list that only excludes includes everything else, and an empty list everything', () => {
    test(['!a', '^b', '^!c'], ['', 'c', 'd', 'd/', 'd/e'], ['a', 'a/', 'b'], [])
    test([], ['', 'a', 'a/', 'a/b'], [], [])
    const rootDir = path.resolve('root')
    const matchPath = createMatchPath({ globs: ['!a'], rootDir })
    expect(matchPath(path.join(rootDir, 'a'), true)).toBe(false)
    expect(matchPath(path.resolve('beside'), true)).toBe(true)
  })

  it('an empty glob does not count', () => {
    for (const glob of ['', ' ', '!', '^', '^!']) {
      test([glob], ['', 'a', 'a/'], [], [])
      test([glob, 'a'], ['a'], [], ['', 'b'])
    }
    const rootDir = path.resolve('root')
    const matchPath = createMatchPath({ globs: ['', '!', '^', 'a'], rootDir })
    expect(matchPath(rootDir)).toBeNull()
  })

  it('noCase concerns every glob', () => {
    test(['*.JS', '^A*'], ['b.JS', 'b.js'], ['a.JS', 'A.js'], ['b.ts'], true)
    test(['*.JS', '^A*'], ['b.JS', 'a.JS'], ['A.JS'], ['b.js'], false)
  })
})

describe('createMatchPath - rootDir', () => {
  it('can have folders whose names hold characters of glob syntax', () => {
    for (const dir of ['a (x86)/[old]/{b}', ' a|b "c"/+(d)/!e/^f/*?']) {
      const rootDir = path.resolve(dir)
      const matchPath = createMatchPath({
        globs: ['**/*.js', '(app)/[...id]/a.ts'],
        rootDir,
      })
      for (const name of ['x.js', 'sub/y.js', '(app)/[...id]/a.ts']) {
        expect(matchPath(path.join(rootDir, name)), name).toBe(true)
      }
    }
    // The brackets of rootDir are no class of characters
    const rootDir = path.resolve('a[bc]')
    const matchPath = createMatchPath({ globs: ['**'], rootDir })
    expect(matchPath(path.resolve('a[bc]/x.js'))).toBe(true)
    expect(matchPath(path.resolve('ab/x.js'))).toBeNull()
  })

  it('changes no answer against relative paths, for every list of up to 3 globs', () => {
    const conditions = ['', '!', '^', '^!'].flatMap(mark =>
      ['a', 'a/b', '**'].map(glob => mark + glob),
    )
    const items = ['', 'a', 'b', 'a/a', 'a/b', 'a/b/c'].flatMap(o => [
      { itemPath: o, isDirectory: false },
      { itemPath: o, isDirectory: true },
    ])

    function getAnswers(globs: string[], rootDir: null | string) {
      const matchPath = createMatchPath({ globs, rootDir })
      return items.map(({ itemPath, isDirectory }) => [
        itemPath,
        matchPath(
          rootDir ? path.join(rootDir, itemPath) : itemPath,
          isDirectory,
        ),
      ])
    }

    const rootDir = path.resolve('a (1)/[b]')
    let lists: string[][] = [[]]
    for (let length = 1; length <= 3; length++) {
      lists = lists.flatMap(list => conditions.map(o => [...list, o]))
      for (const globs of lists) {
        expect(getAnswers(globs, rootDir), globs.join(' ')).toEqual(
          getAnswers(globs, null),
        )
      }
    }
  })

  it('a path such as ../c does not lie inside the folder from which the paths count, also without rootDir', () => {
    function test(globs: string[], included: string[], excluded: string[]) {
      for (const rootDir of [null, path.resolve('x/y/z')]) {
        const matchPath = createMatchPath({ globs, rootDir })
        const results = [...included, ...excluded].map(o => [
          o,
          matchPath(rootDir ? path.join(rootDir, o) : o),
        ])
        expect(results, `${globs.join(' ')} with rootDir ${rootDir}`).toEqual([
          ...included.map(o => [o, true]),
          ...excluded.map(o => [o, false]),
        ])
      }
    }
    // The excluded folder lies inside .. or ../.. here, so its exclusion does not count for these folders
    test(['../**', '!**', '../a/b'], ['..', '../c', '../a/b'], ['', 'c'])
    test(['../../**', '!..', '../../a/b'], ['../..', '../../c'], ['..'])
    // But it counts for what lies inside the excluded folder
    test(['../**', '!../a', '../a/b'], ['../c', '../a/b'], ['../a', '../a/c'])
  })

  it('can be relative, and a glob can lead out of it', () => {
    const matchPath = createMatchPath({
      globs: ['../(other)/*.js', 'c/../b.js'],
      rootDir: 'a (x86)/sub',
    })
    expect(matchPath(path.resolve('a (x86)/(other)/x.js'))).toBe(true)
    expect(matchPath(path.resolve('a (x86)/sub/b.js'))).toBe(true)
    expect(matchPath(path.resolve('a (x86)/sub/x.js'))).toBeNull()
    expect(matchPath('b.js')).toBeNull()
    // In the first glob, [id] stands for one of the characters i and d, and in rootDir for itself
    const matchFolder = createMatchPath({
      globs: ['../[id]/a.js', 'b/a.js'],
      rootDir: 'x/[id]',
    })
    expect(matchFolder(path.resolve('x/i'), true)).toBeNull()
    expect(matchFolder(path.resolve('x/[id]'), true)).toBeNull()
    expect(matchFolder(path.resolve('x/a'), true)).toBe(false)
  })

  it('can be the root folder of the drive', () => {
    const { root } = path.parse(process.cwd())
    const matchPath = createMatchPath({ globs: ['**/*.js'], rootDir: root })
    expect(matchPath(path.join(root, 'x.js'))).toBe(true)
    expect(matchPath(path.join(root, 'sub', 'x.js'))).toBe(true)
    expect(matchPath(root, true)).toBeNull()
    expect(createMatchPath({ globs: ['**'], rootDir: root })(root)).toBe(true)
  })

  it('a glob with a slash at the end matches only folders, also without rootDir', () => {
    for (const rootDir of [null, path.resolve('root')]) {
      const matchPath = createMatchPath({ globs: ['**/a/', '**/b'], rootDir })
      const pathA = path.join(rootDir ?? '', 'x/a')
      expect(matchPath(pathA, true)).toBe(true)
      expect(matchPath(pathA, false)).toBeNull()
      expect(matchPath(pathA)).toBeNull()
      // A slash at the end of the path says too that it is a folder
      expect(matchPath(`${pathA}/`)).toBe(true)
      expect(matchPath(`${pathA}/`, true)).toBe(true)
      const pathB = path.join(rootDir ?? '', 'x/b')
      for (const isDirectory of [true, false, null]) {
        expect(matchPath(pathB, isDirectory)).toBe(true)
        expect(matchPath(`${pathB}/`, isDirectory)).toBe(true)
      }
    }
  })
})

describe('createMatchPath - paths with the names . and ..', () => {
  /** Checks that each spelling of the path gets the same answer as the path, for several lists of globs */
  function test(itemPath: string, spellings: string[]) {
    const rootDir = path.resolve('x/y')
    for (const globs of [
      ...[['a/b'], ['**'], ['!**'], ['.'], ['../a/*'], ['!a', 'a/b']],
      ['^**', 'a/b'],
      ['../**', '!../a', '../a/b'],
    ]) {
      for (const isDirectory of [true, false]) {
        const matchRelative = createMatchPath({ globs })
        const relative = matchRelative(itemPath, isDirectory)
        const matchAbsolute = createMatchPath({ globs, rootDir })
        const absolute = matchAbsolute(
          path.join(rootDir, itemPath),
          isDirectory,
        )
        const results = spellings.map(o => [
          o,
          matchRelative(o, isDirectory),
          // Unlike path.join, this keeps the names . and ..
          matchAbsolute(`${rootDir}/${o}`, isDirectory),
        ])
        expect(results, `${globs.join(' ')} with ${isDirectory}`).toEqual(
          spellings.map(o => [o, relative, absolute]),
        )
      }
    }
  }

  it('get the same answer as without them', () => {
    test('a', ['./a', '././a', 'a/.', 'b/../a', '.\\a', './a/'])
    test('a/b', ['./a/b', 'a/./b', 'a/c/../b', './c/../a/./b'])
    test('../a', ['./../a', 'b/../../a', '../b/../a', '.././a'])
    test('..', ['../', './..', 'a/../..', '../.'])
    test('../..', ['../../', '.././..'])
  })

  it('the folder from which the paths count gets the same answer for its empty path and for a dot', () => {
    test('', ['.', './', './.', 'a/..', './a/../'])
  })

  it('names that only begin with dots stay as they are', () => {
    const matchPath = createMatchPath({ globs: ['.a/..b/...c'] })
    expect(matchPath('.a/..b/...c')).toBe(true)
    expect(matchPath('./.a/..b/...c')).toBe(true)
    expect(matchPath('a/b/c')).toBeNull()
  })
})

describe('createMatchPath - one glob', () => {
  describe('matches these paths, and gives null for the others', () => {
    function test(
      glob: string,
      matched: string[],
      others: string[],
      noCase?: boolean,
    ) {
      const matchPath = createMatchPath({ globs: [glob], noCase })
      const results = [...matched, ...others].map(o => [o, matchPath(o)])
      expect(results, `${glob} with noCase ${noCase}`).toEqual([
        ...matched.map(o => [o, true]),
        ...others.map(o => [o, null]),
      ])
    }

    it('one star', () => {
      test('*', ['a', 'b', '1', 'x.js', 'test'], ['a/b', 'x/y', ''])
      test('*.js', ['a.js', 'x.js', '1.js'], ['a.ts', 'a', 'a.js/b'])
      test('*a', ['a', 'ba', 'xa', '123a'], ['ab', 'a/b', ''])
      test('a*', ['a', 'ab', 'aaa', 'a123'], ['ba', 'a/b', ''])
      test('*a*', ['a', 'ab', 'ba', 'xax', '123a456'], ['b', 'x', ''])
      test('a/*', ['a/b', 'a/x', 'a/1'], ['a', 'b', 'a/b/c'])
      test('*/b', ['a/b', 'x/b', '1/b'], ['b', 'a', 'a/b/c'])
      test('*/*/c', ['a/b/c', 'x/y/c', '1/2/c'], ['a/c', 'c', 'a/b/c/d'])
      test('a/*/c', ['a/b/c', 'a/x/c', 'a/1/c'], ['a/c', 'b/c', 'a/b/c/d'])
      test('*/*', ['a/b', 'x/y', '1/2'], ['a', 'a/b/c'])
      test('*/*/*', ['a/b/c', 'x/y/z', '1/2/3'], ['a/b', 'a/b/c/d'])
    })

    it('names that start with a dot match like others', () => {
      test('*', ['.a', '...a'], ['.a/b', '.', '..'])
      test('**/*.js', ['.a.js', '.a/.b/c.js'], ['.a'])
      test('?a', ['.a'], ['a'])
    })

    it('two stars as a name', () => {
      test('**', ['a', 'a/b', 'a/b/c', 'x/y/z/w'], [])
      test('**/*', ['a', 'a/b', 'a/b/c', 'x/y/z/w'], [])
      test('**/a', ['a', 'x/a', 'x/y/a', '1/2/3/a'], ['b', 'a/b', 'xa'])
      test('a/**', ['a', 'a/b', 'a/b/c', 'a/x/y/z'], ['b', 'x/a'])
      test(
        '**/a/**',
        ['a/b', 'a/b/c', 'x/a/y', '1/a/2/3', 'a', 'x/a'],
        ['', 'x'],
      )
      test('**/*.js', ['a.js', 'x/a.js', 'x/y/z.js'], ['a.ts', 'a', 'x/a'])
      test('**/', ['src/', 'a/b/'], ['src', 'a/b', 'file.js', 'src/file.js'])
    })

    it('no wildcard', () => {
      test('a', ['a'], ['b', 'a/b', '', 'aa'])
      test('a/b', ['a/b'], ['a', 'a/b/c'])
      test('a/b/c', ['a/b/c'], ['a/b', 'a/b/c/d'])
      test('file.txt', ['file.txt'], ['file.js', 'src/file.txt'])
      test(
        '.gitignore',
        ['.gitignore'],
        ['gitignore', 'src/.gitignore', '.git'],
      )
      test('.env', ['.env'], ['env', 'src/.env', '.env.local'])
    })

    it('one and two stars together', () => {
      test('*/**.js', ['a/b.js'], ['a.js', 'a/b', 'x/y/z.js'])
      test('**/*.js', ['a.js', 'x/y.js'], ['a', 'a/b'])
      test('*/**/a', ['x/a', 'x/y/a', '1/2/a'], ['a', 'x/a/b'])
      test(
        '**/*/*.js',
        ['a/b.js', 'x/y/z.js', '1/2/3.js', 'a/b/c/d.js'],
        ['a.js'],
      )
      test(
        '*/**/*.js',
        ['a/b.js', 'a/x/y.js', 'src/lib/file.js'],
        ['a.js', 'b.js'],
      )
      test('**/*/*', ['a/b/c', 'x/y/z', '1/2/3', 'a/b'], ['a'])
      test('*/*/**', ['a/b/c', 'a/b/c/d', 'x/y/z/w'], ['a/b', 'a'])
      test('**/*/a', ['x/y/a', '1/2/a', 'src/lib/a', 'x/a'], ['a'])
      test('*/a/**', ['x/a/b', '1/a/2', 'src/a/lib/file'], ['a/b', 'x/b'])
      test('a/**/*/b', ['a/x/y/b', 'a/1/2/b', 'a/src/lib/b', 'a/x/b'], ['a/b'])
      test('**/a/*/b', ['x/a/y/b', '1/a/2/b', 'src/a/lib/b'], ['a/b', 'x/a/b'])
      test(
        '*/a/b/**',
        ['x/a/b/c', '1/a/b/2', 'src/a/b/file'],
        ['a/b/c', 'x/b/c'],
      )
      test(
        '**/*/b/*',
        ['x/y/b/c', '1/2/b/3', 'src/lib/b/file', 'x/b/c'],
        ['x/y/b'],
      )
      test('a/**/*/*', ['a/b/c/d', 'a/x/y/z', 'a/1/2/3', 'a/b/c'], ['a/b'])
      test('*/a/**/b', ['x/a/b', 'x/a/y/b', '1/a/2/3/b'], ['a/b', 'x/b'])
      test(
        '**/*/*/*.js',
        ['a/b/c.js', 'x/y/z.js', '1/2/3.js'],
        ['a/b.js', 'a.js'],
      )
      test('*/**/*/a', ['x/y/z/a', '1/2/3/a', 'src/lib/test/a', 'x/y/a'], ['a'])
      test('a/*/b/**', ['a/x/b/c', 'a/1/b/2', 'a/y/b/file'], ['a/b/c', 'a/x/c'])
      test(
        '**/a/*/c',
        ['x/a/b/c', '1/a/2/c', 'src/a/lib/c', 'a/b/c'],
        ['x/a/c'],
      )
      test('*/b/**/c', ['x/b/c', 'x/b/y/c', '1/b/2/3/c'], ['b/c', 'x/c'])
      test(
        'a/**/b/*.js',
        ['a/b/c.js', 'a/x/b/y.js', 'a/1/2/b/3.js'],
        ['a/b.js', 'a/c.js'],
      )
      test(
        '**/a/*/*.js',
        ['src/a/b/lib.js'],
        ['x/a/b.js', '1/a/3/4/5.js', 'a/b.js', 'x/a.js'],
      )
      test(
        '*/a/**/*.js',
        ['x/a/b.js', 'x/a/y/z.js', '1/a/2/3.js'],
        ['a/b.js', 'x/b.js'],
      )
      test('**/*a*/*', ['xa/b', 'x/ya/b', 'x/y/za/b', 'a/b'], ['x/a'])
      test('*/*a*/**', ['x/ya/b', 'x/ya/b/c', '1/2a/3/4', 'x/a/b'], ['ya/b'])
    })

    it('characters without a meaning', () => {
      test('a-b', ['a-b'], ['ab', 'a_b', 'a/b'])
      test('a_b', ['a_b'], ['ab', 'a-b', 'a/b'])
      test('a.b', ['a.b'], ['ab', 'a_b', 'a/b'])
      test('a b', ['a b'], ['ab', 'a_b', 'a/b'])
      test('a@b', ['a@b'], ['ab', 'a_b', 'a/b'])
      test('a#b', ['a#b'], ['ab', 'a_b', 'a/b'])
      test('a$b', ['a$b'], ['ab', 'a_b', 'a/b'])
      test('a%b', ['a%b'], ['ab', 'a_b', 'a/b'])
      test('a&b', ['a&b'], ['ab', 'a_b', 'a/b'])
      test('a+b', ['a+b'], ['ab', 'a_b', 'a/b'])
      test('a=b', ['a=b'], ['ab', 'a_b', 'a/b'])
      test('a[b]', ['a[b]', 'ab'], ['a_b', 'a/b'])
      test('a{b}', ['a{b}'], ['ab', 'a_b', 'a/b'])
      test('a"b"', ['a"b"'], ['a_b', 'a/b'])
      test('c++', ['c++'], ['c+', 'c+++', 'c'])
      test('a$$', ['a$$'], ['a$', 'a'])
      test('{+a,+b}.ts', ['+a.ts', '+b.ts'], ['a.ts', '.ts'])
      test('[ab]+c', ['a+c', 'b+c'], ['aac', 'ac'])
    })

    it('parentheses match themselves, except in a list with | and after one of ? * + @ !', () => {
      test('a(b)', ['a(b)'], ['ab', 'a_b', 'a/b'])
      test('(app)/**', ['(app)', '(app)/a', '(app)/a/b'], ['app/a', 'a'])
      test('(a)/(b)/*.ts', ['(a)/(b)/c.ts'], ['a/b/c.ts', '(a)/b/c.ts'])
      test('a (1)*', ['a (1)', 'a (1).txt'], ['a 1'])
      test('*.(js|ts)', ['a.js', 'a.ts'], ['a.(js)', 'a.jsts'])
      test('?(a)b', ['ab', 'b'], ['(a)b', 'aab'])
      test('*(a)b', ['ab', 'b', 'aab'], ['(a)b'])
      test('+(a|b)c', ['ac', 'abc'], ['c', '(a)c'])
      test('@(a|b)c', ['ac', 'bc'], ['c', 'abc'])
      test('x!(a)', ['x', 'xb'], ['xa'])
    })

    it('a glob without a wildcard matches the path of the same text', () => {
      test('a/[...b]/(c)/{d,e}.ts', ['a/[...b]/(c)/{d,e}.ts'], ['a/b'])
      test('+(a)b', ['+(a)b', 'ab'], ['b'])
    })

    it('unicode', () => {
      test('файл', ['файл'], ['file', 'src/файл'])
      test('测试', ['测试'], ['test', 'src/测试'])
      test('🎉', ['🎉'], ['test', 'src/🎉'])
      test('café', ['café'], ['cafe', 'src/café'])
      test('naïve', ['naïve'], ['naive', 'src/naïve'])
      test('résumé', ['résumé'], ['resume', 'src/résumé'])
      test('тест', ['тест'], ['test', 'src/тест'])
      test('テスト', ['テスト'], ['test', 'src/テスト'])
      test('한글', ['한글'], ['test', 'src/한글'])
    })

    it('braces', () => {
      test('*.{js,ts}', ['a.js', 'b.ts', 'c.js', 'd.ts'], ['a.txt', 'a.css'])
      test('*.{json,yaml}', ['a.json', 'b.yaml', 'c.json'], ['a.js', 'a.yml'])
      test(
        'test.{spec,test}.js',
        ['test.spec.js', 'test.test.js'],
        ['test.js', 'spec.js'],
      )
      test('{a,b,c}', ['a', 'b', 'c'], ['d', 'ab', 'abc'])
      test(
        '{src,lib}/*.js',
        ['src/a.js', 'lib/b.js'],
        ['test/c.js', 'src/a.ts'],
      )
      test(
        '**/{dist,build}/*.js',
        ['dist/a.js', 'build/b.js', 'x/dist/c.js'],
        ['src/a.js'],
      )
    })

    it('brackets', () => {
      test('[abc]', ['a', 'b', 'c'], ['d', 'ab', 'abc'])
      test('[0-9]', ['0', '5', '9'], ['a', '10', ''])
      test('[a-z]', ['a', 'm', 'z'], ['A', '0', 'aa'])
      test('[A-Z]', ['A', 'M', 'Z'], ['a', '0', 'AA'])
      test(
        'file[0-9].js',
        ['file0.js', 'file5.js', 'file9.js'],
        ['file.js', 'file10.js'],
      )
      test('[!abc]', ['d', 'e', '!'], ['a', 'b', 'c', '/'])
      test('[^abc]', ['d', 'e', '^'], ['a', 'b', 'c', '/'])
      test('[a-z][0-9]', ['a1', 'b2', 'z9'], ['aa', '11', 'A1'])
      test('[[:digit:]]', ['5'], ['d', ':'])
      // A class of one character is the way to match a special character itself
      test('[*][(]a[)]', ['*(a)'], ['b(a)', '*a'])
      test('[[]*[]][{][}]', ['[]{}', '[a]{}'], ['a', '[a]'])
    })

    it('question mark', () => {
      test('?', ['a', '1', 'x'], ['aa', '', 'ab'])
      test('a?', ['ab', 'ax', 'a1'], ['a', 'aaa', 'a/b'])
      test('?a', ['ba', 'xa', '1a', 'aa'], ['a', 'a/b'])
      test('a?c', ['abc', 'axc', 'a1c'], ['ac', 'abbc', 'a/c'])
      test(
        'file?.js',
        ['file1.js', 'filea.js', 'filex.js'],
        ['file.js', 'file10.js'],
      )
      test('??', ['ab', '12', 'xy'], ['a', 'abc'])
      test('???', ['abc', '123', 'xyz'], ['ab', 'abcd'])
      test('test?.ts', ['test1.ts', 'testa.ts'], ['test.ts', 'test10.ts'])
    })

    it('a slash at the start and at the end', () => {
      test('/a/*.js', ['a/x.js'], ['x.js', 'b/a/x.js'])
      test('*/', ['src/', 'test/', 'lib/'], ['src', 'file.js'])
      test('**/', ['src/', 'test/lib/', 'a/b/c/'], ['src', 'file.js'])
      test('src/', ['src/'], ['src'])
      test('a/b/', ['a/b/'], ['a/b', 'a/b/c'])
      test(
        '**/test/',
        ['test/', 'src/test/', 'a/b/test/'],
        ['test', 'testing/'],
      )
    })

    it('backslashes', () => {
      test('a\\b', ['a/b', 'a\\b'], ['ab', 'a', 'b'])
      test('src\\*.js', ['src/a.js', 'src/b.js'], ['a.js'])
      test('**\\*.ts', ['a.ts', 'src/b.ts'], ['a.txt'])
      test('a\\b\\c', ['a/b/c', 'a\\b\\c'], ['a/b', 'c'])
      test('**\\test\\*.js', ['test/a.js', 'src/test/b.js'], ['test/a.ts'])
    })

    it('long paths', () => {
      test(
        'a/b/c/d/e/f/g',
        ['a/b/c/d/e/f/g'],
        ['a/b/c/d/e/f', 'a/b/c/d/e/f/g/h'],
      )
      test(
        '*/*/*/*/*/*/*',
        ['a/b/c/d/e/f/g'],
        ['a/b/c/d/e/f', 'a/b/c/d/e/f/g/h'],
      )
      // The empty path is the folder from which the paths count
      test('**/**/**/**', ['', 'a', 'a/b', 'a/b/c/d/e'], [])
      test(
        'a/b/c/d/e/f/g/h/i/j',
        ['a/b/c/d/e/f/g/h/i/j'],
        ['a/b/c/d/e/f/g/h/i'],
      )
    })

    it('edge cases', () => {
      // The next three globs mean the folder from which the paths count, the first two only if the path is a folder
      test('/', ['/', './'], ['', '/a', 'a'])
      test('\\', ['\\', '.\\'], ['', '\\a', 'a'])
      test('.', ['.', './', ''], ['..', 'a', './a'])
      test('..', ['..'], ['.', '...', '../a'])
      test('...', ['...'], ['..', '....'])
    })

    it('capital and small letters, with noCase and without it', () => {
      test('Test', ['Test'], ['test', 'TEST'], false)
      test('Test', ['Test', 'test', 'TEST', 'tEsT'], ['Testing'], true)
      test('**/A', ['A', 'b/A'], ['a', 'b/a'], false)
      test('**/A', ['A', 'a', 'B/A', 'b/a'], ['ab'], true)
      // The path with the text of the glob
      test('(A)/[...b].ts', ['(a)/[...B].TS'], ['a/b.ts'], true)
    })
  })
})

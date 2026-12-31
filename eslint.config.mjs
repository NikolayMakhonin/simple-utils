import js from '@eslint/js'
import ts from 'typescript-eslint'
import prettierRecommended from 'eslint-plugin-prettier/recommended'
import jsoncPlugin from 'eslint-plugin-jsonc'
import sonarjs from 'eslint-plugin-sonarjs'
import globals from 'globals'
import { includeIgnoreFile } from '@eslint/compat'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const gitIgnorePath = path.resolve(__dirname, '.gitignore')
const eslintIgnorePath = path.resolve(__dirname, 'eslintignore')

// The tests, and the data and helpers of tests in -test folders
const TEST_FILES = [
  '**/*.{test,node,browser,chrome}.ts',
  '**/*.e2e.{slow,long,manual}.ts',
  '**/-test/**/*.ts',
]

export default ts.config([
  // ESLint reads no .gitignore by itself, and the files that git ignores are no code of the project
  includeIgnoreFile(gitIgnorePath),
  // The files that ESLint skips beyond those of .gitignore, such as temporary folders inside src
  includeIgnoreFile(eslintIgnorePath),

  js.configs.recommended,
  prettierRecommended,

  ...jsoncPlugin.configs['flat/base'],

  {
    languageOptions: {
      // The code of the project runs in browsers and in Node.js.
      // With their globals, no-global-assign rejects an assignment to one of them, such as document = null.
      // In JavaScript files, no-undef accepts a read of them
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },

    rules: {
      // The eslint --fix of lint-staged in package.json formats the staged files at a commit.
      // So a formatting difference needs no error to stay out of the commits
      'prettier/prettier': 'warn',
      // typescript-eslint turns this rule on for TypeScript files alone, as an error.
      // A let that is never assigned again tells the reader that the value changes
      'prefer-const': 'error',
    },
  },

  // The configs of the tools, such as vite.config.ts, and the scripts of the folder tools
  {
    files: ['**/*.ts'],
    ignores: ['src/**'],
    extends: ts.configs.recommended,
  },

  // The code of the library with its tests
  {
    files: ['src/**/*.ts'],
    extends: [
      js.configs.all,
      // docs: https://typescript-eslint.io/rules/
      ...ts.configs.strictTypeChecked,
      ...ts.configs.stylisticTypeChecked,
      prettierRecommended,
    ].map(toWarnLevel),
    plugins: { sonarjs },
    languageOptions: {
      parserOptions: {
        // The rules that need type information get it from this config, so its include has to hold every .ts file
        project: './tsconfig.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      ...allSonarRules(),

      // Set to enforce the rules of the project: id-length those of names in
      // ai/project/base/docs/rules/common/naming.md, the others those of code in
      // ai/project/base/docs/rules/code/TypeScript/rules/lib.md
      '@typescript-eslint/consistent-type-imports': [
        'warn',
        // A test that replaces a module takes the type of this module by typeof import('...')
        { disallowTypeAnnotations: false },
      ],
      'func-style': ['warn', 'declaration'],
      'id-length': [
        'warn',
        {
          exceptions: ['i', 'j', 'k', 'o', 'a', 'b', 'x', 'y', '_'],
          properties: 'never',
        },
      ],
      eqeqeq: ['warn', 'always', { null: 'ignore' }],
      'no-restricted-properties': [
        'warn',
        {
          object: 'Object',
          property: 'assign',
          message:
            'Use the spread or assignments. TypeScript does not check the properties that Object.assign writes',
        },
      ],

      // Configured so that they allow what the code rules of the project allow
      camelcase: ['warn', { properties: 'never' }],
      'capitalized-comments': [
        'warn',
        'always',
        {
          ignoreConsecutiveComments: true,
          ignorePattern:
            'region|endregion|fallow-ignore|noinspection|docs:|from:|see:|benchmark:|console\\.',
        },
      ],
      'max-lines-per-function': [
        'warn',
        { skipBlankLines: true, skipComments: true },
      ],
      // Hot code passes its values as separate parameters instead of an options object, by the lib rules: a text, the
      // two ends of a range, a callback, and the state of the callback
      'max-params': ['warn', 5],
      // A character class of three ranges, such as A-Z, a-z, or '_', is one expression of 4 or 5 operators that reads at
      // a glance, while statements for each range would only add lines
      'sonarjs/expression-complexity': ['warn', { max: 5 }],
      'no-duplicate-imports': ['warn', { allowSeparateTypeImports: true }],
      'no-implicit-coercion': ['warn', { boolean: false }],
      // Replaced by the version of typescript-eslint, which exempts the numbers of a type of literal numbers, such as the
      // levels of a compression: such a type lists the values that it allows, which a constant per number would only
      // repeat
      'no-magic-numbers': 'off',
      '@typescript-eslint/no-magic-numbers': [
        'warn',
        { ignore: [-1, 0, 1], ignoreNumericLiteralTypes: true },
      ],
      'no-void': ['warn', { allowAsStatement: true }],
      'prefer-destructuring': [
        'warn',
        {
          VariableDeclarator: { array: false, object: true },
          AssignmentExpression: { array: false, object: false },
        },
      ],
      '@typescript-eslint/no-confusing-void-expression': [
        'warn',
        { ignoreArrowShorthand: true },
      ],
      // A promise rejects with the reason of an abort, or with the error of a callback, as it is. This can be any value, so
      // its type is any or unknown. The rule still reports a value that is known to be no Error, such as a text
      '@typescript-eslint/prefer-promise-reject-errors': [
        'warn',
        { allowThrowingAny: true, allowThrowingUnknown: true },
      ],
      '@typescript-eslint/restrict-template-expressions': [
        'warn',
        { allowBoolean: true, allowNullish: true, allowNumber: true },
      ],
      // A loop that ends in its middle, such as one that waits before it checks its end, reads best as while (true) with
      // a return there, and nobody writes this literal by mistake
      '@typescript-eslint/no-unnecessary-condition': [
        'warn',
        { allowConstantLoopConditions: 'only-allowed-literals' },
      ],
      // The alias src of vite.config.ts leads to files of the project, never to a package, while the module resolution
      // that the rule calls knows no alias, so the rule takes an import of src for a package missing from package.json
      'sonarjs/no-implicit-dependencies': ['warn', { whitelist: ['src'] }],

      // Off because the code rules of the project prescribe what they reject
      // ai/project/base/docs/rules/code/TypeScript/rules/lib.md declares a class interface with interface and every
      // other type with type, while this rule asks for one of the two everywhere
      '@typescript-eslint/consistent-type-definitions': 'off',
      'no-console': 'off',
      'no-eq-null': 'off',
      'no-nested-ternary': 'off',
      'no-plusplus': 'off',
      'no-use-before-define': 'off',
      'no-warning-comments': 'off',
      'prefer-object-has-own': 'off',
      '@typescript-eslint/prefer-for-of': 'off',
      'sonarjs/bool-param-default': 'off',
      'sonarjs/fixme-tag': 'off',
      'sonarjs/no-nested-conditional': 'off',
      'sonarjs/no-undefined-assignment': 'off',
      'sonarjs/no-wildcard-import': 'off',
      'sonarjs/todo-tag': 'off',
      'sonarjs/void-use': 'off',

      // Off because following them clutters the code: forced order, forced shape, more nesting,
      // or data formats that the project has on purpose
      'init-declarations': 'off',
      'max-statements': 'off',
      'no-bitwise': 'off',
      'no-continue': 'off',
      'no-inline-comments': 'off',
      'no-ternary': 'off',
      'no-undefined': 'off',
      'no-underscore-dangle': 'off',
      'one-var': 'off',
      'sort-imports': 'off',
      'sort-keys': 'off',
      'sort-vars': 'off',
      'sonarjs/elseif-without-else': 'off',
      'sonarjs/file-header': 'off',
      'sonarjs/max-union-size': 'off',
      'sonarjs/pseudo-random': 'off',
      'sonarjs/shorthand-property-grouping': 'off',
      'sonarjs/too-many-break-or-continue-in-loop': 'off',

      // Off because two classes that belong together, such as Locker and LockerWithId, share private functions in one
      // file, which one file per class would have to export
      'max-classes-per-file': 'off',

      // Off because tsc reports the same
      '@typescript-eslint/no-unused-vars': 'off',
      'sonarjs/no-reference-error': 'off',
      'sonarjs/no-unused-function-argument': 'off',
      'sonarjs/no-unused-vars': 'off',
      'sonarjs/unused-import': 'off',

      // Replaces sonarjs/cyclomatic-complexity with the same limit, because that rule prints its message as long JSON
      complexity: ['warn', 10],
      'sonarjs/cyclomatic-complexity': 'off',

      // Replaced by the version of typescript-eslint, which exempts the public members of a class that implements an
      // interface and the methods that override those of a base class: the class must give them, also those that do not
      // use this, such as a getter of a constant
      'class-methods-use-this': 'off',
      '@typescript-eslint/class-methods-use-this': [
        'warn',
        {
          ignoreClassesThatImplementAnInterface: 'public-fields',
          ignoreOverrideMethods: true,
        },
      ],

      // Off because a getter of a literal lives once in the prototype, while a readonly field takes memory in every
      // object, so the choice depends on how many objects a class makes, which the rule cannot see
      '@typescript-eslint/class-literal-property-style': 'off',

      // Off because the code rejects NaN together with a number outside a bound by a negated comparison, such as
      // !(value <= MAX_NUMBER), while the form that the rule asks for, value > MAX_NUMBER, lets NaN pass
      'sonarjs/no-inverted-boolean-check': 'off',

      // Off because other rules of this config report the same: camelcase, max-lines, max-lines-per-function,
      // no-deprecated, prefer-regexp-exec, prettier
      'sonarjs/class-name': 'off',
      'sonarjs/deprecation': 'off',
      'sonarjs/function-name': 'off',
      'sonarjs/max-lines': 'off',
      'sonarjs/max-lines-per-function': 'off',
      'sonarjs/no-tab': 'off',
      'sonarjs/prefer-regexp-exec': 'off',
      'sonarjs/variable-name': 'off',
    },
  },

  {
    files: TEST_FILES,
    rules: {
      // A test lists its cases with their expected values in full, so its length counts its cases, not complexity, and a
      // repeated expected value reads better in place than as a constant
      'max-lines': 'off',
      'sonarjs/no-duplicate-string': 'off',
      'max-lines-per-function': 'off',
      '@typescript-eslint/no-magic-numbers': 'off',
      '@typescript-eslint/no-empty-function': 'off',
      // A test holds addresses as inputs of the code that it checks, such as a javascript: address that a sanitizer must
      // reject, and opens none of them, so a script address or a page of http in a test runs and sends nothing
      'no-script-url': 'off',
      'sonarjs/no-clear-text-protocols': 'off',
      // A test runs its steps in order, each on the state that the steps before it left, so an await in a loop of a test
      // waits for each step on purpose, where the rule assumes operations that could run at the same time
      'no-await-in-loop': 'off',
      // A test throws, or rejects a promise with, each value that a throw or a rejection can carry, an error or not, as
      // an input of the code that it checks
      '@typescript-eslint/prefer-promise-reject-errors': 'off',
      '@typescript-eslint/only-throw-error': 'off',
      // A value that a test asserts by ! and that is missing fails the test with a TypeError at its first use, so the
      // assertion hides no defect there
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },

  {
    files: ['**/*.{perf,variants,stress}.*.ts'],
    rules: {
      // A perf test measures and logs by design. A random test checks in the function that createTestVariants gets, and
      // the rule does not follow the calls as deep as that
      'sonarjs/assertions-in-tests': 'off',
    },
  },
])

/**
 * Turns on every rule of Sonar, because its recommended config leaves out rules such as nested-control-flow
 */
function allSonarRules() {
  return Object.fromEntries(
    Object.keys(sonarjs.rules).map(name => [`sonarjs/${name}`, 'warn']),
  )
}

/**
 * Makes the rules of a config report warnings, because a linter points at problems and should never refuse a commit
 */
function toWarnLevel(config) {
  return {
    ...config,
    rules: Object.fromEntries(
      Object.entries(config.rules ?? {}).map(([name, value]) => [
        name,
        Array.isArray(value)
          ? [toWarnSeverity(value[0]), ...value.slice(1)]
          : toWarnSeverity(value),
      ]),
    ),
  }
}

function toWarnSeverity(severity) {
  return severity === 'off' || severity === 0 ? severity : 'warn'
}

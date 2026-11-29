import js from '@eslint/js'
import ts from 'typescript-eslint'
import prettierConfig from 'eslint-config-prettier'
import jsoncPlugin from 'eslint-plugin-jsonc'
import globals from 'globals'
import { FlatCompat } from '@eslint/eslintrc'
import { includeIgnoreFile } from '@eslint/compat'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const gitIgnorePath = path.resolve(__dirname, '.gitignore')
const eslintIgnorePath = path.resolve(__dirname, 'eslintignore')

const compat = new FlatCompat({
  baseDirectory: __dirname,
})

export default ts.config([
  includeIgnoreFile(gitIgnorePath),
  includeIgnoreFile(eslintIgnorePath),

  js.configs.recommended,
  prettierConfig,

  ...compat.extends('plugin:prettier/recommended', 'plugin:jsonc/prettier'),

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

  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: ts.configs.recommended,
    // docs: https://typescript-eslint.io/rules/
    rules: {
      // 322 places of the code use any, which ai/project/base/docs/rules/code/TypeScript/rules/lib.md
      // allows exclusively where no other type fits. Which of them need another type is not sorted out yet
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },

  {
    files: ['**/*.json', '**/*.json5', '**/*.jsonc'],
    plugins: {
      jsonc: jsoncPlugin,
    },
    languageOptions: {
      parser: jsoncPlugin,
    },
  },
])

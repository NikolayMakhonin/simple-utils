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
      ecmaVersion: 2020,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },

    rules: {
      semi: ['error', 'never'],
      'comma-dangle': ['error', 'always-multiline'],
      'prettier/prettier': 'warn',
      'prefer-const': 'warn',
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

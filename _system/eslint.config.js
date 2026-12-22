import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'public/**', 'data/**', 'Saved Invoices/**', 'Trash/**', 'docs/**', 'patches/**', 'release-templates/**']),
  {
    files: ['src/**/*.{js,jsx}'],
    ignores: ['src/db/**', 'src/mailRoutes.js', 'src/middleware/**'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]', argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
    },
  },
  {
    files: [
      'server.js',
      'vite.config.js',
      'eslint.config.js',
      'scripts/**/*.{js,mjs}',
      'tests/**/*.{js,mjs}',
      'src/db/**/*.js',
      'src/mailRoutes.js',
      'src/middleware/**/*.js',
      'src/utils/glServerBridge.js',
      'src/utils/hrmRegisters.js',
    ],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 'latest',
      globals: { ...globals.node, ...globals.browser },
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]', argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
    },
  },
])

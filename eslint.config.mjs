import { FlatCompat } from '@eslint/eslintrc';
import { fileURLToPath } from 'node:url';
import prettier from 'eslint-config-prettier';

const compat = new FlatCompat({ baseDirectory: fileURLToPath(new URL('.', import.meta.url)) });

/** @type {import('eslint').Linter.Config[]} */
const config = [
  {
    ignores: ['node_modules/**', '.next/**', 'out/**', 'coverage/**', 'backend/**', 'dist/**', 'package-lock.json'],
  },
  {
    files: ['**/*.{js,mjs,cjs,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: {
          jsx: true,
        },
      },
    },
  },
  ...compat.config({
    overrides: [{
      files: ['app/**/*.{ts,tsx,js,jsx}', 'components/**/*.{ts,tsx,js,jsx}', 'lib/**/*.{ts,tsx,js,jsx}'],
      extends: ['next/core-web-vitals', 'next/typescript'],
    }],
  }),
  prettier,
];

export default config;

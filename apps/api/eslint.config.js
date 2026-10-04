import { configApp } from '@adonisjs/eslint-config'

export default configApp({
  // Tests read `(await api(...)).body` far more clearly than via a temp per call.
  files: ['tests/**/*.ts'],
  rules: { '@unicorn/no-await-expression-member': 'off' },
})

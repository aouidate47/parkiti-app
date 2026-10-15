const globals = require('globals');
module.exports = [
  { ignores: ['node_modules/**','parking-api/node_modules/**','functions/node_modules/**','.expo/**','dist/**','**/*.local.*'] },
  {
    files: ['**/*.js','**/*.cjs'],
    languageOptions: {
      ecmaVersion: 'latest', sourceType: 'commonjs',
      globals: { ...globals.node },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: { 'no-undef':'error', 'no-unreachable':'error', 'no-dupe-args':'error', 'no-dupe-keys':'error', 'valid-typeof':'error' },
  },
  {
    files: ['App.js','src/**/*.js'],
    languageOptions: { sourceType:'module', globals:{...globals.browser,...globals.node,__DEV__:'readonly'} },
  },
];
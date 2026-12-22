// Lints the site's js/ folder (npm run lint --prefix tests). Catches syntax errors, undefined names and dead code.
import js from '@eslint/js';
import globals from 'globals';

export default [
  js.configs.recommended,
  {
    files: ['js/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, gsap: 'readonly', ScrollTrigger: 'readonly', Lenis: 'readonly' },
    },
  },
  { files: ['js/mx-ui.js'], languageOptions: { sourceType: 'script' } },
  { files: ['js/mx-scene.js'], languageOptions: { sourceType: 'module' } },
];

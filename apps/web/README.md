# React + TypeScript + Vite

## Languages

The app uses react-i18next with English, Hindi, and Marathi catalogs in
`src/i18n`. English copy is used as readable translation keys. Update all three
JSON files together and keep `{{value1}}` interpolation names unchanged.
`pnpm --filter @poshan/web test` checks catalog coverage and display copy.

Onboarding and Profile switch the whole app immediately. The choice is kept in
browser storage across logout and saved with the account. Database food names
use Hindi or Marathi when available, with English as the fallback. User-written
names are preserved. Nutrition values and input units are unchanged; dates use
the selected Indian locale with Latin digits. Privacy and Terms remain English
and display a translated notice.

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

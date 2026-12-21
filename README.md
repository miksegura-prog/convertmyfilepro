# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

## Bug reports (Cloudflare Worker + Brevo)

The optional report form is available in the footer and PDF Studio. It never uploads the conversion input. It accepts a message, the current tool path, language, required reply email and an optional locally re-encoded PNG/JPEG screenshot, after explicit user confirmation. An independent, unchecked marketing opt-in for Tramasonic is optional and never affects sending the report. The choice, wording version and server timestamp are recorded in the support email. The address is unverified: do not automatically subscribe it; confirm ownership first, and honour withdrawals.

1. In Brevo, verify the sender `info@convertmyfilepro.com` and create a server-side API key with transactional-email access.
2. Run `npx wrangler secret put BREVO_API_KEY` and enter the key at the hidden prompt (never in source code or a VITE variable).
3. Confirm the two rate-limiting namespace IDs in wrangler.toml are unique within the Cloudflare account. They protect the endpoint per IP and per location; they are not a global quota.
4. Run `npm run build` and `npx wrangler deploy`. Verify delivery using a non-sensitive test report and screenshot. For local Worker testing, use `npx wrangler dev` after building, with a local secret in a gitignored .dev.vars file. The Vite-only server does not run Worker APIs.

Run the mocked endpoint regression with Node 22.13+: `node --experimental-strip-types scripts/check-feedback.mjs`. No real email is sent in that test.

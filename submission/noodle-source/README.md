# Noodle

Noodle is a React and TypeScript study app. It saves notes and quizzes, awards XP and tracks purchases. Local mode stores progress in the browser. Account mode uses Supabase.

## Run the app

From this directory, use Node.js 24 and run:

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. Local saving and the coursework tests work with the default settings. To enable account or AI services, see [.env.example](.env.example). For a test Supabase project, apply the files in [supabase/migrations](supabase/migrations/) in filename order. The [user guide](USER_GUIDE.md) describes the application.

## Build and test

| Command | Purpose |
| --- | --- |
| `npm run build` | Type-check and create the production site in `dist/`. |
| `npm test` | Run the main saving, XP and purchase tests. The recorded baseline is 33 passes and three expected failures. |
| `npm run test:all` | Run all six Vitest files, including the main suite, the tool controls and Node performance tests. |
| `npm run test:tools -- persistence` | Reopen saved notes and purchases and compare the stored values. |
| `npm run test:browser -- timing` | Measure 100 local set opens. This command requires Chrome and starts its own local server. |
| `npm run test:lo3:final` | Record a fresh main-suite report under this project's `submission/test-outputs/`. |

For browser storage checks, start `npm run dev:testing` and run `npm run test:browser` in a second terminal. For coverage, run `npm run coverage:lo3` followed by `node software-testing-tests/tests/coverage-selected.mjs`.

The application is in `src/`, shared rules are in `shared/`, and server handlers are in `api/` and `server/`. I included my coursework tests and their configuration in `software-testing-tests/`.

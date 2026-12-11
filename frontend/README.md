# MetrikXI frontend

Angular app. Run these in PowerShell, from `frontend`.

```powershell
npm install     # once
npm start       # http://localhost:4200
npm test -- --watch=false
npm run build
```

## Design check

Run it **before every commit that changes a screen**, the header, the footer or the styles:

```powershell
npm run design:check
```

It compares the app with the artboards in `design/canvas-spec` (pixels, and the words, box,
font and colour of every text) and fails on any difference. `npm run build` does not run it.
It needs Chrome or Edge; set `CHROME_PATH` if it is not found. Screenshots are left in
`dist/design-diff/`. A new screen is one line in `SCREENS` in `tools/design-diff.mjs`.
Agreed exceptions: `design/APPROVED-DIFFERENCES.md`. The check applies only the ones listed in
its "What the design check applies" part, each tied to an approved row, and prints how many
per screen. Anything else fails; `tools/design-diff.test.mjs` proves it and runs first.

Brand colours, fonts and spacing: `src/styles/_tokens.scss`.

Start the backend (see `backend/README.md`) to make the Home page report the API as
reachable. `proxy.conf.json` forwards `/api` to port 8000 during `npm start`.

Or run `dev.cmd` from the project root: it starts the database, the API and the frontend
(in a second window). Open http://localhost:4200.

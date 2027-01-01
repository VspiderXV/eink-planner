# E-Ink Planner Generator

A small web app that runs **on your own computer** and builds a hyperlinked PDF planner for
**Supernote**, **Boox** and **reMarkable** e-ink tablets. Pick a device, a date range, the pages you need,
a style and a language, watch the live preview, then download `Planner_YEAR_DEVICE.pdf`.

<p align="center">
  <img src="Screenshot.png" alt="Webpage screenshot" width="500">
</p>


## Quick start

Requires [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install
npm start            # or double-click start.bat on Windows
# open http://127.0.0.1:3000
```

`npm test` runs a smoke test (generates several planners and checks every hyperlink).

## Features

- **Devices:** Supernote (A5 X / A6 X2 Nomad, Manta), Boox (10.3", 13.3", 7"), reMarkable (2, Paper Pro); portrait or landscape.
  The PDF page has the physical size of the screen, so the tablet shows it full-screen.
- **Any date range** (up to about 3 years): full year, quarter, month, school term or a custom range.
  The file is named `Planner_YEAR_DEVICE.pdf` for a whole calendar year, otherwise `Planner_START_END_DEVICE.pdf`.
- **Pages:** Cover, Year/overview, Quarter, Month, Week (with Top 3), Day (hourly or 30-minute rows, or no times),
  Meetings (numbered, or weekly dated pages linked from the matching day), To-do (optionally named lists),
  Habits, Food log (sad / neutral / happy rating), Goals, Budget, Brain dump, Notes (lined / dotted / grid / blank).
- **Navigation:** every page has tabs on the left or right edge, previous/next buttons and a PDF outline.
  Links are plain page destinations, the most compatible kind.
- **Holidays:** United States, Mexico, Canada, United Kingdom, Spain (or none), in English or Spanish.
- **Options:** week starts Monday/Sunday, 12h/24h/no times, three styles (simple, elegant, modern).
- **Website in English or Spanish** (EN/ES button). This is separate from the planner's own language.
- **Live preview** drawn inside a frame that matches the selected model, scaled by its physical size.
- **Share link:** copies a URL that restores every setting, so a planner can be regenerated or shared.

## Privacy and security

This project is designed so that your data never leaves your computer.

- **Local only.** The server listens on `127.0.0.1` and refuses to start on any other address unless you set
  `ALLOW_REMOTE=1` on purpose. Requests whose `Host` header is not `localhost` / `127.0.0.1` are rejected
  (protects against DNS-rebinding attacks from other websites).
- **No outgoing requests.** The app does not call any external service, and it does not load scripts, fonts,
  images or analytics from the internet (pdf.js, used for the preview, is served from `node_modules`).
  A strict Content-Security-Policy enforces this in the browser (`connect-src 'self'`, no inline scripts).
- **No tracking, no database.** The server keeps nothing: the settings you submit are used to build the PDF and
  then discarded. The console only logs the generated file name and size.
- **Where settings are stored.** In your browser only: in the page address (the *share link*) and in
  `localStorage`. The address hash is never sent to any server. **Note:** anything you type (cover title, name,
  habit and list names) becomes part of a share link, so remove personal text before sharing a link.
- **Input validation.** All settings are validated in `src/options.js` (allowed values, clamped numbers,
  maximum lengths, maximum 1100 days, maximum 4000 pages, 100 KB request body). Unexpected errors return a generic
  message; stack traces stay in the server console. File names are built only from validated dates and a fixed
  device token.
- **Dependencies.** `express`, `pdf-lib` and `pdfjs-dist` (`npm audit` reports no known vulnerabilities).
  pdf.js runs with `isEvalSupported: false` and only ever opens PDFs produced by your own server.

If you deploy this on a network anyway (`ALLOW_REMOTE=1`), put it behind HTTPS and authentication; it has none.

## Project layout

| Path | Purpose |
| --- | --- |
| `server.js` | Local Express server: API endpoints, security headers, static files |
| `src/options.js` | Validates and normalises the settings sent by the browser (the trust boundary) |
| `src/planner.js` | PDF engine: plans the pages, draws them with pdf-lib, adds links and outline |
| `src/holidays.js` | Holiday rules per country (fixed dates, n-th weekday, Easter-relative) |
| `src/i18n.js` | Text printed on the planner pages (English / Spanish) |
| `src/devices.js` | Supported screens and their physical page size |
| `src/errors.js` | `InputError`: validation errors that are safe to show to the user |
| `public/` | The web page: `index.html`, `app.js`, `i18n.js` (website text), `style.css`, `devices/frames.json` |
| `test/` | `smoke.js` (`npm test`) and developer helper scripts |

Every function has a doc comment; start with the header comment of `src/planner.js`.

### Extending

- **Add a device:** append a row to `src/devices.js` (physical size in points, file-name token).
- **Add a holiday country:** add it to `COUNTRIES` and `holidaysFor()` in `src/holidays.js` with a rule list.
- **Add a planner language:** add a table to every object in `src/i18n.js` and an option in `public/index.html`.
- **Add a page type:** add its key to `SECTION_KEYS` (`src/options.js`) and `SECTIONS` (`public/app.js`), add a chip in
  `index.html`, plan its pages in `Planner.buildModel()` and write a `p<Name>()` draw method.

### Optional device photos for the preview

The preview is drawn inside a CSS frame per model. To use licensed device photos instead, put them in
`public/devices/` and describe them in `public/devices/frames.json`:

```json
{ "boox-air": { "image": "/devices/boox-air.png", "screen": [12.5, 6.0, 75.0, 80.0] } }
```

`screen` is `[left%, top%, width%, height%]` of the screen area in the photo and should match the page's aspect
ratio. Photo frames apply to portrait only. No device photos are included in this repository.

### Developer helpers (not needed to run the app)

`node test/sheet.js <name> '<json>'` renders sample pages to `test-out/` (needs `pdftoppm`),
`node test/links.js file.pdf` checks links, `node test/browser.js <url> <out.png>` screenshots a page with a
local headless Chrome/Edge and reports console or CSP errors.

## Limitations

- Holiday data is informational. Check official calendars; holidays on weekends are not moved to weekdays and
  regional holidays are not included.
- Only greyscale output; only the standard PDF fonts (Latin-1 characters) are supported.

## License and notices

Licensed under the **GNU Affero General Public License v3.0** (see `LICENSE`). Third-party packages keep their own
licenses: express (MIT), pdf-lib (MIT), pdfjs-dist (Apache-2.0).

Supernote, Boox (Onyx) and reMarkable are trademarks of their respective owners. This project is independent and
is not affiliated with, endorsed by or sponsored by them. The preview frames are simple drawings, not product photos.

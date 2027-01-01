# Mojo’s Poker

[Play on GitHub Pages](https://bsnooks.github.io/offline-poker/) · [Deployment runs](https://github.com/bsnooks/offline-poker/actions/workflows/pages.yml)

Single-player Texas Hold’em with play money, cash tables, tournaments and a 500-player World Series. Open the game online once and wait for **Ready offline**. In Safari on iPhone, use **Share → Add to Home Screen** to install it.

## Moving a save

Progress lives in the browser or installed web app. A new site address or Home Screen icon can have a separate save.

1. In the original game, open **Bank → Transfer progress → Copy save**.
2. In the new game, open **Bank → Transfer progress**, paste the code and tap **Review pasted save**.
3. Check the bankroll and history before tapping **Restore save**. This replaces the destination save and keeps a local backup. Keep the original until you have verified the transfer.

Keep save codes private. They include the current hand and account history.

## Local development

The files in `dist/` are the editable source and the complete static site. No build or dependency installation is required.

- Run `npm test` with Node.js 24.
- Serve the game with `python3 -m http.server 3000 --bind 127.0.0.1 --directory dist` and visit <http://localhost:3000/>.
- When adding a runtime asset, include it in the offline file list in `dist/sw.js`. Keep asset paths relative to the project directory.

## Deployment

Push to `main` to run the [Pages workflow](.github/workflows/pages.yml). It stamps the service worker with the commit ID, runs the tests, then publishes only `dist/` through the `github-pages` environment. You can also run the workflow manually on `main`.

The repository uses **Settings → Pages → Source → GitHub Actions**. GitHub supplies the deployment credentials. To change the version displayed in the lobby, update the version in both `dist/app.js` and `dist/sw.js`.

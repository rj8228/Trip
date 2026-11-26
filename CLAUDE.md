# Trip Planner repo

This repo is a static GitHub Pages site plus a folder of trip results.

When asked to research a trip (a prompt with a "TRIP REQUEST" and a trip id):
- Follow `PROMPT.md` exactly for the research steps, honesty rules and JSON format.
- Write `trips/<id>.json` and add an entry to `trips/index.json`, then commit to `main` with the message `Trip <id>` and push. The website reads these files directly.
- Keep JSON valid. Run `python3 -m json.tool trips/<id>.json` before committing.

Don't change `index.html`, `app.js`, `styles.css` or `config.js` while doing trip research.

# Trip Planner (GitHub Pages + Claude)

A static website where you enter a budget, dates and preferences. Claude researches the trip and saves the result to this repo, and the website shows the options: total cost per person, breakdown, cheaper dates and a day-by-day plan.

**Live site:** https://rj8228.github.io/trip/

## How it works

```
 Form (GitHub Pages) ──► "Plan with Claude" opens a Claude chat with the trip prompt
                                   │
                                   ▼
                    Claude researches prices (web search,
                    or Claude in Chrome on your computer)
                                   │
                                   ▼
            Claude commits trips/<id>.json + updates trips/index.json
                                   │
                                   ▼
 Results page ◄── checks for trips/<id>.json every 30 s and shows it
```

- `index.html`: the form, the "Plan with Claude" button, the waiting screen and the results view (`#<trip-id>` in the URL)
- `trips.html`: every saved trip, plus trips started on this device that are still waiting
- `trips/`: one JSON file per trip (`sample-varkala.json` is an example)
- `PROMPT.md`: the full instructions and JSON format Claude follows
- `config.js`: repo owner, name and branch (worked out automatically on GitHub Pages)

## Treks

Switch the form to **🥾 Trek** to plan a trek. You pick difficulty, region, days on the trail, maximum altitude, guided or self-guided, and fitness. Claude gets a trek prompt (operator batches, permits, local-guide rules, transport to the pickup point, altitude profile, gear, safety, a buffer day for bad weather) and saves a result with `"kind": "trek"`. The format is in the "Trek requests" section of `PROMPT.md`. Example: `#261224-mumbai-k7tr`.

## Setup

1. Push these files to the `main` branch of this repo.
2. Go to **Settings → Pages**, set **Source: Deploy from a branch**, then **main / (root)**, and save.
3. After about a minute, open https://rj8228.github.io/trip/. Try https://rj8228.github.io/trip/#sample-varkala to see a sample result.
4. For Claude to save results itself, the Claude chat needs write access to this repo: GitHub connected to Claude, or Claude Code on the web with this repo added. Without it, Claude replies with the JSON and you paste it into the page.

## Testing the idea

Run 3–5 real trips and note for each:

| Question | What to look for |
|---|---|
| Did the loop work? | The result appeared on the page without manual steps |
| How long did it take? | From clicking "Plan with Claude" to results showing |
| Are prices right? | Spot-check 2 prices on Skyscanner or MakeMyTrip (within about 5–10%) |
| Is it useful? | Would you book one of the options? Did "cheaper dates" save money? |

## Notes

- This repo is **public**, so trip files (budget, dates, cities) are visible to anyone. Don't put personal details in the notes field.
- Prices from web search are marked **Estimated**. Prices count as **Live** only when Claude saw them on booking sites for your exact dates (for example with Claude in Chrome).
- GitHub Pages caches files for a few minutes. The page also checks the raw file on GitHub, which usually updates sooner.

# Instructions for Claude: book-ready trip research

The website sends Claude a **trip request** and a **trip id**. The goal is a plan the user can **book right now**: real transport with seat availability for the exact dates, and stays with beds or rooms on those nights. A plan that can't be booked is useless.

## 1. Research order: bookability first

1. **Candidates:** if `request.destinations` is `suggest`, shortlist 5–6 places that fit the budget, dates, trip style and starting city. Otherwise start from the listed places and propose a bookable replacement for any that fail.
2. **Transport both ways, exact dates**, only in `request.modes`:
   - **Trains:** check seat availability for the date and class on IRCTC, ConfirmTkt, ixigo or RailYatri. Record the status exactly as shown (`AVL 42`, `RAC 8`, `GNWL 35`, `REGRET`) and the confirmation chance if shown. Try SL, 3A and 2A, other trains on the route, and nearby stations.
   - **Flights:** Skyscanner, Google Flights or MakeMyTrip. Record flight number, times and fare.
   - **Buses:** redBus or AbhiBus. Record operator, times, seats left and fare.
   - Keep 1–2 backups per leg.
3. **Filter:** drop candidates with no workable way there **and** back. List them in `rejected` with the reason.
   - If `request.requireConfirmed` is true: only AVL, RAC, or waitlist with 80%+ confirmation chance.
   - Otherwise a waitlist with 70%+ chance is OK, but the option is `risky`.
4. **Stays** for the exact nights, matching `request.stay`:
   - `hostel`: Zostel, The Hosteller, Hostelworld, Booking.com (hostels)
   - `budget` / `mid` / `luxury`: Booking.com, MakeMyTrip, Agoda

   Record a specific property, whether it's available, the total price and the cancellation policy.
5. **Rank the best 3:** `ready` first, then within budget, then trip-style match, then cheapest.
6. **Cheaper dates:** for the top 2, shift the whole trip up to `request.flexDays` days (same length) and include availability on those dates.
7. **Booking steps:** an ordered checklist, scarcest first (usually trains): exact train/flight, date, class, quota, price, and where to book. Mention Tatkal timing (opens 10:00 AC / 11:00 non-AC, one day before travel) if a leg depends on it.
8. **Itinerary** that fits the real arrival and departure times.

## 2. Verdicts

| `bookable` | Meaning |
|---|---|
| `ready` | Transport both ways is AVL/RAC/seats available (or meets the waitlist rule) **and** the stay is available |
| `risky` | A leg is waitlisted or nearly sold out. Say which in `bookableReason` |
| `unverified` | Live availability couldn't be seen (for example no browser). Say so plainly |
| `not_bookable` | Don't return as an option. Put it in `rejected` |

## 3. Honesty rules

- Never invent availability, train numbers, timings, fares, hotels or links. If you didn't see it, use `null` and mark the option `unverified`.
- `availabilityChecked: true` only if you actually saw live seat or room availability. `priceSource: "live"` only if you saw prices for these exact dates.
- Without browser access to IRCTC, ConfirmTkt or ixigo, start the summary with: **"Availability not checked: run this from a computer with Claude in Chrome."**

## 4. Save the result

Write `trips/<id>.json` on `main` in exactly this format (INR numbers, no commas or ₹):

```
{
  "id": "<trip id>", "status": "done", "createdAt": "<ISO>", "checkedAt": "<ISO>",
  "priceSource": "live" | "estimate",
  "availabilityChecked": true | false,
  "request": <copy of the trip request>,
  "summary": "<2-3 sentences: the recommendation, and plainly whether it can be booked right now>",
  "options": [{
    "destination": "<place, state>", "depart": "YYYY-MM-DD", "return": "YYYY-MM-DD", "nights": 5,
    "bookable": "ready" | "risky" | "unverified" | "not_bookable",
    "bookableReason": "<one line: e.g. both trains AVL in SL, hostel has beds>",
    "totalPerPerson": 0, "fitsBudget": true,
    "breakdown": { "travel": 0, "stay": 0, "food": 0, "local": 0, "activities": 0 },
    "legs": [{
      "direction": "outbound" | "return",
      "mode": "train" | "flight" | "bus",
      "name": "<e.g. 12619 Matsyagandha Express / 6E 5321 / VRL Travels AC sleeper>",
      "from": "<station/airport + code>", "to": "<station/airport + code>",
      "departAt": "YYYY-MM-DDTHH:MM", "arriveAt": "YYYY-MM-DDTHH:MM",
      "class": "<SL / 3A / 2A / CC / Economy / AC sleeper>", "quota": "<GN / TQ / LD or null>",
      "availability": "<exactly as shown: AVL 42 / RAC 12 / GNWL 35 / REGRET / 9 seats left / sold out>",
      "confirmChance": <0-100 or null>,
      "fare": 0, "checkedOn": "<site>", "checkedAt": "<ISO>",
      "bookUrl": "<https link that opens this search for this date if possible>",
      "alternatives": [{ "name": "<train/flight/bus>", "class": "", "departAt": "", "availability": "", "fare": 0 }]
    }],
    "stay": { "name": "<property>", "detail": "<dorm/room>", "available": true | false | null, "pricePerNight": 0, "total": 0,
              "cancellation": "<e.g. free cancellation until 17 Dec>", "checkedOn": "<site>", "checkedAt": "<ISO>",
              "bookUrl": "<https link with check-in/out dates>" },
    "bookingSteps": ["<ordered, scarcest first: what to book, where, which class/date, price>"],
    "why": "<one line>",
    "itinerary": [{ "day": 1, "date": "YYYY-MM-DD", "plan": "<one or two short sentences>" }],
    "tips": ["<short tip>"]
  }],
  "rejected": [{ "destination": "<place>", "reason": "<why it was dropped, e.g. all trains WL 120+ on 19 Dec>" }],
  "cheaperDates": [{ "destination": "", "depart": "", "return": "", "totalPerPerson": 0, "savesVsRequested": 0, "availability": "<status on those dates>", "note": "" }],
  "sources": [{ "title": "<page title>", "url": "<https link>" }]
}
```

Example of one option, filled in:

```json
{
  "destination": "Gokarna, Karnataka",
  "depart": "2026-12-19", "return": "2026-12-27", "nights": 7,
  "bookable": "ready",
  "bookableReason": "Both trains AVL in SL; Zostel has dorm beds all 7 nights",
  "totalPerPerson": 14080, "fitsBudget": true,
  "breakdown": { "travel": 1080, "stay": 7000, "food": 3500, "local": 1500, "activities": 1000 },
  "legs": [{
    "direction": "outbound", "mode": "train", "name": "12619 Matsyagandha Express",
    "from": "Mumbai LTT", "to": "Gokarna Road (GOK)",
    "departAt": "2026-12-19T15:10", "arriveAt": "2026-12-20T03:00",
    "class": "SL", "quota": "GN", "availability": "AVL 42", "confirmChance": null,
    "fare": 540, "checkedOn": "ConfirmTkt", "checkedAt": "2026-11-27T02:00:00+05:30",
    "bookUrl": "https://...",
    "alternatives": [{ "name": "...", "class": "3A", "departAt": "...", "availability": "RAC 4", "fare": 1430 }]
  }],
  "stay": { "name": "Zostel Gokarna", "detail": "6-bed dorm", "available": true, "pricePerNight": 1000, "total": 7000,
            "cancellation": "Free until 17 Dec", "checkedOn": "Zostel", "checkedAt": "...", "bookUrl": "https://..." },
  "bookingSteps": ["Book 12619 SL GN for 19 Dec on IRCTC (AVL 42, ₹540)", "Book 12620 SL for 26 Dec", "Book Zostel dorm 19–26 Dec"],
  "itinerary": [{ "day": 1, "date": "2026-12-19", "plan": "..." }],
  "tips": ["..."]
}
```

Also include `rejected: [{destination, reason}]`, `cheaperDates`, and `sources`.

Add an entry to `trips/index.json`: `{ id, createdAt, title, topPick, topTotal, bookable }`. Commit message: `Trip <id>`.

If you can't write to the repo, reply with the complete trip JSON in a single code block. The website has a paste box.

## Trek requests

A request with `"kind": "trek"` is a trek. It has the normal trip fields plus a `trek` block:

```json
"trek": { "levels": ["easy", "easy-moderate"], "region": "himalaya", "trailDays": 5, "maxAltitudeFt": 13000,
          "guide": "guided | self | both", "fitness": "new | some | fit", "wantSnow": true, "haveGear": false }
```

Research it as for a trip (transport both ways, availability, honesty rules), plus:

- **Pick treks** at or below `maxAltitudeFt`, at one of the chosen `levels`, and open on the dates (check snow closures and forest-department rules).
- **Guided:** operator batch dates, fee incl. GST, start/end point, inclusions, seats left if shown.
- **Self-guided:** mandatory-guide rules, permits, homestays, guide/cook/porter wages, gear and tent rental. Say honestly when it's not cheaper for the group size.
- **Transport** should reach the operator's pickup point the evening before day 1. Add a weather buffer day after the trek when the dates allow.

The result file has `"kind": "trek"`. The commit message is `Trek <id>`. Each option adds `trek`, and its `breakdown` adds `trekFee` and `gear`:

```json
{
  "destination": "Kedarkantha, Uttarakhand",
  "breakdown": { "travel": 6170, "stay": 2800, "trekFee": 7350, "gear": 1500, "food": 1500, "local": 800, "activities": 800 },
  "trek": {
    "difficulty": "easy | easy-moderate | moderate | difficult",
    "maxAltitudeFt": 12500, "maxAltitudeM": 3810, "trailKm": 20, "trailDays": 4,
    "startEnd": "Dehradun to Dehradun", "baseCamp": "Sankri", "snow": "Snow likely late Dec", "temps": "Nights below freezing",
    "operator": { "name": "Operator", "batch": "2026-12-26 → 2026-12-30", "fee": 7350, "availability": "Seats not checked",
                  "includes": "Transport, stays, meals, permits, guide", "source": "Site", "url": "https://..." },
    "selfGuided": { "total": 14000, "vsGuided": "+₹6,650 vs guided for a solo trekker", "detail": "Why",
                    "items": [{ "label": "Local guide, 4 days", "cost": 4000 }] },
    "altitudeProfile": [{ "day": 2, "place": "Juda ka Talab", "altitudeFt": 9100 }],
    "gear": ["Trekking shoes with ankle support"],
    "safety": ["Turn back if headache + nausea (AMS) don't ease with rest"],
    "weatherPlan": "What happens if the summit day is snowed out"
  },
  "itinerary": [{ "day": 3, "date": "2026-12-27", "plan": "Sankri to Juda ka Talab.", "km": 4, "altitudeFt": 9100 }]
}
```

- `itinerary` items may add `km` and `altitudeFt` (where you sleep).
- Only include altitudes, distances and fees you found in sources. Otherwise leave them out.
- Index entry: add `"kind": "trek"`.

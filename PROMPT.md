# Instructions for Claude: trip research

The website (`index.html`) sends Claude a prompt with a **trip request** and a **trip id**. This file is the full reference for what to do and how to save the result.

## 1. Research

- **Destinations:** use the ones in `request.destinations`. If it says `suggest`, pick the 3 best for the budget, dates, trip style and starting city.
- **Travel:** return journey, using only the modes in `request.modes`.
  - Flights: Skyscanner, MakeMyTrip, Google Flights (fare trackers like HappyFares are fine as a fallback).
  - Trains: IRCTC, ixigo, ConfirmTkt. Note waitlist risk in December.
  - Buses: redBus, AbhiBus.
- **Stay** that matches `request.stay`:
  - `hostel`: Zostel, The Hosteller, Hostelworld, Booking.com (hostels)
  - `budget` / `mid` / `luxury`: Booking.com, MakeMyTrip, Agoda
- **Daily costs:** realistic per-person food, local transport (airport transfers, cabs, scooters) and activities.
- **Cheaper dates:** for the top 2 options, shift the whole trip up to `request.flexDays` days earlier or later, keeping the same length. Report only windows you priced.
- **Itinerary:** relaxed, with no long travel days, and fuller for the top pick.

## 2. Honesty rules

- `priceSource` is `"live"` only if you saw prices for these exact dates on a booking or fare site. Otherwise it's `"estimate"`.
- Only include URLs you actually opened or found in search results. Never invent prices, links, hotels or flight numbers.
- `totalPerPerson` = travel + stay + food + local + activities, per person, in INR.

## 3. Save the result

Write `trips/<id>.json` on the `main` branch:

```json
{
  "id": "261214-mumbai-ab12",
  "status": "done",
  "createdAt": "2026-11-27T01:20:00+05:30",
  "checkedAt": "2026-11-27T01:20:00+05:30",
  "priceSource": "estimate",
  "request": { "...": "copy of the trip request" },
  "summary": "2-3 sentences: the recommendation and why.",
  "options": [
    {
      "destination": "Rishikesh + Landour, Uttarakhand",
      "depart": "2026-12-14",
      "return": "2026-12-19",
      "nights": 5,
      "totalPerPerson": 28900,
      "fitsBudget": true,
      "breakdown": { "travel": 16424, "stay": 4500, "food": 3000, "local": 3000, "activities": 2000 },
      "travel": { "mode": "flight", "detail": "IndiGo non-stop BOM→DED", "price": 16424, "source": "Skyscanner", "url": "https://..." },
      "stay": { "name": "Zostel Rishikesh", "detail": "6-bed dorm", "pricePerNight": 900, "total": 4500, "source": "Zostel", "url": "https://..." },
      "why": "One line on why this option.",
      "itinerary": [{ "day": 1, "date": "2026-12-14", "plan": "Short plan for the day." }],
      "tips": ["Short practical tip."]
    }
  ],
  "cheaperDates": [
    { "destination": "Varkala, Kerala", "depart": "2026-12-16", "return": "2026-12-21", "totalPerPerson": 29900, "savesVsRequested": 1286, "note": "Why it's cheaper." }
  ],
  "sources": [{ "title": "Page title", "url": "https://..." }]
}
```

Rules:
- All money values are plain numbers in INR (no commas, no ₹).
- Order `options` best first: within budget, then best match to the trip style, then cheapest.
- Dates are `YYYY-MM-DD`.

Then add an entry to `trips/index.json` (a JSON array):

```json
{ "id": "261214-mumbai-ab12", "createdAt": "2026-11-27T01:20:00+05:30", "title": "Mumbai · 14–20 Dec · ₹30k", "topPick": "Rishikesh + Landour", "topTotal": 28900 }
```

Commit message: `Trip <id>`.

If you can't write to the repo, reply with the complete trip JSON in a single code block. The website has a "paste JSON" box for this.

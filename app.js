// Shared helpers: formatting, the prompt sent to Claude, loading trip files, rendering results.
{
const C = window.TRIP_CONFIG;

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : Number(String(v ?? '').replace(/[^\d.-]/g, '')) || null);
const inr = (v) => { const n = num(v); return n == null ? '–' : '₹' + Math.round(n).toLocaleString('en-IN'); };
const safeUrl = (u) => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : null);
const fmtDate = (iso) => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return esc(iso || '');
  return new Date(iso.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
};
const ago = (iso) => {
  const t = Date.parse(iso); if (!t) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
};

// ---------- Local memory of trips you started (this browser only) ----------
const LS_KEY = 'tripPlanner.trips';
function localTrips() { try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch { return []; } }
function saveLocalTrip(t) {
  try {
    const all = localTrips().filter((x) => x.id !== t.id);
    all.unshift(t);
    localStorage.setItem(LS_KEY, JSON.stringify(all.slice(0, 50)));
  } catch {}
}
function getLocalTrip(id) { return localTrips().find((t) => t.id === id) || null; }

// ---------- Trip id + prompt ----------
function makeTripId(req) {
  const d = (req.depart || '').replace(/-/g, '').slice(2);
  const from = (req.from || 'trip').toLowerCase().replace(/[^a-z]+/g, '').slice(0, 6);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${d}-${from}-${rand}`;
}

const SCHEMA = `{
  "id": "<trip id>", "status": "done", "createdAt": "<ISO time>", "checkedAt": "<ISO time>",
  "priceSource": "live" | "estimate",
  "request": <copy of the trip request>,
  "summary": "<2-3 sentences: the recommendation and why>",
  "options": [{
    "destination": "<place, state>", "depart": "YYYY-MM-DD", "return": "YYYY-MM-DD", "nights": 5,
    "totalPerPerson": 28900, "fitsBudget": true,
    "breakdown": { "travel": 0, "stay": 0, "food": 0, "local": 0, "activities": 0 },
    "travel": { "mode": "flight|train|bus", "detail": "<carrier, times, stops>", "price": 0, "source": "<site>", "url": "<https link you used>" },
    "stay": { "name": "<property>", "detail": "<room/dorm>", "pricePerNight": 0, "total": 0, "source": "<site>", "url": "<https link>" },
    "why": "<one line>",
    "itinerary": [{ "day": 1, "date": "YYYY-MM-DD", "plan": "<one or two short sentences>" }],
    "tips": ["<short tip>"]
  }],
  "cheaperDates": [{ "destination": "<place>", "depart": "YYYY-MM-DD", "return": "YYYY-MM-DD", "totalPerPerson": 0, "savesVsRequested": 0, "note": "<why>" }],
  "sources": [{ "title": "<page title>", "url": "<https link>" }]
}`;

function buildPrompt(req, id) {
  const repo = `${C.owner}/${C.repo}`;
  return `You are my trip-planning research agent. Research this trip, then save the result to my GitHub repo so my website can show it.

TRIP REQUEST (id: ${id})
${JSON.stringify(req, null, 2)}

WHAT TO DO
1. Destinations: use the ones I listed. If I wrote "suggest" or left it empty, pick the 3 best for my budget, dates, trip style and starting city.
2. For each destination, find current prices for my exact dates:
   - Return travel using only the modes I allowed. Prefer Skyscanner, MakeMyTrip or Google Flights for flights, IRCTC/ixigo for trains, redBus for buses. If you can't open those sites, use web search and fare-tracking pages.
   - Stays matching my stay type (Booking.com, Zostel, The Hosteller, Hostelworld).
   - Realistic per-person food, local transport and activity costs.
3. Work out the total per person and whether it fits my budget. Rank: within budget first, then best match to my trip style, then cheapest.
4. Cheaper dates: for the top 2 options, check shifting the whole trip up to ${req.flexDays} day(s) earlier or later, same length. Report windows that save money.
5. Write a relaxed day-by-day itinerary for each option (fuller for the top pick). Avoid long travel days.
6. Be honest: priceSource is "live" only if you saw prices for these exact dates on booking or fare sites; otherwise "estimate". Only include links you actually opened or found. Never invent URLs or prices.

SAVE THE RESULT
- Repo: ${repo}, branch ${C.branch}.
- Create the file trips/${id}.json in exactly this format (INR numbers, no commas or ₹ signs):
${SCHEMA}
- Add an entry to trips/index.json (a JSON array; create it if missing): {"id": "${id}", "createdAt": "<ISO>", "title": "<from · dates · budget>", "topPick": "<destination>", "topTotal": <number>}
- Commit message: "Trip ${id}". More detail on the format is in PROMPT.md in the repo.
- If you can't write to the repo, reply with the complete JSON in one code block so I can paste it into the website.

Finish with a 3-line summary.`;
}

const claudeUrl = (prompt) => 'https://claude.ai/new?q=' + encodeURIComponent(prompt);

// ---------- Loading a trip result ----------
async function fetchJson(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) return null;
  try { return await r.json(); } catch { return null; }
}
async function fetchTrip(id) {
  const bust = `?t=${Date.now()}`;
  // 1) Same site (GitHub Pages, updates ~1 min after Claude commits)
  const local = await fetchJson(`trips/${encodeURIComponent(id)}.json${bust}`).catch(() => null);
  if (local) return local;
  // 2) Raw file straight from the repo (often a little faster than Pages)
  const raw = `https://raw.githubusercontent.com/${C.owner}/${C.repo}/${C.branch}/trips/${encodeURIComponent(id)}.json${bust}`;
  return fetchJson(raw).catch(() => null);
}
async function fetchIndex() {
  const bust = `?t=${Date.now()}`;
  return (await fetchJson(`trips/index.json${bust}`).catch(() => null))
    || (await fetchJson(`https://raw.githubusercontent.com/${C.owner}/${C.repo}/${C.branch}/trips/index.json${bust}`).catch(() => null))
    || [];
}

// ---------- Rendering ----------
function link(url, text) {
  const u = safeUrl(url);
  return u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(text)} ↗</a>` : esc(text || '');
}

function renderOption(o, i, budget) {
  const total = num(o.totalPerPerson);
  const fits = typeof o.fitsBudget === 'boolean' ? o.fitsBudget : (total != null && budget ? total <= budget : null);
  const diff = total != null && budget ? budget - total : null;
  const bd = o.breakdown || {};
  const parts = [['Travel', bd.travel], ['Stay', bd.stay], ['Food', bd.food], ['Local transport', bd.local], ['Activities', bd.activities]].filter(([, v]) => num(v));
  const maxPart = Math.max(...parts.map(([, v]) => num(v)), 1);
  const itin = Array.isArray(o.itinerary) ? o.itinerary : [];
  const tips = Array.isArray(o.tips) ? o.tips : [];
  const t = o.travel || {}, s = o.stay || {};
  return `<article class="ticket">
    <div class="head">
      <div class="rank">Option ${i + 1}${i === 0 ? ' · Top pick' : ''}</div>
      <h3>${esc(o.destination)}</h3>
      <div class="dates">${fmtDate(o.depart)} → ${fmtDate(o.return)}${o.nights ? ` · ${esc(o.nights)} nights` : ''}</div>
      <div class="row"><span class="total">${inr(total)} <small>per person</small></span></div>
      <div class="row">${fits === true ? `<span class="tag good">${diff != null ? inr(diff) + ' under budget' : 'Within budget'}</span>` : fits === false ? `<span class="tag bad">${diff != null ? inr(-diff) + ' over budget' : 'Over budget'}</span>` : ''}</div>
    </div>
    <div class="perf" aria-hidden="true"></div>
    <div class="body">
      ${parts.length ? `<div class="bd">${parts.map(([k, v]) => `<div class="l"><span>${k}</span><b>${inr(v)}</b></div><div class="meter"><i style="width:${Math.round((num(v) / maxPart) * 100)}%"></i></div>`).join('')}</div>` : ''}
      ${t.detail || t.price ? `<div class="leg"><strong>${esc((t.mode || 'Travel').replace(/^./, (c) => c.toUpperCase()))}:</strong> ${esc(t.detail)} ${t.price ? '· ' + inr(t.price) : ''} ${t.source ? '· ' + link(t.url, t.source) : ''}</div>` : ''}
      ${s.name || s.total ? `<div class="leg"><strong>Stay:</strong> ${esc(s.name)}${s.detail ? ' (' + esc(s.detail) + ')' : ''} ${s.total ? '· ' + inr(s.total) : ''} ${s.source ? '· ' + link(s.url, s.source) : ''}</div>` : ''}
      ${o.why ? `<p class="why">${esc(o.why)}</p>` : ''}
      ${itin.length ? `<details class="itin" ${i === 0 ? 'open' : ''}><summary>Day-by-day plan</summary><ol>${itin.map((d) => `<li><span>Day ${esc(d.day)}</span><div>${esc(d.plan)}</div></li>`).join('')}</ol></details>` : ''}
      ${tips.length ? `<ul class="tips">${tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    </div>
  </article>`;
}

function renderTrip(trip, el) {
  const req = trip.request || {};
  const budget = num(req.budgetPerPerson);
  const options = Array.isArray(trip.options) ? trip.options : [];
  const cheaper = Array.isArray(trip.cheaperDates) ? trip.cheaperDates : [];
  const sources = (Array.isArray(trip.sources) ? trip.sources : []).filter((s) => safeUrl(s.url));
  const live = trip.priceSource === 'live';
  el.innerHTML = `
    <section class="panel summary">
      <div class="row">
        <span class="tag ${live ? 'good' : 'warn'}">${live ? 'Live prices' : 'Estimated prices'}</span>
        ${trip.checkedAt ? `<span class="tag info">Checked ${esc(ago(trip.checkedAt))}</span>` : ''}
        ${budget ? `<span class="tag info">Budget ${inr(budget)} pp</span>` : ''}
      </div>
      <h2>${esc(req.from || '')}${req.depart ? ` · ${fmtDate(req.depart)} → ${fmtDate(req.return)}` : ''}</h2>
      ${trip.summary ? `<p>${esc(trip.summary)}</p>` : ''}
    </section>
    <section class="tickets">${options.map((o, i) => renderOption(o, i, budget)).join('') || '<p class="empty">No options in this result.</p>'}</section>
    ${cheaper.length ? `<section class="panel"><h2>Cheaper dates</h2>
      <table class="stack"><thead><tr><th>Destination</th><th>Dates</th><th class="n">Total pp</th><th class="n">Saves</th><th>Note</th></tr></thead><tbody>
      ${cheaper.map((c) => `<tr><td>${esc(c.destination)}</td><td>${fmtDate(c.depart)} → ${fmtDate(c.return)}</td><td class="n">${inr(c.totalPerPerson)}</td><td class="n">${num(c.savesVsRequested) > 0 ? `<span class="save">${inr(c.savesVsRequested)}</span>` : '–'}</td><td>${esc(c.note)}</td></tr>`).join('')}
      </tbody></table></section>` : ''}
    ${sources.length ? `<section class="panel"><h2>Sources</h2><ul class="sources">${sources.map((s) => `<li>${link(s.url, s.title || s.url)}</li>`).join('')}</ul></section>` : ''}
    <p class="hint">Always re-check prices on the booking site before you pay.</p>`;
}

window.Trip = { C, esc, inr, num, fmtDate, ago, makeTripId, buildPrompt, claudeUrl, fetchTrip, fetchIndex, renderTrip, localTrips, saveLocalTrip, getLocalTrip };
}

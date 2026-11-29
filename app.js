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

// Full format lives in PROMPT.md (kept here for reference only).
const SCHEMA = `{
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
}`;

function buildPrompt(req, id) {
  if (req.kind === 'trek') return buildTrekPrompt(req, id);
  const repo = `${C.owner}/${C.repo}`;
  const pick = req.destinations && req.destinations !== 'suggest'
    ? `Start from the destinations I listed (${req.destinations}). If one can't be booked, say why and suggest a bookable replacement.`
    : 'Choose the destinations yourself: shortlist 5-6 places that suit my budget, dates, trip style and starting city.';
  return `You are my trip-booking research agent. I want a plan I can BOOK RIGHT NOW: real trains/flights/buses with seat availability for my exact dates, and stays that have beds or rooms on those nights. A nice plan I can't book is useless.

TRIP REQUEST (id: ${id})
${JSON.stringify(req, null, 2)}

HOW TO RESEARCH (bookability first, inspiration second)
1. ${pick}
2. For every candidate, check transport BOTH WAYS for my exact dates, only in the modes I allowed:
   - Trains: check seat availability for the date and class on IRCTC, ConfirmTkt, ixigo or RailYatri. Record the status exactly as shown (AVL 42, RAC 8, GNWL 35, REGRET) and the confirmation chance if the site shows it. Try SL, 3A and 2A, and nearby trains or stations.
   - Flights: Skyscanner, Google Flights or MakeMyTrip for these dates. Record flight number, times and fare.
   - Buses: redBus or AbhiBus. Record operator, times, seats left and fare.
   - Note 1-2 backup options for each leg.
3. Drop any candidate with no workable way there AND back (put it in "rejected" with the reason). ${req.requireConfirmed ? 'I only want CONFIRMED or RAC tickets, or waitlists with 80%+ confirmation chance.' : 'Waitlists with 70%+ confirmation chance are OK but mark the option "risky".'}
4. For the survivors, check stays matching my stay type (Zostel, The Hosteller, Hostelworld, Booking.com, MakeMyTrip) for my exact nights. Record a specific property, availability, total price and cancellation policy.
5. Return the best 3 bookable options, ranked: bookable "ready" first, then within budget, then trip-style match, then cheapest.
6. Verdict for each option:
   - "ready": transport both ways is AVL/RAC/seats available (or meets my waitlist rule) AND the stay is available.
   - "risky": a leg is waitlisted or nearly sold out; say exactly which.
   - "unverified": you could NOT see live availability (for example no browser access). Say so in bookableReason and the summary.
   - "not_bookable": don't include these as options; list them under "rejected".
7. Cheaper dates: for the top 2, check shifting the whole trip up to ${req.flexDays} day(s) earlier or later (same length), including availability on those dates.
8. Booking steps: an ordered checklist per option, scarcest first (usually trains), with the exact train/flight, date, class, quota and price, and where to book. Mention Tatkal timing if relevant.
9. Itinerary: a relaxed day-by-day plan that fits the real arrival and departure times (e.g. a 3am arrival means a slow first day).

HONESTY RULES
- Never invent availability, train numbers, timings, fares, hotels or links. If you didn't see it, leave it null and mark the option "unverified".
- availabilityChecked = true only if you actually saw live seat or room availability. priceSource = "live" only if you saw prices for these exact dates.
- If you can't open IRCTC, ConfirmTkt or ixigo (no browser), say at the top of the summary: "Availability not checked: run this from a computer with Claude in Chrome."

SAVE THE RESULT
- Repo: ${repo}, branch ${C.branch}. Read PROMPT.md in the repo first: it has the exact JSON format (also at https://raw.githubusercontent.com/${repo}/${C.branch}/PROMPT.md).
- Create trips/${id}.json in that format: verdict ("bookable"), every leg with availability, the stay with availability, bookingSteps, itinerary, rejected, cheaperDates, sources.
- Add an entry to trips/index.json: {"id": "${id}", "createdAt": "<ISO>", "title": "<from · dates · budget>", "topPick": "<destination>", "topTotal": <number>, "bookable": "<verdict>"}
- Commit message: "Trip ${id}".
- If you can't write to the repo, reply with the complete JSON in one code block so I can paste it into the website.

Finish with a 3-line summary that says whether I can book it now.`;
}

// Trek requests get their own prompt. Format: "Trek requests" in PROMPT.md.
function buildTrekPrompt(req, id) {
  const repo = `${C.owner}/${C.repo}`;
  const t = req.trek || {};
  const guide = { guided: 'guided group treks with an operator', self: 'self-guided treks with a local guide', both: 'BOTH an operator batch and a self-guided version (local guide, homestays) for each trek, so I can compare' }[t.guide] || 'guided group treks';
  const pick = req.destinations && req.destinations !== 'suggest'
    ? `Start from the treks I listed (${req.destinations}). If one isn't open or safe for my dates, say why and suggest a replacement.`
    : `Choose the treks yourself: shortlist 5-6 ${(t.levels || []).join(' / ')} treks in the ${t.region} region that are open and safe on my dates, with a highest point at or below ${t.maxAltitudeFt} ft.`;
  return `You are my trek-planning research agent. I want a trek I can BOOK RIGHT NOW: an operator batch (or local guide) on my dates, and transport both ways that fits around it.

TREK REQUEST (id: ${id})
${JSON.stringify(req, null, 2)}

HOW TO RESEARCH
1. ${pick} Check the trek is actually open in that season (snow closures, forest department rules).
2. For each trek, plan ${guide}.
   - Operator: Indiahikes, Trek The Himalayas, Bikat, Himalayan Hikers or similar. Record the batch dates, fee (with GST), start/end point (e.g. Dehradun to Dehradun), what's included, and seats left if shown.
   - Self-guided: guide rules (some parks require a registered local guide), permits, homestays, guide/cook/porter wages, gear and tent rental. Be honest if self-guided is NOT cheaper for my group size.
3. Transport from ${req.from} to the trek start and back, only in the modes I allowed (${(req.modes || []).join(', ')}). Pick trains and flights that land me at the pickup point the evening before day 1, and get me home after the last day. Check availability as for a trip (IRCTC, ConfirmTkt, ixigo, Skyscanner). Avoid long travel days where possible, and say when a long drive can't be avoided.
4. Add a buffer day after the trek for bad weather if my dates allow.
5. Costs per person: travel, stays before/after the trek, trek fee, gear rental (${t.haveGear ? 'I have my own gear' : 'I need to rent shoes, jacket and poles'}), food outside the trek, local transport, extras (offloading, sightseeing).
6. Rank: bookable first, then within budget, then match to my difficulty, fitness (${t.fitness}) and snow wish (${t.wantSnow ? 'yes, I want snow' : 'snow not needed'}), then cheapest.
7. For each option give: an altitude profile per day, total trail km, a gear checklist, safety notes (AMS, cold, turning back), and a bad-weather plan.
8. Cheaper dates: for the top 2, check shifting the whole plan up to ${req.flexDays} day(s) earlier or later.
9. Booking steps: an ordered checklist, scarcest first (usually the operator batch and long-distance trains).

HONESTY RULES
- Never invent batch dates, seats, fees, trains, timings or links. If you didn't see it, leave it null and mark the option "unverified".
- priceSource = "live" only if you saw prices for these exact dates.

SAVE THE RESULT
- Repo: ${repo}, branch ${C.branch}. Read PROMPT.md first (section "Trek requests"): https://raw.githubusercontent.com/${repo}/${C.branch}/PROMPT.md
- Create trips/${id}.json with "kind": "trek" and a "trek" block in every option.
- Add an entry to trips/index.json: {"id": "${id}", "kind": "trek", "createdAt": "<ISO>", "title": "<Trek · from · dates>", "topPick": "<trek>", "topTotal": <number>, "bookable": "<verdict>"}
- Commit message: "Trek ${id}".
- If you can't write to the repo, reply with the complete JSON in one code block so I can paste it into the website.

Finish with a 3-line summary: which trek, total cost, and what to book first.`;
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

const VERDICT = {
  ready: ['good', '✅ Ready to book'],
  risky: ['warn', '⚠️ Risky'],
  unverified: ['bad', '❓ Availability not checked'],
  not_bookable: ['bad', '✕ Not bookable'],
};

// Colour a seat status: AVL/available = good, RAC or high-chance WL = warn, WL/REGRET/sold out = bad.
function availClass(text, chance) {
  const t = String(text || '').toUpperCase();
  if (!t) return 'info';
  if (/REGRET|SOLD|NOT AVAIL|CLOSED|NO SEATS/.test(t)) return 'bad';
  if (/^AVL|AVAILABLE|SEATS? LEFT|\bAVL\b|CNF|CONFIRM/.test(t)) return 'good';
  if (/RAC/.test(t)) return 'warn';
  if (/WL/.test(t)) return (num(chance) ?? 0) >= 70 ? 'warn' : 'bad';
  return 'info';
}
const timeOf = (iso) => (iso && /T\d{2}:\d{2}/.test(iso) ? iso.slice(11, 16) : '');
const dayTime = (iso) => (iso ? `${fmtDate(iso.slice(0, 10))}${timeOf(iso) ? ' ' + timeOf(iso) : ''}` : '');

function renderLeg(l) {
  const cls = availClass(l.availability, l.confirmChance);
  const alts = Array.isArray(l.alternatives) ? l.alternatives.filter((a) => a && a.name) : [];
  return `<div class="legx">
    <div class="legtop"><span class="dir">${l.direction === 'return' ? 'Return' : 'Outbound'}</span>
      <b>${esc(l.name || l.mode || '')}</b>${l.class ? ` <span class="muted">· ${esc(l.class)}${l.quota ? ' ' + esc(l.quota) : ''}</span>` : ''}</div>
    <div class="legroute">${esc(l.from || '')} ${dayTime(l.departAt) ? `<span class="muted">${dayTime(l.departAt)}</span>` : ''} → ${esc(l.to || '')} ${dayTime(l.arriveAt) ? `<span class="muted">${dayTime(l.arriveAt)}</span>` : ''}</div>
    <div class="row">
      <span class="tag ${cls}">${esc(l.availability || 'Availability unknown')}${num(l.confirmChance) != null ? ` · ${esc(l.confirmChance)}% chance` : ''}</span>
      ${num(l.fare) ? `<b>${inr(l.fare)}</b>` : ''}
      ${l.bookUrl ? link(l.bookUrl, 'Book') : ''}
    </div>
    ${l.checkedOn || l.checkedAt ? `<div class="small">Checked on ${esc(l.checkedOn || '?')}${l.checkedAt ? ' · ' + esc(ago(l.checkedAt)) : ''}</div>` : ''}
    ${alts.length ? `<details class="alts"><summary>Backups (${alts.length})</summary><ul>${alts.map((a) => `<li>${esc(a.name)}${a.class ? ' · ' + esc(a.class) : ''}${a.departAt ? ' · ' + esc(timeOf(a.departAt) || a.departAt) : ''} — <span class="tag ${availClass(a.availability, a.confirmChance)}">${esc(a.availability || '?')}</span>${num(a.fare) ? ' ' + inr(a.fare) : ''}</li>`).join('')}</ul></details>` : ''}
  </div>`;
}

// ---------- Trek blocks ----------
const LEVEL = { easy: 'Easy', 'easy-moderate': 'Easy–moderate', moderate: 'Moderate', difficult: 'Difficult' };
const ft = (v) => (num(v) ? Math.round(num(v)).toLocaleString('en-IN') + ' ft' : '');
function renderTrek(k) {
  if (!k) return '';
  const prof = (Array.isArray(k.altitudeProfile) ? k.altitudeProfile : []).filter((p) => num(p.altitudeFt));
  const top = Math.max(...prof.map((p) => num(p.altitudeFt)), 1);
  const op = k.operator || null, sg = k.selfGuided || null;
  const list = (arr) => (Array.isArray(arr) ? arr : []);
  return `<div class="trekbox">
    <div class="row">
      ${k.difficulty ? `<span class="tag info">🥾 ${esc(LEVEL[k.difficulty] || k.difficulty)}</span>` : ''}
      ${num(k.maxAltitudeFt) ? `<span class="tag info">⛰ ${ft(k.maxAltitudeFt)}${num(k.maxAltitudeM) ? ` / ${esc(k.maxAltitudeM)} m` : ''}</span>` : ''}
      ${num(k.trailKm) ? `<span class="tag info">${esc(k.trailKm)} km</span>` : ''}
      ${num(k.trailDays) ? `<span class="tag info">${esc(k.trailDays)} days on trail</span>` : ''}
      ${k.snow ? `<span class="tag info">❄ ${esc(k.snow)}</span>` : ''}
    </div>
    ${k.startEnd || k.baseCamp ? `<div class="small">${k.startEnd ? 'Start/end: ' + esc(k.startEnd) : ''}${k.baseCamp ? ' · Base camp: ' + esc(k.baseCamp) : ''}${k.temps ? ' · ' + esc(k.temps) : ''}</div>` : ''}
    ${op ? `<div class="legx"><div class="legtop"><span class="dir">Guided</span><b>${esc(op.name)}</b>${op.batch ? ` <span class="muted">· ${esc(op.batch)}</span>` : ''}</div>
      <div class="row"><span class="tag ${availClass(op.availability)}">${esc(op.availability || 'Seats not checked')}</span>${num(op.fee) ? `<b>${inr(op.fee)}</b>` : ''}${safeUrl(op.url) ? link(op.url, op.source || 'Open') : ''}</div>
      ${op.includes ? `<div class="small">Includes: ${esc(op.includes)}</div>` : ''}</div>` : ''}
    ${sg ? `<div class="legx"><div class="legtop"><span class="dir">Self-guided</span><b>${num(sg.total) ? inr(sg.total) : ''}</b> <span class="muted">${esc(sg.vsGuided || '')}</span></div>
      ${sg.detail ? `<div class="small">${esc(sg.detail)}</div>` : ''}
      ${list(sg.items).length ? `<ul class="tips">${list(sg.items).map((x) => `<li>${esc(x.label)}${num(x.cost) ? ': ' + inr(x.cost) : ''}</li>`).join('')}</ul>` : ''}</div>` : ''}
    ${prof.length ? `<details class="itin"><summary>Altitude profile</summary><div class="bd" style="margin-top:8px">${prof.map((p) => `<div class="l"><span>Day ${esc(p.day)} · ${esc(p.place)}</span><b>${ft(p.altitudeFt)}</b></div><div class="meter"><i style="width:${Math.round((num(p.altitudeFt) / top) * 100)}%"></i></div>`).join('')}</div></details>` : ''}
    ${list(k.gear).length ? `<details class="itin"><summary>Gear checklist (${list(k.gear).length})</summary><ul class="tips">${list(k.gear).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
    ${list(k.safety).length ? `<details class="itin"><summary>Safety</summary><ul class="tips">${list(k.safety).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
    ${k.weatherPlan ? `<div class="small"><b>Bad-weather plan:</b> ${esc(k.weatherPlan)}</div>` : ''}
  </div>`;
}

function renderOption(o, i, budget) {
  const total = num(o.totalPerPerson);
  const fits = typeof o.fitsBudget === 'boolean' ? o.fitsBudget : (total != null && budget ? total <= budget : null);
  const diff = total != null && budget ? budget - total : null;
  const bd = o.breakdown || {};
  const parts = [['Travel', bd.travel], ['Stay', bd.stay], ['Trek fee', bd.trekFee], ['Gear rental', bd.gear], ['Food', bd.food], ['Local transport', bd.local], ['Activities', bd.activities]].filter(([, v]) => num(v));
  const maxPart = Math.max(...parts.map(([, v]) => num(v)), 1);
  const itin = Array.isArray(o.itinerary) ? o.itinerary : [];
  const tips = Array.isArray(o.tips) ? o.tips : [];
  const legs = Array.isArray(o.legs) ? o.legs : [];
  const steps = Array.isArray(o.bookingSteps) ? o.bookingSteps : [];
  const t = o.travel || {}, s = o.stay || {};
  const verdict = VERDICT[o.bookable] || VERDICT.unverified;
  return `<article class="ticket">
    <div class="head">
      <div class="rank">Option ${i + 1}${i === 0 ? ' · Top pick' : ''}</div>
      <h3>${esc(o.destination)}</h3>
      <div class="dates">${fmtDate(o.depart)} → ${fmtDate(o.return)}${o.nights ? ` · ${esc(o.nights)} nights` : ''}</div>
      <div class="row"><span class="total">${inr(total)} <small>per person</small></span></div>
      <div class="row">
        <span class="tag ${verdict[0]}">${verdict[1]}</span>
        ${fits === true ? `<span class="tag good">${diff != null ? inr(diff) + ' under budget' : 'Within budget'}</span>` : fits === false ? `<span class="tag bad">${diff != null ? inr(-diff) + ' over budget' : 'Over budget'}</span>` : ''}
      </div>
      ${o.bookableReason ? `<div class="small">${esc(o.bookableReason)}</div>` : ''}
    </div>
    <div class="perf" aria-hidden="true"></div>
    <div class="body">
      ${renderTrek(o.trek)}
      ${legs.length ? `<div class="legs">${legs.map(renderLeg).join('')}</div>`
        : (t.detail || t.price ? `<div class="leg"><strong>${esc((t.mode || 'Travel').replace(/^./, (c) => c.toUpperCase()))}:</strong> ${esc(t.detail)} ${t.price ? '· ' + inr(t.price) : ''} ${t.source ? '· ' + link(t.url, t.source) : ''} <span class="tag bad">No availability info</span></div>` : '')}
      ${s.name || s.total ? `<div class="legx">
        <div class="legtop"><span class="dir">Stay</span><b>${esc(s.name)}</b>${s.detail ? ` <span class="muted">· ${esc(s.detail)}</span>` : ''}</div>
        <div class="row">
          <span class="tag ${s.available === true ? 'good' : s.available === false ? 'bad' : 'info'}">${s.available === true ? 'Available' : s.available === false ? 'Not available' : 'Availability unknown'}</span>
          ${num(s.total) ? `<b>${inr(s.total)}</b>` : ''}${num(s.pricePerNight) ? ` <span class="muted">(${inr(s.pricePerNight)}/night)</span>` : ''}
          ${safeUrl(s.bookUrl || s.url) ? link(s.bookUrl || s.url, s.bookUrl ? 'Book' : (s.source || 'Open')) : ''}
        </div>
        ${s.cancellation ? `<div class="small">${esc(s.cancellation)}</div>` : ''}
        ${s.checkedOn || s.checkedAt ? `<div class="small">Checked on ${esc(s.checkedOn || '?')}${s.checkedAt ? ' · ' + esc(ago(s.checkedAt)) : ''}</div>` : ''}
      </div>` : ''}
      ${steps.length ? `<div class="steps-box"><b>Booking checklist</b><ol>${steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>` : ''}
      ${parts.length ? `<details class="itin"><summary>Cost breakdown</summary><div class="bd" style="margin-top:8px">${parts.map(([k, v]) => `<div class="l"><span>${k}</span><b>${inr(v)}</b></div><div class="meter"><i style="width:${Math.round((num(v) / maxPart) * 100)}%"></i></div>`).join('')}</div></details>` : ''}
      ${o.why ? `<p class="why">${esc(o.why)}</p>` : ''}
      ${itin.length ? `<details class="itin" ${i === 0 ? 'open' : ''}><summary>Day-by-day plan</summary><ol>${itin.map((d) => `<li><span>Day ${esc(d.day)}${d.date ? '<br><small>' + fmtDate(d.date) + '</small>' : ''}</span><div>${esc(d.plan)}${num(d.altitudeFt) || num(d.km) ? `<div class="small">${num(d.km) ? esc(d.km) + ' km' : ''}${num(d.km) && num(d.altitudeFt) ? ' · ' : ''}${num(d.altitudeFt) ? 'sleep at ' + ft(d.altitudeFt) : ''}</div>` : ''}</div></li>`).join('')}</ol></details>` : ''}
      ${tips.length ? `<ul class="tips">${tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    </div>
  </article>`;
}

function renderTrip(trip, el) {
  const req = trip.request || {};
  const budget = num(req.budgetPerPerson);
  const options = Array.isArray(trip.options) ? trip.options : [];
  const cheaper = Array.isArray(trip.cheaperDates) ? trip.cheaperDates : [];
  const rejected = Array.isArray(trip.rejected) ? trip.rejected : [];
  const sources = (Array.isArray(trip.sources) ? trip.sources : []).filter((s) => safeUrl(s.url));
  const live = trip.priceSource === 'live';
  const checkedAvail = trip.availabilityChecked === true || options.some((o) => o.bookable === 'ready' || o.bookable === 'risky');
  el.innerHTML = `
    ${checkedAvail ? '' : `<section class="warnbox"><b>Seat and room availability wasn't checked for this trip.</b> Treat it as an idea, not a bookable plan. For a book-ready plan, run it from a computer with Claude in Chrome so Claude can check IRCTC, ConfirmTkt, Skyscanner and the hostel sites.</section>`}
    <section class="panel summary">
      <div class="row">
        <span class="tag ${checkedAvail ? 'good' : 'bad'}">${checkedAvail ? 'Availability checked' : 'Availability not checked'}</span>
        <span class="tag ${live ? 'good' : 'warn'}">${live ? 'Live prices' : 'Estimated prices'}</span>
        ${trip.checkedAt ? `<span class="tag info">Checked ${esc(ago(trip.checkedAt))}</span>` : ''}
        ${budget ? `<span class="tag info">Budget ${inr(budget)} pp</span>` : ''}
        ${trip.kind === 'trek' ? '<span class="tag info">🥾 Trek plan</span>' : ''}
      </div>
      <h2>${esc(req.from || '')}${req.depart ? ` · ${fmtDate(req.depart)} → ${fmtDate(req.return)}` : ''}</h2>
      ${trip.summary ? `<p>${esc(trip.summary)}</p>` : ''}
    </section>
    <section class="tickets">${options.map((o, i) => renderOption(o, i, budget)).join('') || '<p class="empty">No bookable options in this result.</p>'}</section>
    ${cheaper.length ? `<section class="panel"><h2>Cheaper dates</h2>
      <table class="stack"><thead><tr><th>Destination</th><th>Dates</th><th class="n">Total pp</th><th class="n">Saves</th><th>Availability</th><th>Note</th></tr></thead><tbody>
      ${cheaper.map((c) => `<tr><td>${esc(c.destination)}</td><td>${fmtDate(c.depart)} → ${fmtDate(c.return)}</td><td class="n">${inr(c.totalPerPerson)}</td><td class="n">${num(c.savesVsRequested) > 0 ? `<span class="save">${inr(c.savesVsRequested)}</span>` : '–'}</td><td>${c.availability ? `<span class="tag ${availClass(c.availability)}">${esc(c.availability)}</span>` : ''}</td><td>${esc(c.note)}</td></tr>`).join('')}
      </tbody></table></section>` : ''}
    ${rejected.length ? `<section class="panel"><h2>Considered but dropped</h2><ul class="sources">${rejected.map((r) => `<li><b>${esc(r.destination)}</b>: ${esc(r.reason)}</li>`).join('')}</ul></section>` : ''}
    ${sources.length ? `<section class="panel"><h2>Sources</h2><ul class="sources">${sources.map((s) => `<li>${link(s.url, s.title || s.url)}</li>`).join('')}</ul></section>` : ''}
    <p class="hint">Seats and prices change fast. Book in the checklist order, and re-check each price before you pay.</p>`;
}

window.Trip = { C, esc, inr, num, fmtDate, ago, makeTripId, buildPrompt, claudeUrl, fetchTrip, fetchIndex, renderTrip, localTrips, saveLocalTrip, getLocalTrip };
}

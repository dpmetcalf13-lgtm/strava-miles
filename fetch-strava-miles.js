// Fetches your Strava year-to-date distance for running, cycling and swimming,
// converts to miles, and writes miles.json for the widget. Node 18+, no dependencies.
//
//   STRAVA_CLIENT_ID=... STRAVA_CLIENT_SECRET=... STRAVA_REFRESH_TOKEN=... node fetch-strava-miles.js
//
// Optional env vars:
//   GOAL  annual miles goal for the progress ring (default: 1000)
//   OUT   output path (default: miles.json)
//
// Strava's "year to date" totals reset on Jan 1, so the counter starts fresh each year.

const fs = require("fs");

const { STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, STRAVA_REFRESH_TOKEN } = process.env;
if (!STRAVA_CLIENT_ID || !STRAVA_CLIENT_SECRET || !STRAVA_REFRESH_TOKEN) {
  console.error("Missing STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET or STRAVA_REFRESH_TOKEN");
  process.exit(1);
}

const goal = Number(process.env.GOAL || 1000);
const out = process.env.OUT || "miles.json";
const M_PER_MILE = 1609.344;
const toMiles = m => Math.round((m / M_PER_MILE) * 10) / 10;

async function json(url, opts) {
  const res = await fetch(url, opts);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${await res.text()}`);
  return res.json();
}

(async () => {
  const tok = await json("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: STRAVA_CLIENT_ID,
      client_secret: STRAVA_CLIENT_SECRET,
      grant_type: "refresh_token",
      refresh_token: STRAVA_REFRESH_TOKEN,
    }),
  });
  if (tok.refresh_token && tok.refresh_token !== STRAVA_REFRESH_TOKEN) {
    console.warn("::warning::Strava issued a NEW refresh token. Update your STRAVA_REFRESH_TOKEN secret.");
  }
  const auth = { headers: { Authorization: `Bearer ${tok.access_token}` } };

  const me = await json("https://www.strava.com/api/v3/athlete", auth);
  const stats = await json(`https://www.strava.com/api/v3/athletes/${me.id}/stats`, auth);

  const run = toMiles(stats.ytd_run_totals?.distance || 0);
  const ride = toMiles(stats.ytd_ride_totals?.distance || 0);
  const swim = toMiles(stats.ytd_swim_totals?.distance || 0);
  const miles = Math.round((run + ride + swim) * 10) / 10;

  const result = {
    year: new Date().getFullYear(),
    miles, run, ride, swim, goal,
    updated: new Date().toISOString(),
  };
  fs.writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
  console.log(`Wrote ${out}:`, result);
})().catch(e => { console.error(e.message); process.exit(1); });

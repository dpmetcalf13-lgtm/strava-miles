// Fetches your Strava year-to-date distance for running, cycling and swimming,
// converts to miles, and writes miles.json for the widget. Node 18+, no dependencies.
//
//   STRAVA_CLIENT_ID=... STRAVA_CLIENT_SECRET=... STRAVA_REFRESH_TOKEN=... node fetch-strava-miles.js
//
// Optional env vars:
//   OUT   output path (default: miles.json)
//
// Strava's "year to date" totals reset on Jan 1, so the counter starts fresh each year.

const fs = require("fs");

const { STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, STRAVA_REFRESH_TOKEN } = process.env;
if (!STRAVA_CLIENT_ID || !STRAVA_CLIENT_SECRET || !STRAVA_REFRESH_TOKEN) {
  console.error("Missing STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET or STRAVA_REFRESH_TOKEN");
  process.exit(1);
}

const out = process.env.OUT || "miles.json";
const M_PER_MILE = 1609.344;
const M_PER_FOOT = 0.3048;
const round1 = n => Math.round(n * 10) / 10;
const toMiles = m => round1(m / M_PER_MILE);
const sport = t => ({
  miles: toMiles(t?.distance || 0),
  count: t?.count || 0,
  hours: round1((t?.moving_time || 0) / 3600),
  elevationFt: Math.round((t?.elevation_gain || 0) / M_PER_FOOT),
});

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

  const sports = {
    run: sport(stats.ytd_run_totals),
    ride: sport(stats.ytd_ride_totals),
    swim: sport(stats.ytd_swim_totals),
  };
  const sum = k => Object.values(sports).reduce((a, x) => a + x[k], 0);

  const result = {
    year: new Date().getFullYear(),
    miles: round1(sum("miles")),
    count: sum("count"),
    hours: round1(sum("hours")),
    sports,
    updated: new Date().toISOString(),
  };
  fs.writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
  console.log(`Wrote ${out}:`, result);
})().catch(e => { console.error(e.message); process.exit(1); });

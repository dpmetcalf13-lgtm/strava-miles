// Pulls your Strava activity history and writes miles.json for the widget:
//   - current-year totals, split by run / ride / swim
//   - a combined miles total for every year since your first activity
// Node 18+, no dependencies.
//
//   STRAVA_CLIENT_ID=... STRAVA_CLIENT_SECRET=... STRAVA_REFRESH_TOKEN=... node fetch-strava-miles.js
//
// Optional env vars:
//   OUT  output path (default: miles.json)

const fs = require("fs");

const { STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, STRAVA_REFRESH_TOKEN } = process.env;
if (!STRAVA_CLIENT_ID || !STRAVA_CLIENT_SECRET || !STRAVA_REFRESH_TOKEN) {
  console.error("Missing STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET or STRAVA_REFRESH_TOKEN");
  process.exit(1);
}
const out = process.env.OUT || "miles.json";

// Which Strava activity types count toward each sport. Edit to taste
// (e.g. add "EBikeRide" to cycling, or "Walk" as a new sport).
const SPORTS = {
  run: ["Run", "TrailRun", "VirtualRun"],
  ride: ["Ride", "VirtualRide", "GravelRide", "MountainBikeRide", "Handcycle"],
  swim: ["Swim"],
};
const sportOf = type => Object.keys(SPORTS).find(k => SPORTS[k].includes(type));

const M_PER_MILE = 1609.344, M_PER_FOOT = 0.3048;
const round1 = n => Math.round(n * 10) / 10;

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

  // Page through every activity (200 per request).
  const activities = [];
  for (let page = 1; ; page++) {
    const batch = await json(`https://www.strava.com/api/v3/athlete/activities?per_page=200&page=${page}`, auth);
    if (!batch.length) break;
    activities.push(...batch);
  }

  const thisYear = new Date().getFullYear();
  const blank = () => ({ meters: 0, count: 0, seconds: 0, climb: 0 });
  const byYear = {};                                   // year -> combined totals
  const current = { run: blank(), ride: blank(), swim: blank() };

  for (const a of activities) {
    const sport = sportOf(a.sport_type || a.type);
    if (!sport) continue;
    const year = Number(String(a.start_date_local).slice(0, 4));
    const y = (byYear[year] ||= blank());
    y.meters += a.distance || 0; y.count += 1; y.seconds += a.moving_time || 0;
    if (year === thisYear) {
      const c = current[sport];
      c.meters += a.distance || 0; c.count += 1; c.seconds += a.moving_time || 0; c.climb += a.total_elevation_gain || 0;
    }
  }

  const sports = {};
  for (const [k, c] of Object.entries(current)) {
    sports[k] = {
      miles: round1(c.meters / M_PER_MILE), count: c.count,
      hours: round1(c.seconds / 3600), elevationFt: Math.round(c.climb / M_PER_FOOT),
    };
  }

  // Every year from your first activity to now, including empty years.
  const firstYear = Math.min(thisYear, ...Object.keys(byYear).map(Number));
  const years = [];
  for (let y = firstYear; y <= thisYear; y++) {
    const t = byYear[y] || blank();
    years.push({ year: y, miles: round1(t.meters / M_PER_MILE), count: t.count, hours: round1(t.seconds / 3600) });
  }

  const result = {
    year: thisYear,
    // Totals come from the unrounded data (not the sum of rounded sport figures),
    // so they always match the matching row in the year-by-year list.
    miles: years.find(y => y.year === thisYear).miles,
    count: years.find(y => y.year === thisYear).count,
    hours: years.find(y => y.year === thisYear).hours,
    sports,
    years,
    allTimeMiles: round1(Object.values(byYear).reduce((s, t) => s + t.meters, 0) / M_PER_MILE),
    updated: new Date().toISOString(),
  };
  fs.writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
  console.log(`Wrote ${out}: ${activities.length} activities, ${years.length} years, ${result.allTimeMiles} miles all-time`);
})().catch(e => { console.error(e.message); process.exit(1); });

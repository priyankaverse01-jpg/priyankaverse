// 7:30 AM IST: collect jobs from every API and feed, filter, and save to Supabase.
// Runs only when called by Vercel's scheduler or with the secret key.

import { SOURCES } from './_lib/sources.js';
import { WINDOW_STEPS } from './_lib/config.js';
import { titleMatches, locationCheck, companyFlag, withinDays, fingerprint, quickScore } from './_lib/filter.js';
import { select, insertIgnore, upsert, update } from './_lib/db.js';
import { isAuthorized, todayIST } from './_lib/auth.js';

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  if (!isAuthorized(req)) return res.status(401).json({ error: 'unauthorized' });
  if (process.env.JOBS_ENABLED !== 'true' && !new URL(req.url, 'http://x').searchParams.has('test')) {
    return res.status(200).json({ skipped: 'JOBS_ENABLED is not true' });
  }

  const only = new URL(req.url, 'http://x').searchParams.get('source');
  const states = Object.fromEntries((await select('source_state', 'select=*')).map((s) => [s.source, s]));
  const report = {};
  let foundToday = 0;

  const names = Object.keys(SOURCES).filter((n) => !only || n === only);
  // Fetch every source at the same time so the whole run fits in Vercel's time limit.
  const fetched = await Promise.allSettled(names.map((n) => SOURCES[n](states[n]?.window_days || WINDOW_STEPS[0])));

  for (const [i, name] of names.entries()) {
    const windowDays = states[name]?.window_days || WINDOW_STEPS[0];
    try {
      if (fetched[i].status === 'rejected') throw fetched[i].reason;
      const raw = fetched[i].value;
      const rows = [];
      for (const job of raw) {
        if (!job.title || !job.url) continue;
        if (!titleMatches(job.title)) continue;
        if (!withinDays(job.posted_at, windowDays)) continue;
        const loc = locationCheck(job);
        if (!loc.keep) continue;
        const flag = companyFlag(job.company);
        if (flag === 'skip') continue;
        rows.push({
          fingerprint: fingerprint(job),
          source: job.source,
          title: job.title.slice(0, 300),
          company: job.company?.slice(0, 200) || null,
          location: job.location?.slice(0, 200) || null,
          work_mode: loc.work_mode,
          url: job.url,
          description: job.description?.slice(0, 8000) || null,
          salary: job.salary,
          posted_at: job.posted_at,
          window_days: windowDays,
          is_pune: loc.is_pune,
          flag,
          score: quickScore(job, loc),
          raw: job.raw,
        });
      }
      // Remove duplicates inside this batch before saving.
      const unique = [...new Map(rows.map((r) => [r.fingerprint, r])).values()];
      const inserted = await insertIgnore('jobs', unique, 'fingerprint');
      foundToday += inserted.length;

      // Step the window: 7 -> 14 -> 21 when a source has nothing new left; back to 7 when it does.
      const unsent = await select('jobs', `select=id&source=eq.${encodeURIComponent(name)}&status=eq.new&limit=1`);
      let next = windowDays;
      if (inserted.length > 0) next = WINDOW_STEPS[0];
      else if (unsent.length === 0) {
        const i = WINDOW_STEPS.indexOf(windowDays);
        next = WINDOW_STEPS[Math.min(i + 1, WINDOW_STEPS.length - 1)];
      }
      await upsert('source_state', [{ source: name, window_days: next, last_run: new Date().toISOString(), last_count: inserted.length, last_error: null }], 'source');
      report[name] = { fetched: raw.length, kept: unique.length, new: inserted.length, window: windowDays, next_window: next };
    } catch (err) {
      await upsert('source_state', [{ source: name, window_days: windowDays, last_run: new Date().toISOString(), last_error: String(err.message).slice(0, 500) }], 'source');
      report[name] = { error: err.message };
    }
  }

  const day = todayIST();
  const existing = await select('daily_stats', `select=found&stat_date=eq.${day}`);
  if (existing.length) await update('daily_stats', `stat_date=eq.${day}`, { found: existing[0].found + foundToday });
  else await upsert('daily_stats', [{ stat_date: day, found: foundToday }], 'stat_date');

  return res.status(200).json({ date: day, new_jobs: foundToday, sources: report });
}

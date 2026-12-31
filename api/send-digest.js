// 8:00 AM IST: send today's finished email (written by Claude at 7:45) through Resend.
// Sends only one email per day, and only if today's digest is marked "ready".

import { select, update } from './_lib/db.js';
import { isAuthorized, todayIST } from './_lib/auth.js';

const TO = 'priyanka.verse01@gmail.com';
const FROM = 'Priyanka Job Finder <onboarding@resend.dev>';
const DASHBOARD_LINK = '<p style="font-family:Arial,sans-serif;font-size:14px;margin:0 0 16px"><a href="https://priyankalowanshi.com/role-radar" style="display:inline-block;padding:10px 16px;background:#2e5c3e;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold">Open your Role Radar dashboard</a></p>';

export default async function handler(req, res) {
  if (!isAuthorized(req)) return res.status(401).json({ error: 'unauthorized' });
  if (process.env.JOBS_ENABLED !== 'true') return res.status(200).json({ skipped: 'JOBS_ENABLED is not true' });

  const day = todayIST();
  const [digest] = await select('digests', `select=*&digest_date=eq.${day}`);
  if (!digest) return res.status(200).json({ skipped: `no digest for ${day}` });
  if (digest.status !== 'ready') return res.status(200).json({ skipped: `digest status is ${digest.status}` });

  const send = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [TO], subject: digest.subject, html: DASHBOARD_LINK + digest.html }),
  });
  const result = await send.json();
  if (!send.ok) {
    await update('digests', `digest_date=eq.${day}`, { status: 'failed' });
    return res.status(502).json({ error: result });
  }

  await update('digests', `digest_date=eq.${day}`, { status: 'sent', sent_at: new Date().toISOString(), resend_id: result.id });
  const kits = await select('kits', `select=job_id&digest_date=eq.${day}`);
  if (kits.length) {
    await update('jobs', `id=in.(${kits.map((k) => k.job_id).join(',')})`, { status: 'sent', sent_on: day });
  }
  const [stat] = await select('daily_stats', `select=*&stat_date=eq.${day}`);
  if (stat) await update('daily_stats', `stat_date=eq.${day}`, { sent: kits.length });

  return res.status(200).json({ sent: true, date: day, jobs: kits.length, id: result.id });
}

// Job Hunt dashboard API: login by email link, read the pipeline, move cards.
// Only priyanka.verse01@gmail.com can ever receive a login link.

import crypto from 'node:crypto';
import { select, update, upsert } from './_lib/db.js';

const ALLOWED = 'priyanka.verse01@gmail.com';
const SITE = 'https://www.priyankalowanshi.com';
const FROM = 'Job Hunt Dashboard <onboarding@resend.dev>';
const STAGES = ['to_apply', 'applied', 'reached_out', 'not_useful'];
const FIRST_LIVE_DAY = '2027-01-04';
const SESSION_DAYS = 30;

function key() {
  return crypto.createHmac('sha256', process.env.CRON_SECRET || '').update('role-radar-session-v1').digest();
}
function sign(text) {
  return crypto.createHmac('sha256', key()).update(text).digest('base64url');
}
function safeEqual(a, b) {
  const x = Buffer.from(a || '');
  const y = Buffer.from(b || '');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function makeToken(kind, seconds) {
  const exp = Math.floor(Date.now() / 1000) + seconds;
  return `${exp}.${sign(`${kind}:${exp}`)}`;
}
function checkToken(kind, token) {
  const [exp, sig] = String(token || '').split('.');
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  return safeEqual(sig, sign(`${kind}:${exp}`));
}
function cookie(req, name) {
  const raw = req.headers.cookie || '';
  const hit = raw.split(';').map((s) => s.trim()).find((s) => s.startsWith(`${name}=`));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : '';
}
function signedIn(req) {
  return checkToken('session', cookie(req, 'rr_session'));
}

async function login(req, res) {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (email !== ALLOWED) return res.status(200).json({ ok: false, code: 'not_allowed', message: 'Email ID not allowed. Enter valid email ID.' });

  // At most one link a minute, so nobody can flood the inbox.
  const [last] = await select('settings', 'select=value&key=eq.rr_last_login');
  const lastAt = last ? Number(last.value) : 0;
  if (Date.now() - lastAt < 60 * 1000) return res.status(200).json({ ok: true, code: 'wait', message: 'A login link was just sent. Check your inbox, or try again in a minute.' });
  await upsert('settings', [{ key: 'rr_last_login', value: Date.now() }], 'key');

  const link = `${SITE}/api/rr?a=verify&t=${encodeURIComponent(makeToken('login', 15 * 60))}`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111">
<p>Hi Priyanka,</p>
<p>Here is your login link for your Job Hunt dashboard. It works for 15 minutes.</p>
<p><a href="${link}" style="display:inline-block;padding:12px 20px;background:#2e5c3e;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold">Open Job Hunt dashboard</a></p>
<p style="color:#555;font-size:13px">If you did not ask for this, ignore this email. Nobody else can use it.</p></div>`;
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [ALLOWED], subject: 'Your Job Hunt login link', html }),
  });
  return res.status(200).json({ ok: true, code: 'sent', message: 'Login link sent. Check your inbox.' });
}

function verify(req, res) {
  const url = new URL(req.url, SITE);
  if (!checkToken('login', url.searchParams.get('t'))) {
    res.setHeader('Location', '/job-hunt?expired=1');
    return res.status(302).end();
  }
  const session = makeToken('session', SESSION_DAYS * 86400);
  res.setHeader('Set-Cookie', `rr_session=${encodeURIComponent(session)}; Path=/; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`);
  res.setHeader('Location', '/job-hunt');
  return res.status(302).end();
}

function logout(req, res) {
  res.setHeader('Set-Cookie', 'rr_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax');
  return res.status(200).json({ ok: true });
}

async function data(req, res) {
  const digests = await select('digests', 'select=digest_date,status&status=in.(ready,sent,draft)&order=digest_date.asc');
  const dates = digests.map((d) => d.digest_date).filter((d) => d > '1900-01-01');
  if (!dates.length) return res.status(200).json({ days: [], cards: [] });

  const kits = await select('kits', `select=*&digest_date=in.(${dates.join(',')})&order=digest_date.desc,id.asc`);
  const jobIds = [...new Set(kits.map((k) => k.job_id))];
  const jobs = jobIds.length
    ? await select('jobs', `select=id,title,company,location,work_mode,url,is_pune,posted_at&id=in.(${jobIds.join(',')})`)
    : [];
  const byId = Object.fromEntries(jobs.map((j) => [j.id, j]));

  const liveDates = dates.filter((d) => d >= FIRST_LIVE_DAY);
  const days = dates.map((d) => ({
    date: d,
    day: liveDates.includes(d) ? liveDates.indexOf(d) + 1 : null,
    test: d < FIRST_LIVE_DAY,
  }));
  const dayOf = Object.fromEntries(days.map((d) => [d.date, d]));

  const cards = kits.map((k) => {
    const j = byId[k.job_id] || {};
    return {
      id: k.id,
      date: k.digest_date,
      day: dayOf[k.digest_date]?.day ?? null,
      test: dayOf[k.digest_date]?.test ?? false,
      role: j.title || '',
      company: j.company || '',
      location: j.location || '',
      mode: j.work_mode || '',
      pune: !!j.is_pune,
      posted: j.posted_at || null,
      apply: j.url || '',
      ats: k.ats_score,
      atsMissing: k.ats_missing || '',
      resume: k.resume_url || '',
      cover: k.cover_letter_url || '',
      contactName: k.contact_name || '',
      contactTitle: k.contact_title || '',
      contactUrl: k.contact_url || '',
      contactExtra: k.contact_email || '',
      linkedinMessage: k.linkedin_message || '',
      outreachEmail: k.outreach_email || '',
      whyFit: k.why_fit || '',
      stage: STAGES.includes(k.stage) ? k.stage : 'to_apply',
    };
  });
  return res.status(200).json({ days, cards });
}

async function move(req, res) {
  if (req.headers['x-rr'] !== '1') return res.status(400).json({ error: 'bad request' });
  const id = Number(req.body?.id);
  const stage = String(req.body?.stage || '');
  if (!Number.isInteger(id) || !STAGES.includes(stage)) return res.status(400).json({ error: 'bad request' });
  await update('kits', `id=eq.${id}`, { stage, stage_updated_at: new Date().toISOString() });
  return res.status(200).json({ ok: true });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const url = new URL(req.url, SITE);
  const a = url.searchParams.get('a');
  try {
    if (a === 'login' && req.method === 'POST') return await login(req, res);
    if (a === 'verify' && req.method === 'GET') return verify(req, res);
    if (a === 'logout' && req.method === 'POST') return logout(req, res);
    if (!signedIn(req)) return res.status(401).json({ error: 'signed out' });
    if (a === 'data' && req.method === 'GET') return await data(req, res);
    if (a === 'move' && req.method === 'POST') return await move(req, res);
    return res.status(404).json({ error: 'not found' });
  } catch (e) {
    return res.status(500).json({ error: 'server error' });
  }
}

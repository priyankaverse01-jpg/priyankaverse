// Decides which jobs to keep, based on Priyanka's rules.

import { TITLE_INCLUDE, TITLE_EXCLUDE, FLAG_COMPANIES } from './config.js';

const PUNE = /\bpune\b|pimpri|chinchwad|hinjewadi|kharadi|magarpatta|baner|wakad|hadapsar|viman\s*nagar/i;
const BLR = /bangalore|bengaluru/i;
const MUMBAI = /mumbai|navi\s*mumbai|thane|powai/i;
const REMOTE = /remote|work\s*from\s*home|wfh|anywhere|worldwide/i;
const HYBRID = /hybrid/i;
// Remote jobs must be open to someone in India (or the UAE).
const REMOTE_OK_REGION = /worldwide|anywhere|global|india|asia|apac|emea|uae|united arab emirates|middle east|gmt\+[3-6]|ist\b/i;
const REMOTE_BLOCKED = /\b(us|usa|united states|canada|uk only|europe only|eu only|latam|americas)\b/i;

export function titleMatches(title = '') {
  return TITLE_INCLUDE.some((r) => r.test(title)) && !TITLE_EXCLUDE.some((r) => r.test(title));
}

// Returns { keep, work_mode, is_pune } for a job.
export function locationCheck(job) {
  const loc = `${job.location || ''} ${job.work_mode || ''}`;
  const text = `${loc} ${job.title || ''} ${(job.description || '').slice(0, 4000)}`;
  const isPune = PUNE.test(loc);
  const isBlr = BLR.test(loc);
  const isMumbai = MUMBAI.test(loc);
  const isRemote = job.work_mode === 'remote' || REMOTE.test(loc);
  const isHybrid = HYBRID.test(text);

  if (isPune) return { keep: true, work_mode: isRemote ? 'remote' : isHybrid ? 'hybrid' : 'office', is_pune: true };
  if (isBlr) return { keep: true, work_mode: isRemote ? 'remote' : isHybrid ? 'hybrid' : 'office', is_pune: false };
  if (isMumbai) return { keep: true, work_mode: isRemote ? 'remote' : isHybrid ? 'hybrid' : 'office', is_pune: false };
  if (isRemote) {
    const where = job.location || '';
    // Remote anywhere is fine, inside or outside India, unless it is limited to a region she cannot work from.
    const open = REMOTE_OK_REGION.test(where) || !REMOTE_BLOCKED.test(where);
    return { keep: open, work_mode: 'remote', is_pune: false };
  }
  return { keep: false, work_mode: null, is_pune: false };
}

export function companyFlag(company = '') {
  const hit = FLAG_COMPANIES.find((f) => f.match.test(company));
  return hit ? hit.flag : null;
}

export function withinDays(postedAt, days) {
  if (!postedAt) return days >= 14; // unknown date: only allowed once the window is widened
  const t = new Date(postedAt).getTime();
  if (Number.isNaN(t)) return false;
  return Date.now() - t <= days * 86400 * 1000;
}

const norm = (s = '') => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function fingerprint(job) {
  const city = norm(job.location).split(' ').slice(0, 2).join(' ');
  return `${norm(job.title)}|${norm(job.company)}|${city}`;
}

// Simple first-pass score (0-100). Claude does the real ranking at 7:45 AM.
export function quickScore(job, loc) {
  let s = 50;
  if (loc.is_pune) s += loc.work_mode === 'hybrid' ? 30 : 25;
  else if (loc.work_mode === 'remote') s += 15;
  else s += 10;
  if (/project\s+manager|program\s+manager|product\s+manager/i.test(job.title)) s += 10;
  if (/senior|sr\.?|lead/i.test(job.title)) s += 3;
  const d = `${job.title} ${job.description || ''}`;
  for (const kw of [/agile|scrum/i, /stakeholder/i, /jira/i, /sdlc/i, /raid|risk/i, /event|exhibition/i, /saas|platform/i]) {
    if (kw.test(d)) s += 2;
  }
  if (job.posted_at) {
    const ageDays = (Date.now() - new Date(job.posted_at).getTime()) / 86400000;
    s += Math.max(0, 7 - ageDays);
  }
  return Math.min(100, Math.round(s));
}

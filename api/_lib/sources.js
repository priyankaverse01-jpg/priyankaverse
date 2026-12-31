// Each source returns a list of jobs in one common shape:
// { source, title, company, location, work_mode, url, description, salary, posted_at, raw }

import { SEARCH_TITLES, INDIA_CITIES, GREENHOUSE_BOARDS, LEVER_BOARDS, ASHBY_BOARDS } from './config.js';

const NINJA = 'https://api.openwebninja.com';
const UA = { 'User-Agent': 'priyankalowanshi-job-finder/1.0' };

async function getJSON(url, headers = {}) {
  const res = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(40000) });
  if (!res.ok) throw new Error(`${res.status} ${url.split('?')[0]} ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

function ninjaHeaders() {
  return { 'x-api-key': process.env.OPENWEBNINJA_API_KEY };
}

// Find the jobs array whatever shape the API returns.
function listOf(data) {
  if (Array.isArray(data)) return data;
  for (const k of ['data', 'jobs', 'results']) {
    const v = data?.[k];
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') {
      for (const k2 of ['jobs', 'data', 'results']) if (Array.isArray(v[k2])) return v[k2];
    }
  }
  return [];
}

// Map a window in days to the closest date filter the APIs accept.
function datePosted(days) {
  if (days <= 7) return 'week';
  return 'month';
}

const orQuery = (titles) => titles.map((t) => `"${t}"`).join(' OR ');

// ---------- Paid-key sources (OpenWeb Ninja, 200 calls/month each) ----------

export async function jsearch(windowDays) {
  const jobs = [];
  const searches = [
    ...INDIA_CITIES.map((c) => ({ query: `project manager OR product manager OR program manager OR product owner in ${c}, India`, country: 'in' })),
    { query: 'hybrid project manager OR product manager OR program manager OR project coordinator in Pune, India', country: 'in' },
    { query: 'project manager OR product manager OR program manager remote', country: 'in', work_from_home: 'true' },
  ];
  for (const s of searches) {
    const p = new URLSearchParams({ ...s, date_posted: datePosted(windowDays), num_pages: '1' });
    const data = await getJSON(`${NINJA}/jsearch/search-v2?${p}`, ninjaHeaders());
    for (const j of listOf(data)) {
      jobs.push({
        source: 'jsearch',
        title: j.job_title,
        company: j.employer_name,
        location: [j.job_city, j.job_state, j.job_country].filter(Boolean).join(', '),
        work_mode: j.job_is_remote ? 'remote' : null,
        url: j.job_apply_link,
        description: j.job_description,
        salary: j.job_salary_string || null,
        posted_at: j.job_posted_at_datetime_utc || null,
        raw: { publisher: j.job_publisher, id: j.job_id },
      });
    }
  }
  return jobs;
}

export async function linkedin() {
  const locations = [...INDIA_CITIES.map((c) => `${c}, India`), 'India'];
  const results = await Promise.allSettled(locations.map((location) => {
    const p = new URLSearchParams({
      query: 'Project Manager OR Product Manager OR Program Manager OR Product Owner OR Project Coordinator',
      location,
      include_details: 'false',
      ...(location === 'India' ? { remote_jobs_only: 'true' } : {}),
    });
    return getJSON(`${NINJA}/realtime-linkedin-data/search?${p}`, ninjaHeaders()).then((data) => ({ location, data }));
  }));
  const ok = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  if (!ok.length) throw results[0].reason;
  const jobs = [];
  for (const { location, data } of ok) {
    for (const j of listOf(data)) {
      jobs.push({
        source: 'linkedin',
        title: j.job_title,
        company: j.employer_name,
        location: j.job_location || [j.job_city, j.job_country].filter(Boolean).join(', '),
        work_mode: location === 'India' ? 'remote' : null,
        url: j.job_apply_link || (j.job_id ? `https://www.linkedin.com/jobs/view/${j.job_id}` : null),
        description: j.job_description || null,
        salary: j.job_salary_string || null,
        posted_at: j.job_posted_at_datetime_utc || j.job_posted_at_date || null,
        raw: { id: j.job_id, company_id: j.job_linkedin_company_id },
      });
    }
  }
  return jobs;
}

export async function indeed(windowDays) {
  const jobs = [];
  for (const city of INDIA_CITIES) {
    const p = new URLSearchParams({
      query: orQuery(['project manager', 'product manager', 'program manager', 'product owner', 'project coordinator']),
      location: city,
      country: 'in',
      date_posted: datePosted(windowDays),
      num_pages: '1',
    });
    const data = await getJSON(`${NINJA}/realtime-indeed-data/search?${p}`, ninjaHeaders());
    for (const j of listOf(data)) {
      jobs.push({
        source: 'indeed',
        title: j.job_title,
        company: j.employer_name,
        location: j.job_location || city,
        work_mode: null,
        url: j.job_apply_link,
        description: j.job_description,
        salary: j.job_salary_string || null,
        posted_at: j.job_posted_at_datetime_utc || null,
        raw: { id: j.job_id },
      });
    }
  }
  return jobs;
}

// ---------- Free sources (no key) ----------

export async function himalayas() {
  const jobs = [];
  for (const q of ['project manager', 'product manager', 'program manager']) {
    const data = await getJSON(`https://himalayas.app/jobs/api/search?q=${encodeURIComponent(q)}&sort=recent`);
    for (const j of data.jobs || []) {
      jobs.push({
        source: 'himalayas',
        title: j.title,
        company: j.companyName,
        location: (j.locationRestrictions || []).join(', ') || 'Worldwide',
        work_mode: 'remote',
        url: j.applicationLink || j.guid,
        description: j.description || j.excerpt,
        salary: j.minSalary ? `${j.minSalary}-${j.maxSalary} ${j.currency || ''}` : null,
        posted_at: j.pubDate ? new Date(j.pubDate * 1000).toISOString() : null,
        raw: null,
      });
    }
  }
  return jobs;
}

export async function jobicy() {
  const jobs = [];
  for (const tag of ['project manager', 'product manager', 'program manager']) {
    const data = await getJSON(`https://jobicy.com/api/v2/remote-jobs?count=50&tag=${encodeURIComponent(tag)}`);
    for (const j of data.jobs || []) {
      jobs.push({
        source: 'jobicy',
        title: j.jobTitle,
        company: j.companyName,
        location: j.jobGeo || 'Anywhere',
        work_mode: 'remote',
        url: j.url,
        description: j.jobExcerpt,
        salary: j.annualSalaryMin ? `${j.annualSalaryMin}-${j.annualSalaryMax} ${j.salaryCurrency || ''}` : null,
        posted_at: j.pubDate ? new Date(j.pubDate).toISOString() : null,
        raw: null,
      });
    }
  }
  return jobs;
}

export async function remotive() {
  const jobs = [];
  for (const q of ['project manager', 'product manager']) {
    const data = await getJSON(`https://remotive.com/api/remote-jobs?search=${encodeURIComponent(q)}&limit=50`);
    for (const j of data.jobs || []) {
      jobs.push({
        source: 'remotive',
        title: j.title,
        company: j.company_name,
        location: j.candidate_required_location || 'Worldwide',
        work_mode: 'remote',
        url: j.url,
        description: j.description,
        salary: j.salary || null,
        posted_at: j.publication_date ? new Date(j.publication_date).toISOString() : null,
        raw: null,
      });
    }
  }
  return jobs;
}

export async function remoteok() {
  const data = await getJSON('https://remoteok.com/api');
  return data.filter((j) => j.position).map((j) => ({
    source: 'remoteok',
    title: j.position,
    company: j.company,
    location: j.location || 'Worldwide',
    work_mode: 'remote',
    url: j.apply_url || j.url,
    description: j.description,
    salary: j.salary_min ? `${j.salary_min}-${j.salary_max} USD` : null,
    posted_at: j.date || null,
    raw: null,
  }));
}

export async function weworkremotely() {
  const res = await fetch('https://weworkremotely.com/categories/remote-management-and-finance-jobs.rss', { headers: UA });
  if (!res.ok) throw new Error(`${res.status} weworkremotely`);
  const xml = await res.text();
  const items = xml.split('<item>').slice(1);
  const tag = (s, t) => (s.match(new RegExp(`<${t}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${t}>`)) || [])[1] || '';
  return items.map((it) => {
    const full = tag(it, 'title');
    const [company, ...rest] = full.split(':');
    return {
      source: 'weworkremotely',
      title: rest.join(':').trim() || full,
      company: company.trim(),
      location: tag(it, 'region') || 'Anywhere',
      work_mode: 'remote',
      url: tag(it, 'link') || tag(it, 'guid'),
      description: tag(it, 'description'),
      salary: null,
      posted_at: tag(it, 'pubDate') ? new Date(tag(it, 'pubDate')).toISOString() : null,
      raw: null,
    };
  });
}

export async function greenhouse() {
  const jobs = [];
  for (const board of GREENHOUSE_BOARDS) {
    try {
      const data = await getJSON(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`);
      for (const j of data.jobs || []) {
        jobs.push({
          source: `greenhouse:${board}`,
          title: j.title,
          company: board,
          location: j.location?.name || '',
          work_mode: /remote/i.test(j.location?.name || '') ? 'remote' : null,
          url: j.absolute_url,
          description: j.content,
          salary: null,
          posted_at: j.updated_at || null,
          raw: null,
        });
      }
    } catch { /* one bad board should not stop the others */ }
  }
  return jobs;
}

export async function lever() {
  const jobs = [];
  for (const board of LEVER_BOARDS) {
    try {
      const data = await getJSON(`https://api.lever.co/v0/postings/${board}?mode=json`);
      for (const j of data || []) {
        jobs.push({
          source: `lever:${board}`,
          title: j.text,
          company: board,
          location: j.categories?.location || '',
          work_mode: j.workplaceType || null,
          url: j.hostedUrl,
          description: j.descriptionPlain,
          salary: null,
          posted_at: j.createdAt ? new Date(j.createdAt).toISOString() : null,
          raw: null,
        });
      }
    } catch { /* skip */ }
  }
  return jobs;
}

export async function ashby() {
  const jobs = [];
  for (const board of ASHBY_BOARDS) {
    try {
      const data = await getJSON(`https://api.ashbyhq.com/posting-api/job-board/${board}`);
      for (const j of data.jobs || []) {
        jobs.push({
          source: `ashby:${board}`,
          title: j.title,
          company: board,
          location: j.location || '',
          work_mode: j.isRemote ? 'remote' : null,
          url: j.jobUrl,
          description: j.descriptionPlain,
          salary: null,
          posted_at: j.publishedAt || null,
          raw: null,
        });
      }
    } catch { /* skip */ }
  }
  return jobs;
}

// Paid sources take the window; free ones are filtered by date afterwards.
export const SOURCES = {
  jsearch,
  linkedin,
  indeed,
  himalayas,
  jobicy,
  remotive,
  remoteok,
  weworkremotely,
  greenhouse,
  lever,
  ashby,
};

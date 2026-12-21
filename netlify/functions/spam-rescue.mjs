// Runs every 15 minutes (Netlify scheduled function):
//  1. Spam rescue: Netlify's spam filter sometimes flags real leads, which then never reach GoHighLevel.
//     Recent spam-flagged "free-audit" / "enquiry" submissions that look real (email domain accepts mail,
//     website exists, no spam links) are marked "not spam", which runs submission-created as normal.
//  2. Keep-alive: pings the website agent on Hugging Face so the free Space never goes to sleep
//     (it sleeps after 48 hours without visits, and then stops checking GHL).
// Needs NETLIFY_API_TOKEN (a Netlify access token for this site's team). AGENT_URL is optional.
import { promises as dns } from 'node:dns';

export const config = { schedule: '*/15 * * * *' };

const API = 'https://api.netlify.com/api/v1';
const SITE_ID = process.env.SITE_ID || '7c4e17a8-fc64-44d0-b97c-6f30952e33ca';
const AGENT = (process.env.AGENT_URL || 'https://alphasquareda2-alphasquared-website-check.hf.space').replace(/\/$/, '');
const FORMS = ['free-audit', 'enquiry'];
const MAX_AGE_MS = 3 * 24 * 3600 * 1000;
const MAX_PER_RUN = 10;
const EMAIL_RE = /^[^@\s]+@([^@\s]+\.[^@\s]+)$/;

async function nf(path, token, method = 'GET') {
  const res = await fetch(API + path, { method, headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Netlify ${method} ${path} -> ${res.status}`);
  return method === 'GET' ? res.json() : null;
}

async function resolves(host, mx) {
  try {
    const r = mx ? await dns.resolveMx(host) : await dns.lookup(host);
    return mx ? r.length > 0 : Boolean(r);
  } catch {
    return false;
  }
}

const links = (s) => (String(s || '').match(/https?:\/\/|www\./gi) || []).length;

// Returns a reason string if the submission looks like spam, or '' if it looks real.
export async function spamReason(form, d) {
  const m = EMAIL_RE.exec(String(d.email || '').trim().toLowerCase());
  if (!m) return 'invalid email';
  if (!(await resolves(m[1], true))) return 'email domain does not accept mail';
  const name = String(d.name || '');
  if (name.length > 80 || links(name)) return 'odd name';
  if (form === 'free-audit') {
    let host = '';
    try { host = new URL(/^https?:\/\//i.test(d.url || '') ? d.url : `https://${d.url}`).hostname; } catch {}
    if (!host || !host.includes('.') || !(await resolves(host, false))) return 'website does not exist';
  } else if (links(d.message) > 1 || links(d.company)) {
    return 'links in message';
  }
  return '';
}

async function rescueSpam(token) {
  const forms = (await nf(`/sites/${SITE_ID}/forms`, token)).filter((f) => FORMS.includes(f.name));
  let rescued = 0;
  for (const f of forms) {
    const spam = await nf(`/forms/${f.id}/submissions?state=spam&per_page=50`, token);
    for (const s of spam) {
      if (rescued >= MAX_PER_RUN || Date.now() - Date.parse(s.created_at) > MAX_AGE_MS) continue;
      const why = await spamReason(f.name, s.data || {});
      if (why) {
        console.log('kept as spam:', f.name, s.id, why);
        continue;
      }
      await nf(`/submissions/${s.id}/ham`, token, 'PUT');
      rescued += 1;
      console.log('rescued from spam:', f.name, s.id, s.data?.email);
    }
  }
  return rescued;
}

export default async () => {
  try {
    const res = await fetch(`${AGENT}/health`, { signal: AbortSignal.timeout(20000) });
    console.log('agent ping:', res.status);
  } catch (e) {
    console.log('agent ping failed:', e.message);
  }
  const token = process.env.NETLIFY_API_TOKEN;
  if (!token) {
    console.log('NETLIFY_API_TOKEN not set; spam rescue skipped');
    return new Response('ok');
  }
  try {
    console.log('spam rescue done:', await rescueSpam(token), 'rescued');
  } catch (e) {
    console.error('spam rescue failed:', e.message);
  }
  return new Response('ok');
};

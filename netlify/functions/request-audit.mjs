// Flow step 3 -> 4: the client clicked "Send me my full audit" in the offer email.
// GET /api/request-audit?c=<contactId>&s=<signature>
// Adds the tag "audit-requested", a note and a task in GoHighLevel, then shows a thank-you page.
// Later the Website agent will pick up the "audit-requested" tag automatically.
import crypto from 'node:crypto';

export const config = { path: '/api/request-audit' };

const BASE = 'https://services.leadconnectorhq.com';
const VERSION = '2021-07-28';

async function ghl(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, Version: VERSION, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = {};
  try { json = JSON.parse(text); } catch {}
  if (!res.ok) throw new Error(`GHL ${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return json;
}

const go = (req, path) => Response.redirect(new URL(path, req.url).toString(), 303);

export default async (req) => {
  const token = process.env.GHL_TOKEN;
  const q = new URL(req.url).searchParams;
  const c = q.get('c') || '';
  const s = q.get('s') || '';
  if (!token || !/^[A-Za-z0-9]{8,40}$/.test(c) || !/^[a-f0-9]{32}$/.test(s)) return go(req, '/audit-requested.html?e=1');

  const expected = crypto.createHmac('sha256', token).update(c).digest('hex').slice(0, 32);
  if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(s))) return go(req, '/audit-requested.html?e=1');

  try {
    const got = await ghl('GET', `/contacts/${c}`, null, token);
    const contact = got.contact || {};
    const already = (contact.tags || []).includes('audit-requested');
    if (!already) {
      await ghl('POST', `/contacts/${c}/tags`, { tags: ['audit-requested'] }, token);
      await ghl('POST', `/contacts/${c}/notes`, { body: `Requested the FULL website audit by clicking the email link.\nSite: ${contact.website || '-'}` }, token);
      const due = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      await ghl('POST', `/contacts/${c}/tasks`, {
        title: `Run full website audit: ${contact.website || contact.email || c}`,
        body: 'Client asked for the full audit. Run it and email the report within 24 hours (until the agent runs it automatically).',
        dueDate: due,
        completed: false,
      }, token);
      console.log('Audit requested:', c);
    } else {
      console.log('Audit already requested:', c);
    }
  } catch (e) {
    console.error('request-audit failed:', e.message);
  }
  return go(req, '/audit-requested.html');
};

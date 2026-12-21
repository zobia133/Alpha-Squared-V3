// Sends every verified Netlify form submission to GoHighLevel (GHL) as a contact.
// Netlify runs this automatically after a form is submitted ("submission-created" event);
// spam caught by Netlify never reaches it. Needs two environment variables in Netlify:
//   GHL_LOCATION_ID  - the sub-account's Location ID (Settings > Business Profile)
//   GHL_TOKEN        - a Private Integration token with contacts.write + contacts.readonly
// If they are missing, the form still works (Netlify keeps the submission and emails you);
// this function just logs and does nothing.

import crypto from 'node:crypto';

const BASE = 'https://services.leadconnectorhq.com';
// Public address of this site, used for the "Send me my full audit" link (Netlify sets URL).
const SITE = (process.env.URL || 'https://alphasquared2026.netlify.app').replace(/\/$/, '');

// Signed link so only the person we emailed can request the audit for their contact.
export function auditLink(contactId, secret) {
  const sig = crypto.createHmac('sha256', secret).update(contactId).digest('hex').slice(0, 32);
  return `${SITE}/api/request-audit?c=${encodeURIComponent(contactId)}&s=${sig}`;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function offerEmail(website, link) {
  const site = website ? esc(website.replace(/^https?:\/\//, '').replace(/\/$/, '')) : 'your website';
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1b2430;max-width:560px">
<p>Hello,</p>
<p>Thanks for checking <b>${site}</b> with Alpha Squared.</p>
<p>The quick check only looks at the surface. Our <b>full audit</b> goes deeper:</p>
<ul>
<li>how fast your site loads on a phone and on a computer</li>
<li>what Google sees when it looks at your site</li>
<li>whether visitors can easily call, book or contact you</li>
<li>a simple list of fixes, in plain English, and which ones we can fix for you</li>
</ul>
<p>It's free and takes one click:</p>
<p><a href="${link}" style="display:inline-block;background:#1c4eff;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px">Send me my full audit</a></p>
<p style="color:#5b6670;font-size:13px">Or copy this link: ${link}</p>
<p>Alpha Squared team<br>info@alphasquared.co</p>
</div>`;
}
const VERSION = '2021-07-28';

// form name -> tags added in GHL
const TAGS = {
  'free-audit': ['website-lead', 'quick-check'],
  'enquiry': ['website-lead', 'enquiry'],
};

const clean = (v, max = 500) => String(v ?? '').trim().slice(0, max);

function splitName(full) {
  const parts = clean(full, 120).split(/\s+/).filter(Boolean);
  return { firstName: parts[0] || '', lastName: parts.slice(1).join(' ') };
}

function normaliseUrl(u) {
  const s = clean(u, 300);
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}

async function ghl(path, body, token) {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Version: VERSION,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = {};
  try { json = JSON.parse(text); } catch {}
  if (!res.ok) throw new Error(`GHL ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return json;
}

export const handler = async (event) => {
  const token = process.env.GHL_TOKEN;
  const locationId = process.env.GHL_LOCATION_ID;
  let payload;
  try {
    payload = JSON.parse(event.body || '{}').payload || {};
  } catch {
    return { statusCode: 200, body: 'bad payload' };
  }
  const form = payload.form_name || payload.data?.['form-name'] || '';
  const d = payload.data || {};
  const tags = TAGS[form];
  if (!tags) return { statusCode: 200, body: `form ${form} not sent to GHL` };
  if (!token || !locationId) {
    console.log('GHL_TOKEN / GHL_LOCATION_ID not set; skipping GHL for', form);
    return { statusCode: 200, body: 'GHL not configured' };
  }
  const email = clean(d.email, 200).toLowerCase();
  if (!email) return { statusCode: 200, body: 'no email' };

  const { firstName, lastName } = splitName(d.name);
  const website = normaliseUrl(d.url);
  const contact = {
    locationId,
    email,
    source: form === 'free-audit' ? 'Website: free quick check' : 'Website: Let\'s talk form',
  };
  if (firstName) contact.firstName = firstName;
  if (lastName) contact.lastName = lastName;
  if (website) contact.website = website;
  if (d.company) contact.companyName = clean(d.company, 150);

  try {
    const up = await ghl('/contacts/upsert', contact, token);
    const id = up.contact?.id;
    if (!id) throw new Error('GHL did not return a contact id');
    // Tags are added separately so existing tags on a returning contact are kept.
    await ghl(`/contacts/${id}/tags`, { tags }, token);

    const lines = form === 'free-audit'
      ? [`Free quick check on the website`, `Site: ${website || '-'}`, `Quick check score: ${clean(d.score, 10) || 'not recorded'}`]
      : [`"Let's talk" form on the website`, `Company: ${clean(d.company, 150) || '-'}`, `Message: ${clean(d.message, 2000) || '-'}`];
    lines.push(`Page: ${clean(payload.site_url || '', 200)}`);
    await ghl(`/contacts/${id}/notes`, { body: lines.join('\n') }, token);

    // Flow step 3: GHL emails the full-audit offer with a one-click request link.
    if (form === 'free-audit') {
      try {
        await ghl('/conversations/messages', {
          type: 'Email',
          contactId: id,
          subject: 'Your free website check: want the full audit?',
          html: offerEmail(website, auditLink(id, token)),
        }, token);
        console.log('Offer email sent:', id);
      } catch (e) {
        console.error('Offer email failed (check the token has conversations/message.write):', e.message);
      }
    }

    console.log('Sent to GHL:', form, id, up.new ? '(new contact)' : '(existing contact)');
    return { statusCode: 200, body: 'ok' };
  } catch (err) {
    // Never fail the visitor: Netlify already saved the submission and emailed you.
    console.error('GHL sync failed:', err.message);
    return { statusCode: 200, body: 'GHL error logged' };
  }
};

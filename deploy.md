# Deploy

## Live

| | |
|---|---|
| **Production** | https://alphasquared-2026.netlify.app |
| Trucking page | https://alphasquared-2026.netlify.app/trucking |
| Driveaway product site | https://alphasquared-2026.netlify.app/driveaway |
| Netlify project | https://app.netlify.com/projects/alphasquared-2026 |
| Repo (private) | https://github.com/rizwanwalayat/alphasquared-2026 |

Netlify team: **Alpha Squared**. This is a **staging/preview URL** — nothing is
pointed at alphasquared.ca yet.

## Redeploy

```bash
cd "/Users/mac/Documents/Alpha Squared/Portfolio/Latest/alphasquared-2026"
netlify deploy --prod --dir=.
```

**Bump the asset version first** or returning visitors get stale CSS/JS against
new HTML:

```bash
perl -pi -e 's/\?v=[0-9a-z]+/?v=YYYYMMDDx/g' index.html trucking.html index-trucking-b.html
```

## Push

```bash
git add -A && git commit -m "..." && git push
```

The repo is **not** wired to Netlify for auto-deploy — deploys are manual CLI
pushes of the directory. To switch to git-triggered builds, link the repo in the
Netlify UI (build command empty, publish directory `.`).

## Share previews and canonical address

Every page's `canonical`, `og:url`, `og:image` and JSON-LD point at
**https://alphasquared.ca**, and the share image is `assets/og-share.jpg`. Until
DNS for alphasquared.ca points at this site, those previews will not load. After
it does, refresh the cached previews:
[Facebook/WhatsApp debugger](https://developers.facebook.com/tools/debug/),
[LinkedIn Post Inspector](https://www.linkedin.com/post-inspector/), and request
indexing in Google Search Console.

Case pages come from `buildcases.py`, which emits the same tags, but the
generated pages have since been hand-edited (contact form, image folder case,
asset versions). Diff before regenerating.

## Before pointing a real domain at this

See the open-items table in `HANDOFF.md`. The blocking ones:

1. **Client logos** — most names in the marquee are not Alpha Squared clients.
   Read the warning in `HANDOFF.md` before building a logo wall.
2. **Product domain** for the Driveaway site — currently served as a path on the
   same host, which is a staging convenience, not the plan. §13 of the market
   research is explicit that it gets its own domain.
3. **Contact endpoint** — still `mailto:`.
4. **Industry statistics** on the trucking pages need re-verification against
   primary sources.

## Temporary address (decided 11 Dec 2026)

alphasquared.ca is not being switched yet. The canonical, share (og/twitter) and
structured-data links on every page, plus `SITE` in buildcases.py, now point to
**https://alphasquared2026.netlify.app**. The footer link to alphasquared.ca is unchanged.
When the domain moves to this site, find-and-replace
`https://alphasquared2026.netlify.app` → `https://alphasquared.ca` in the same files.
Backup of the files before this change: ../website-backup-before-netlify-urls-*.zip

## Forms → GoHighLevel (added 14 Dec 2026)

`netlify/functions/submission-created.mjs` runs automatically after every verified
form submission and creates/updates the contact in GoHighLevel:

| Form | GHL tags | Note added to the contact |
|---|---|---|
| `free-audit` (free website check) | `website-lead`, `quick-check` | site + quick-check score |
| `enquiry` ("Let's talk") | `website-lead`, `enquiry` | company + message |

Needs two Netlify environment variables (Site configuration › Environment variables):
`GHL_LOCATION_ID` and `GHL_TOKEN` (GHL Private Integration token with
`contacts.readonly` + `contacts.write`). Without them the forms still work and Netlify
still emails you; the function just skips GHL. Errors show in Netlify › Logs › Functions.

## Flow step 3: full audit offer email (added 14 Dec 2026)

- After a `free-audit` submission, `submission-created.mjs` also sends the client an email
  **through GoHighLevel** (Conversations API) with a "Send me my full audit" button.
  Needs the GHL token permission `conversations/message.write` (Edit Conversation Messages).
- The button opens `/api/request-audit` (`netlify/functions/request-audit.mjs`). The link is signed
  with the GHL token, so it only works for that contact. It adds the tag `audit-requested`, a note
  and a GHL task "Run full website audit" (due in 24 h), then shows `audit-requested.html`.
  Clicking twice does nothing extra.
- Form thank-you text changed to "Check your email: we've sent you a link to get your full audit."
- Later the Website agent will run automatically on the `audit-requested` tag (flow step 4).

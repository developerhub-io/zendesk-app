# DeveloperHub Docs for Zendesk

A Zendesk Support sidebar app that searches your published DeveloperHub
documentation from inside a ticket and inserts a link to the matching page into
the agent's reply.

Agents stop hunting through docs in another tab and pasting URLs by hand. Links
point at the exact heading that matched, so customers land on the answer rather
than the top of a long page.

**Installing it?** See [SETUP.md](SETUP.md). This file is for developers working
on the app itself.

## How it works

```
Agent types in the sidebar
        |
        v
client.request(..., secure: true)
        |
        v
Zendesk proxy  ──  substitutes {{setting.api_key}} server-side
        |
        v
GET https://api.developerhub.io/api/v1/search
        |     X-Api-Key: <the real key>
        v
hits[]  ──>  normaliseHits()  ──>  rendered list
                                        |
                                        v
                          client.invoke('comment.appendHtml', ...)
```

The API key is a **secure setting**. The app's JavaScript only ever contains the
literal string `{{setting.api_key}}`; Zendesk's proxy swaps in the real value on
the way out. The key never reaches the browser and cannot be read from developer
tools.

Two manifest details make that work, and both are easy to break:

* `domainWhitelist` must list `api.developerhub.io`. Secure settings are only
  substituted for whitelisted domains.
* The `api_key` parameter declares `"scopes": ["header"]`. Without it, Zendesk
  would allow the value to be interpolated into a URL or request body, where a
  third party could log it in plain text. It is only ever sent as the
  `X-Api-Key` header.

## Layout

| Path | Purpose |
| --- | --- |
| `manifest.json` | App metadata, `ticket_sidebar` location, settings, domain whitelist |
| `translations/en.json` | Every user-visible label and help string |
| `assets/iframe.html` | Sidebar markup |
| `assets/app.js` | ZAF glue: settings, requests, rendering, insertion |
| `assets/search.js` | Pure helpers (URL building, formatting, error copy) |
| `assets/app.css` | Styling, dependency free |
| `assets/logo.png` | 320x320, shown in Zendesk admin |
| `assets/logo-small.png` | 128x128, transparent |
| `assets/icon_ticket_sidebar.svg` | Sidebar icon, rendered at 18x18 |
| `assets/screenshot-*.png` | 1024x768 listing screenshots |
| `tests/search.test.js` | 27 tests, `node --test`, no dependencies |

The search helpers are deliberately free of ZAF and DOM references so they run
under Node. They export via `module.exports` when required and attach to
`window.DHSearch` in the browser.

## Development

```bash
npm install                 # only needed for zcli
npm test                    # 27 unit tests, no network, no credentials
npm run start               # serve locally at http://localhost:4567
npm run package             # writes the zip, then validates
npm run validate            # validates an existing package
```

Only some of this needs credentials. `apps:validate` and `apps:package` both
call Zendesk's **server-side** validation endpoint, so they fail at that step
when unauthenticated. `apps:package` writes the zip *before* making that call,
so an unauthenticated `npm run package` still leaves a usable but **unvalidated**
zip in `tmp/`. Uploading through Admin Center validates it server-side anyway.

To exercise the app against a real Zendesk instance, run `npm run start` and open
a ticket with `?zcli_apps=true` appended to the URL. Zendesk then loads the
sidebar from your machine instead of the installed package. Settings come from
`zcli.apps.config.json`, which is gitignored; create it with the API key you want
to test against.

One catch: **secure settings are not substituted when serving locally**, so
`{{setting.api_key}}` reaches the API verbatim and search returns 401. The full
path can only be exercised against an uploaded app.

## Authenticating zcli

**Do not use `zcli login -i`.** It asks for an API token, and Zendesk is retiring
those: new accounts already cannot create them, no account can create them after
2026-10-27, and every remaining token is deactivated on 2027-04-30. Anything
built on `login -i` has a hard expiry date.

zcli checks `ZENDESK_OAUTH_TOKEN` ahead of every other credential and sends it as
a bearer token, so OAuth works today with no changes to the tool.

One-time setup in Admin Center under **Apps and integrations > APIs > OAuth
clients**: add a client with redirect URL `https://localhost` and keep the
identifier and secret. Then:

```bash
tools/oauth-token.sh <subdomain> <client_id> <client_secret>
export ZENDESK_SUBDOMAIN=...
export ZENDESK_OAUTH_TOKEN=...
```

The script walks the authorization code flow **with PKCE** and prints the export
lines. It stores nothing. Run it in a real terminal, since it prompts for the
authorization code.

PKCE is not optional here. Zendesk removed the implicit and password grants for
Support in February 2025 and replaced them with authorization code plus PKCE, so
a bare code request is rejected with `invalid_request`. If you still get that
error, the next thing to check is that the client's registered redirect URLs
contain your `redirect_uri` exactly.

Access tokens are short-lived, so expect to re-run the script per session.

## Packaging and release

```bash
npm run package             # produces tmp/app-<timestamp>.zip
```

Bump `version` in `manifest.json` for every release. `.zcliignore` keeps
development files out of the package; the shipped zip is the app assets, the
manifest, and the translations, and nothing else.

## The API this depends on

`GET https://api.developerhub.io/api/v1/search`, authenticated with an
`X-Api-Key` header. The key is bound to a single project, must carry the search
permission, and the project's plan must include API search.

Query parameters used: `query`, `version_slug` (optional; omitting it searches
every published version), `hits` (capped at 20 by the server), `highlight`.

Response fields consumed:

```jsonc
{
  "host": "https://acme.developerhub.io",   // scheme included, basepath excluded
  "basepath": "docs",                        // may be ""
  "hits": [{
    "title": "Refresh tokens",               // the heading that matched
    "page": "Authentication",
    "section": "Guides",
    "version": "v2",
    "sectionType": "doc",                    // or "ref"
    "path": "v2/guides/auth#refresh-tokens", // version-prefixed, may carry a fragment
    "content": "...",
    "highlighted": {
      "content": { "value": "... <span class=\"search-highlight\">token</span> ..." }
    }
  }]
}
```

A page URL is `host` + `basepath` + `path`. That split is the likeliest part of
the contract to drift, so it is isolated in `buildDocUrl` and pinned by tests.

## Deliberate design decisions

**No build step, no framework.** The app is a handful of static files. A bundler
or a component library would cost more maintenance than it returns for a search
box and a list.

**Append, not insert at cursor.** ZAF v2 offers `comment.appendText`,
`comment.appendHtml`, and `comment.appendMarkdown`. All three append to the end
of the reply; there is no supported cursor-position insert. So the flow is "write
the reply, then add links", which SETUP.md states plainly rather than leaving
agents to discover it.

**Bare anchors.** `comment.appendHtml` runs its input through Zendesk's HTML
sanitiser, which strips most attributes and CSS. `formatLink` emits a plain
`<a href>`, because anything more would be silently discarded.

**Snippets are escaped, then one tag is restored.** Documentation content is
customer controlled and passes through `innerHTML`, so `buildSnippet` escapes
everything and converts only the search engine's own highlight wrapper into a
`<mark>`. Closing tags are balanced against opening ones, so a crafted wrapper
that the opener rule refuses cannot leave an orphan tag behind.

**Stale responses are discarded.** Each search increments a request counter, and
responses whose id no longer matches are dropped, so a slow early query cannot
overwrite a newer one's results. The same counter is bumped on `app.willDestroy`,
alongside clearing the debounce timer, so nothing fires into a torn-down iframe
when an agent closes the ticket tab.

## Known gaps

* **One project per installation.** The key binds an installation to a single
  project. `singleInstall` is deliberately absent so a customer can install the
  app once per project, but each installation is its own sidebar panel rather
  than one panel searching everything.
* **Keyword search only.** Results are pages to link to, not generated answers.
* **No usage analytics.** There is no signal on which pages agents link most,
  which would be useful for spotting documentation gaps.
* **English only.** `translations/` contains `en.json` alone.

'use strict';

const test = require('node:test');
const assert = require('node:assert');
const dh = require('../assets/search.js');

/**
 * Sample shaped exactly like a real /api/v1/search response: `host` carries the
 * scheme and no basepath, `basepath` is separate and often empty, and `path` is
 * already version-prefixed.
 */
function response(overrides) {
  return Object.assign(
    {
      host: 'https://acme.developerhub.io',
      basepath: '',
      hits: []
    },
    overrides
  );
}

test('buildDocUrl joins host and path when there is no basepath', () => {
  const url = dh.buildDocUrl(response(), { path: 'v2/getting-started/install' });
  assert.strictEqual(url, 'https://acme.developerhub.io/v2/getting-started/install');
});

test('buildDocUrl inserts the basepath when the project has one', () => {
  const url = dh.buildDocUrl(response({ basepath: 'docs' }), {
    path: 'v2/getting-started/install'
  });
  assert.strictEqual(url, 'https://acme.developerhub.io/docs/v2/getting-started/install');
});

test('buildDocUrl preserves a heading fragment', () => {
  const url = dh.buildDocUrl(response(), { path: 'v2/guides/auth#refresh-tokens' });
  assert.strictEqual(url, 'https://acme.developerhub.io/v2/guides/auth#refresh-tokens');
});

test('buildDocUrl tolerates stray slashes on either side of the join', () => {
  const url = dh.buildDocUrl(response({ host: 'https://acme.developerhub.io/', basepath: '/docs/' }), {
    path: '/v2/install'
  });
  assert.strictEqual(url, 'https://acme.developerhub.io/docs/v2/install');
});

test('buildDocUrl returns empty string when the host is missing', () => {
  assert.strictEqual(dh.buildDocUrl({ hits: [] }, { path: 'v2/install' }), '');
});

test('normaliseHits drops hits that cannot resolve to a URL', () => {
  const results = dh.normaliseHits({
    hits: [{ title: 'Orphan', path: 'v2/install' }]
  });
  assert.deepStrictEqual(results, []);
});

test('buildBreadcrumb omits the page when it duplicates the matched title', () => {
  const crumb = dh.buildBreadcrumb({
    title: 'Installation',
    page: 'Installation',
    section: 'Getting started'
  });
  assert.strictEqual(crumb, 'Getting started');
});

test('buildBreadcrumb keeps section and page when they differ', () => {
  const crumb = dh.buildBreadcrumb({
    title: 'Refresh tokens',
    page: 'Authentication',
    section: 'Guides'
  });
  assert.strictEqual(crumb, 'Guides › Authentication');
});

/**
 * Verbatim shape of a real /api/v1/search hit: the engine wraps matched terms
 * in <span class="search-highlight">, not <em>. Assuming <em> is what shipped
 * first, and the spans rendered as visible literal text in the sidebar.
 */
test('buildSnippet converts the API search-highlight span into a mark', () => {
  const snippet = dh.buildSnippet({
    highlighted: {
      content: {
        value:
          'You can personalise your <span class="search-highlight">API</span> references.',
        matchLevel: 'full'
      }
    }
  });
  assert.strictEqual(snippet, 'You can personalise your <mark>API</mark> references.');
});

test('buildSnippet handles several highlights in one snippet', () => {
  const snippet = dh.buildSnippet({
    highlighted: {
      content: {
        value:
          'Usage <span class="search-highlight">Password</span> | leak the <span class="search-highlight">password</span>.'
      }
    }
  });
  assert.strictEqual(snippet, 'Usage <mark>Password</mark> | leak the <mark>password</mark>.');
});

test('buildSnippet leaves any other markup inert', () => {
  const snippet = dh.buildSnippet({
    highlighted: {
      content: {
        value:
          '<span class="search-highlight">ok</span> <script>alert(1)</script> <img src=x onerror=y>'
      }
    }
  });
  assert.strictEqual(
    snippet,
    '<mark>ok</mark> &lt;script&gt;alert(1)&lt;/script&gt; &lt;img src=x onerror=y&gt;'
  );
});

test('buildSnippet refuses a crafted span carrying extra attributes', () => {
  const snippet = dh.buildSnippet({
    content: '<span class="search-highlight" style="font-size:99px">huge</span>'
  });
  // Nothing is converted, and crucially no orphan </mark> is left behind either.
  assert.strictEqual(snippet.match(/<[^>]*>/g), null, 'no live tags at all');
  assert.ok(snippet.includes('&lt;span'), 'the span stays inert escaped text');
});

test('buildSnippet emits only mark tags, whatever the content contains', () => {
  const snippet = dh.buildSnippet({
    highlighted: {
      content: {
        value:
          '<span class="search-highlight">a</span></span><b>x</b><span onclick="e()">y</span>'
      }
    }
  });
  const tags = snippet.match(/<[^>]*>/g) || [];
  assert.deepStrictEqual([...new Set(tags)].sort(), ['</mark>', '<mark>']);
});

test('buildSnippet also treats em as a highlight', () => {
  assert.strictEqual(dh.buildSnippet({ content: 'Use <em>curl</em>' }), 'Use <mark>curl</mark>');
});

test('buildSnippet falls back to raw content and collapses whitespace', () => {
  const snippet = dh.buildSnippet({ content: 'line one\n\n   line two' });
  assert.strictEqual(snippet, 'line one line two');
});

test('formatLink builds a sanitiser-safe anchor for the rich format', () => {
  const link = dh.formatLink('rich', 'Reset a password', 'https://acme.developerhub.io/v2/reset');
  assert.strictEqual(link.action, 'comment.appendHtml');
  assert.strictEqual(
    link.value,
    '<a href="https://acme.developerhub.io/v2/reset">Reset a password</a>'
  );
});

test('formatLink escapes a title containing markup', () => {
  const link = dh.formatLink('rich', 'A <b>bold</b> page', 'https://acme.developerhub.io/x');
  assert.ok(!link.value.includes('<b>'));
  assert.ok(link.value.includes('&lt;b&gt;bold&lt;/b&gt;'));
});

test('formatLink escapes square brackets in markdown titles', () => {
  const link = dh.formatLink('markdown', 'Errors [400]', 'https://acme.developerhub.io/errors');
  assert.strictEqual(link.action, 'comment.appendMarkdown');
  assert.strictEqual(link.value, '[Errors \\[400\\]](https://acme.developerhub.io/errors)');
});

test('formatLink emits the bare URL for the plain format', () => {
  const link = dh.formatLink('url', 'Anything', 'https://acme.developerhub.io/x');
  assert.deepStrictEqual(link, { action: 'comment.appendText', value: 'https://acme.developerhub.io/x' });
});

test('formatLink falls back to the URL when a hit has no usable title', () => {
  const link = dh.formatLink('markdown', '   ', 'https://acme.developerhub.io/x');
  assert.strictEqual(link.value, '[https://acme.developerhub.io/x](https://acme.developerhub.io/x)');
});

test('buildSearchQuery omits version_slug when blank so all versions are searched', () => {
  const query = dh.buildSearchQuery('reset password', '', 20);
  assert.strictEqual(query, 'query=reset%20password&hits=20&highlight=true');
});

test('buildSearchQuery includes version_slug when set', () => {
  const query = dh.buildSearchQuery('auth', 'latest', 20);
  assert.strictEqual(query, 'query=auth&version_slug=latest&hits=20&highlight=true');
});

test('buildSearchQuery clamps hits to the API maximum of 20', () => {
  assert.ok(dh.buildSearchQuery('x', '', 500).includes('hits=20'));
  assert.ok(dh.buildSearchQuery('x', '', 0).includes('hits=20'));
});

test('describeError explains an auth failure in terms of the fix', () => {
  const message = dh.describeError(401, null);
  assert.match(message, /API key/i);
  assert.match(message, /Query the search API/);
});

test('describeError calls out plan gating separately from auth', () => {
  const message = dh.describeError(400, { message: 'Your plan does not allow this' });
  assert.match(message, /plan/i);
});

test('describeError surfaces rate limiting', () => {
  assert.match(dh.describeError(429, null), /Too many searches/);
});

test('describeError falls back to the API message when there is one', () => {
  assert.strictEqual(dh.describeError(400, { message: 'query is required' }), 'query is required');
});

/**
 * Pure helpers for the DeveloperHub Zendesk app.
 *
 * Everything in here is free of ZAF and DOM dependencies so it can be unit
 * tested under `node --test` (see the suite in tests/). The ZAF glue lives in
 * the app module and calls into this one.
 *
 * The shape this module consumes is the response of
 * `GET https://api.developerhub.io/api/v1/search`, which looks like:
 *
 *   {
 *     "hits": [{ title, page, section, version, path, content, highlighted }],
 *     "host": "https://acme.developerhub.io",   // scheme included, no basepath
 *     "basepath": "docs",                       // may be ""
 *     "nbHits": 12
 *   }
 *
 * `path` is already version-prefixed and may carry a `#fragment`, so a page URL
 * is just host + basepath + path.
 */
(function (root) {
  'use strict';

  /** Zendesk caps a single search response at 20 hits, so never ask for more. */
  var MAX_HITS = 20;

  function trimSlashes(value) {
    return String(value == null ? '' : value).replace(/^\/+|\/+$/g, '');
  }

  /**
   * Join the response-level host/basepath with a hit's path into an absolute
   * documentation URL.
   */
  function buildDocUrl(response, hit) {
    var host = String((response && response.host) || '').replace(/\/+$/, '');
    if (!host) {
      return '';
    }
    var segments = [trimSlashes(response && response.basepath), trimSlashes(hit && hit.path)];
    var suffix = segments.filter(Boolean).join('/');
    return suffix ? host + '/' + suffix : host;
  }

  /**
   * A hit's `title` is the heading that matched, `page` the page it sits on and
   * `section` the containing doc/reference section. When the match is the top of
   * the page the API already collapses title into the page name, so showing both
   * would read as "Installation / Installation" - de-duplicate that.
   */
  function buildBreadcrumb(hit) {
    var parts = [hit && hit.section, hit && hit.page].filter(function (part) {
      return part && String(part).trim() !== '';
    });
    var unique = [];
    parts.forEach(function (part) {
      if (unique.indexOf(part) === -1 && part !== (hit && hit.title)) {
        unique.push(part);
      }
    });
    return unique.join(' › ');
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Build the snippet shown under a result.
   *
   * `highlighted` mirrors the search engine's `_snippetResult`, which wraps
   * matched terms in `<span class="search-highlight">`. Everything is escaped
   * first and then only that one known wrapper is turned back into a <mark>, so
   * doc content can never inject markup into the sidebar: an attribute, a
   * <script>, or any other tag stays inert escaped text.
   *
   * <em> is mapped to <mark> as well. Nothing emits it today, but it is the
   * conventional highlight tag and costs one branch to tolerate.
   */
  function buildSnippet(hit) {
    var raw = '';
    var highlighted = hit && hit.highlighted;
    if (highlighted) {
      if (typeof highlighted === 'string') {
        raw = highlighted;
      } else if (highlighted.content && typeof highlighted.content.value === 'string') {
        raw = highlighted.content.value;
      } else if (typeof highlighted.value === 'string') {
        raw = highlighted.value;
      }
    }
    if (!raw) {
      raw = (hit && hit.content) || '';
    }
    var collapsed = String(raw).replace(/\s+/g, ' ').trim();
    // Balance the conversion: a </span> only becomes </mark> if an opener was
    // actually converted, so a crafted span the opener rule rightly refused
    // cannot leave a stray closing tag behind.
    var open = 0;
    return escapeHtml(collapsed)
      .replace(/&lt;span class=(?:&quot;|&#39;)search-highlight(?:&quot;|&#39;)&gt;/g, function () {
        open++;
        return '<mark>';
      })
      .replace(/&lt;\/span&gt;/g, function (escaped) {
        if (open === 0) {
          return escaped;
        }
        open--;
        return '</mark>';
      })
      .replace(/&lt;(\/?)em&gt;/g, '<$1mark>');
  }

  /**
   * Flatten a raw API response into the view model the sidebar renders.
   * Hits without a resolvable URL are dropped rather than rendered as dead
   * entries an agent could insert into a reply.
   */
  function normaliseHits(response) {
    var hits = (response && response.hits) || [];
    return hits
      .map(function (hit) {
        return {
          title: (hit && hit.title) || (hit && hit.page) || 'Untitled',
          breadcrumb: buildBreadcrumb(hit),
          version: (hit && hit.version) || '',
          sectionType: (hit && hit.sectionType) || '',
          snippetHtml: buildSnippet(hit),
          url: buildDocUrl(response, hit)
        };
      })
      .filter(function (result) {
        return result.url !== '';
      });
  }

  /**
   * Map a link format to the ZAF invoke that writes it into the comment editor.
   *
   * `comment.appendHtml` runs the value through Zendesk's sanitiser, which keeps
   * a plain anchor but strips styling - so the anchor is deliberately bare.
   */
  function formatLink(format, title, url) {
    var safeTitle = String(title == null ? '' : title).trim() || url;
    if (format === 'url') {
      return { action: 'comment.appendText', value: url };
    }
    if (format === 'markdown') {
      return {
        action: 'comment.appendMarkdown',
        value: '[' + safeTitle.replace(/([\[\]])/g, '\\$1') + '](' + url + ')'
      };
    }
    return {
      action: 'comment.appendHtml',
      value: '<a href="' + escapeHtml(url) + '">' + escapeHtml(safeTitle) + '</a>'
    };
  }

  /**
   * Build the query string for the search endpoint. A blank version slug is
   * omitted entirely, which tells the API to search every published version.
   */
  function buildSearchQuery(query, versionSlug, hits) {
    var params = ['query=' + encodeURIComponent(String(query == null ? '' : query).trim())];
    var slug = String(versionSlug == null ? '' : versionSlug).trim();
    if (slug) {
      params.push('version_slug=' + encodeURIComponent(slug));
    }
    var count = Math.max(1, Math.min(MAX_HITS, parseInt(hits, 10) || MAX_HITS));
    params.push('hits=' + count);
    params.push('highlight=true');
    return params.join('&');
  }

  /**
   * Turn a failed request into something an agent can act on. The API answers
   * with a JSON `message` for most failures; these cases are called out by hand
   * because each has a different fix and "Search failed" would hide it.
   */
  function describeError(status, body) {
    var apiMessage = body && (body.message || body.error);
    if (status === 401 || status === 403) {
      return 'DeveloperHub rejected the API key. Check that the key in the app settings is valid, has not been revoked, and has the "Query the search API" permission.';
    }
    if (status === 402 || (apiMessage && /plan/i.test(String(apiMessage)))) {
      return 'The search API is not available on this project’s plan. Contact DeveloperHub to enable it.';
    }
    if (status === 429) {
      return 'Too many searches in a short time. Wait a moment and try again.';
    }
    if (status === 0) {
      return 'Could not reach DeveloperHub. Check your connection and try again.';
    }
    if (apiMessage) {
      return String(apiMessage);
    }
    return 'Search failed (HTTP ' + status + '). Try again, or contact your administrator if it keeps happening.';
  }

  var api = {
    MAX_HITS: MAX_HITS,
    buildDocUrl: buildDocUrl,
    buildBreadcrumb: buildBreadcrumb,
    buildSnippet: buildSnippet,
    normaliseHits: normaliseHits,
    formatLink: formatLink,
    buildSearchQuery: buildSearchQuery,
    describeError: describeError,
    escapeHtml: escapeHtml
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.DHSearch = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);

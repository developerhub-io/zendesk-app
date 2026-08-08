/**
 * ZAF glue for the DeveloperHub Docs ticket sidebar app.
 *
 * Responsibilities kept here (everything else lives in the search helpers):
 *   - talking to ZAF: settings, resize, comment insertion, toasts
 *   - calling the DeveloperHub search API through the Zendesk proxy
 *   - rendering and event wiring
 *
 * The API key is a secure setting: it is referenced only as the literal
 * `{{setting.api_key}}` placeholder below, and Zendesk substitutes the real
 * value server-side when proxying the request. It never reaches this script,
 * so it cannot be read out of dev tools.
 */
(function () {
  'use strict';

  var SEARCH_ENDPOINT = 'https://api.developerhub.io/api/v1/search';
  var DEBOUNCE_MS = 350;
  var MIN_QUERY_LENGTH = 2;
  var MAX_HEIGHT_PX = 700;

  var client = window.ZAFClient.init();
  var settings = {};

  var els = {};
  var debounceTimer = null;
  var activeRequestId = 0;
  var lastResults = [];

  function $(id) {
    return document.getElementById(id);
  }

  /**
   * Grow the iframe to fit its content. Zendesk gives the sidebar a fixed
   * height until asked otherwise, so without this the results list is clipped.
   */
  function resize() {
    var height = Math.min(document.body.scrollHeight + 8, MAX_HEIGHT_PX);
    client.invoke('resize', { width: '100%', height: height });
  }

  function setState(name) {
    ['results', 'empty', 'error', 'loading', 'hint'].forEach(function (state) {
      els[state].hidden = state !== name;
    });
    resize();
  }

  function showError(message) {
    els.error.textContent = message;
    setState('error');
  }

  function render(results) {
    lastResults = results;
    els.results.innerHTML = '';

    results.forEach(function (result, index) {
      var item = document.createElement('li');
      item.className = 'result';

      var link = document.createElement('a');
      link.className = 'result-title';
      link.href = result.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = result.title;
      item.appendChild(link);

      var meta = [result.breadcrumb, result.version].filter(Boolean).join(' · ');
      if (meta) {
        var metaEl = document.createElement('p');
        metaEl.className = 'result-meta';
        metaEl.textContent = meta;
        item.appendChild(metaEl);
      }

      if (result.snippetHtml) {
        var snippet = document.createElement('p');
        snippet.className = 'result-snippet';
        // Built by buildSnippet(), which escapes everything and then re-allows
        // only <mark>, so doc content cannot inject markup here.
        snippet.innerHTML = result.snippetHtml;
        item.appendChild(snippet);
      }

      var insert = document.createElement('button');
      insert.className = 'result-insert';
      insert.type = 'button';
      insert.dataset.index = String(index);
      insert.textContent = 'Insert link';
      item.appendChild(insert);

      els.results.appendChild(item);
    });

    setState('results');
  }

  function search(query) {
    var trimmed = query.trim();
    if (trimmed.length < MIN_QUERY_LENGTH) {
      setState('hint');
      return;
    }

    var requestId = ++activeRequestId;
    setState('loading');

    client
      .request({
        url: SEARCH_ENDPOINT + '?' + window.DHSearch.buildSearchQuery(trimmed, settings.version_slug),
        type: 'GET',
        dataType: 'json',
        cors: false,
        secure: true,
        headers: { 'X-Api-Key': '{{setting.api_key}}' }
      })
      .then(function (response) {
        // A slower earlier request must not overwrite a newer one's results.
        if (requestId !== activeRequestId) {
          return;
        }
        var results = window.DHSearch.normaliseHits(response);
        if (!results.length) {
          setState('empty');
          return;
        }
        render(results);
      })
      .catch(function (failure) {
        if (requestId !== activeRequestId) {
          return;
        }
        var status = (failure && failure.status) || 0;
        var body = (failure && failure.responseJSON) || null;
        if (!body && failure && typeof failure.responseText === 'string') {
          try {
            body = JSON.parse(failure.responseText);
          } catch (ignored) {
            body = null;
          }
        }
        showError(window.DHSearch.describeError(status, body));
      });
  }

  function insertLink(index) {
    var result = lastResults[index];
    if (!result) {
      return;
    }
    var link = window.DHSearch.formatLink(settings.link_format, result.title, result.url);
    client
      .invoke(link.action, link.value)
      .then(function () {
        client.invoke('notify', 'Link added to your reply.');
      })
      .catch(function () {
        client.invoke(
          'notify',
          'Could not add the link. Open a reply on this ticket, then try again.',
          'error'
        );
      });
  }

  function bindEvents() {
    els.input.addEventListener('input', function (event) {
      window.clearTimeout(debounceTimer);
      var value = event.target.value;
      debounceTimer = window.setTimeout(function () {
        search(value);
      }, DEBOUNCE_MS);
    });

    els.input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        window.clearTimeout(debounceTimer);
        search(event.target.value);
      }
    });

    // Delegated so re-rendering the list never leaves stale listeners behind.
    els.results.addEventListener('click', function (event) {
      var button = event.target.closest('.result-insert');
      if (button) {
        insertLink(parseInt(button.dataset.index, 10));
      }
    });
  }

  client.on('app.registered', function (data) {
    settings = (data && data.metadata && data.metadata.settings) || {};

    els = {
      input: $('query'),
      results: $('results'),
      empty: $('empty'),
      error: $('error'),
      loading: $('loading'),
      hint: $('hint')
    };

    bindEvents();
    setState('hint');
    els.input.focus();
  });

  // ZAF destroys the app when the agent closes the ticket tab. A debounce timer
  // outliving that would fire search() into a torn-down iframe, and an in-flight
  // response would try to render into detached nodes. Cancel both: clearing the
  // timer stops the former, and bumping the request id makes any late response
  // fail its own staleness check and return without touching the DOM.
  client.on('app.willDestroy', function () {
    window.clearTimeout(debounceTimer);
    activeRequestId++;
  });
})();

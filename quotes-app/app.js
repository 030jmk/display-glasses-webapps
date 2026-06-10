(function() {
  'use strict';

  var CONFIG = {
    appName: 'Random Quotes',
    storageKey: 'mdg_quotes',
    quotesUrl: 'quotes.json',
  };

  var state = {
    quotes: [],
    lastIndex: -1,
    currentScreen: 'home',
    screenHistory: [],
  };

  var screens = {};

  function collectScreens() {
    document.querySelectorAll('.screen').forEach(function(s) {
      if (s.id) screens[s.id] = s;
    });
  }

  function focusFirst(container) {
    var el = container.querySelector('.focusable:not([disabled]):not(.hidden)');
    if (el) el.focus();
  }

  function moveFocus(direction) {
    var container = screens[state.currentScreen];
    if (!container) return;

    var focusables = Array.from(
      container.querySelectorAll('.focusable:not([disabled]):not(.hidden)')
    );
    if (focusables.length === 0) return;

    var current = document.activeElement;
    var idx = focusables.indexOf(current);

    if (idx === -1) {
      focusFirst(container);
      return;
    }

    var nextIdx;
    if (direction === 'up' || direction === 'left') {
      nextIdx = idx > 0 ? idx - 1 : focusables.length - 1;
    } else {
      nextIdx = idx < focusables.length - 1 ? idx + 1 : 0;
    }
    focusables[nextIdx].focus();
    focusables[nextIdx].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function setLoading(show) {
    var loading = document.getElementById('loading');
    var panel = document.getElementById('quote-panel');
    if (loading) loading.classList.toggle('hidden', !show);
    if (panel && show) panel.classList.add('hidden');
  }

  function setError(show, message) {
    var error = document.getElementById('error');
    if (!error) return;
    error.classList.toggle('hidden', !show);
    if (message) {
      var msg = error.querySelector('.error-message');
      if (msg) msg.textContent = message;
    }
  }

  function showQuotePanel() {
    document.getElementById('loading').classList.add('hidden');
    document.getElementById('error').classList.add('hidden');
    document.getElementById('quote-panel').classList.remove('hidden');
  }

  function pickRandomIndex() {
    if (state.quotes.length === 0) return -1;
    if (state.quotes.length === 1) return 0;

    var index;
    do {
      index = Math.floor(Math.random() * state.quotes.length);
    } while (index === state.lastIndex);

    return index;
  }

  function displayQuote(index) {
    var quote = state.quotes[index];
    if (!quote) return;

    state.lastIndex = index;
    document.getElementById('quote-text').textContent = quote.text;
    document.getElementById('quote-author').textContent = quote.author;
    showQuotePanel();
  }

  function showRandomQuote() {
    if (state.quotes.length === 0) return;
    displayQuote(pickRandomIndex());
  }

  function loadQuotes() {
    setLoading(true);
    setError(false);

    return fetch(CONFIG.quotesUrl)
      .then(function(res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function(data) {
        if (!Array.isArray(data) || data.length === 0) {
          throw new Error('No quotes found');
        }
        state.quotes = data.filter(function(q) {
          return q && typeof q.text === 'string' && typeof q.author === 'string';
        });
        if (state.quotes.length === 0) {
          throw new Error('No valid quotes in file');
        }
        setLoading(false);
        showRandomQuote();
      })
      .catch(function(err) {
        setLoading(false);
        setError(true, err.message || 'Could not load quotes');
      });
  }

  function handleAction(action) {
    switch (action) {
      case 'new-quote':
        showRandomQuote();
        break;
      case 'retry':
        loadQuotes();
        break;
    }
  }

  function setupEvents() {
    document.addEventListener('click', function(e) {
      var actionEl = e.target.closest('[data-action]');
      if (actionEl) handleAction(actionEl.dataset.action);
    });

    document.addEventListener('keydown', function(e) {
      switch (e.key) {
        case 'ArrowUp':
        case 'ArrowDown':
        case 'ArrowLeft':
        case 'ArrowRight':
          moveFocus(e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? 'up' : 'down');
          e.preventDefault();
          break;
        case 'Enter':
          if (document.activeElement &&
              document.activeElement.classList.contains('focusable')) {
            document.activeElement.click();
          }
          e.preventDefault();
          break;
      }
    });
  }

  function init() {
    collectScreens();
    setupEvents();
    loadQuotes().then(function() {
      focusFirst(screens.home);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

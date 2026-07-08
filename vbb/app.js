(function() {
  'use strict';

  var CONFIG = {
    storageKey: 'mdg_vbb',
    apiBase: 'https://v6.vbb.transport.rest',
    nearbyCount: 5,
    departureCount: 10,
    cacheDuration: 60 * 1000,
    defaultLocation: {
      latitude: 52.5219,
      longitude: 13.4132,
      label: 'Alexanderplatz (demo)',
    },
  };

  var state = {
    currentScreen: 'stations',
    screenHistory: [],
    latitude: null,
    longitude: null,
    gpsLive: false,
    stations: [],
    selectedStation: null,
    departures: [],
    cache: {},
  };

  var screens = {};
  var gpsWatchId = null;

  function collectScreens() {
    document.querySelectorAll('.screen').forEach(function(s) {
      if (s.id) screens[s.id] = s;
    });
  }

  function navigateTo(screenId, options) {
    options = options || {};
    var addToHistory = options.addToHistory !== false;

    if (addToHistory && state.currentScreen) {
      state.screenHistory.push(state.currentScreen);
    }

    Object.values(screens).forEach(function(s) { s.classList.add('hidden'); });
    if (screens[screenId]) {
      screens[screenId].classList.remove('hidden');
      state.currentScreen = screenId;
      onScreenEnter(screenId);
      focusFirst(screens[screenId]);
    }
  }

  function navigateBack() {
    if (state.screenHistory.length > 0) {
      navigateTo(state.screenHistory.pop(), { addToHistory: false });
    }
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

    var idx = focusables.indexOf(document.activeElement);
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

  function showToast(message) {
    var toast = document.getElementById('toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      toast.className = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('visible');
    setTimeout(function() { toast.classList.remove('visible'); }, 2200);
  }

  function apiGet(url, options) {
    options = options || {};
    var cacheKey = options.cacheKey || url;
    var cacheDuration = options.cacheDuration || CONFIG.cacheDuration;

    if (!options.noCache && state.cache[cacheKey]) {
      var cached = state.cache[cacheKey];
      if (Date.now() - cached.timestamp < cacheDuration) {
        return Promise.resolve(cached.data);
      }
    }

    return fetch(url)
      .then(function(res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function(data) {
        state.cache[cacheKey] = { data: data, timestamp: Date.now() };
        return data;
      });
  }

  function shortStopName(name) {
    if (!name) return 'Unknown';
    return name.replace(/\s*\(Berlin\)\s*/g, '').trim();
  }

  function formatDistance(meters) {
    if (meters === null || meters === undefined) return '';
    if (meters < 1000) return meters + ' m';
    return (meters / 1000).toFixed(1) + ' km';
  }

  function formatTime(iso) {
    if (!iso) return '--:--';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '--:--';
    var h = String(d.getHours()).padStart(2, '0');
    var m = String(d.getMinutes()).padStart(2, '0');
    return h + ':' + m;
  }

  function formatDelay(seconds) {
    if (seconds === null || seconds === undefined || seconds === 0) {
      return { text: 'On time', className: 'badge-ontime' };
    }
    if (seconds > 0) {
      var mins = Math.round(seconds / 60);
      if (mins < 1) return { text: '+' + seconds + 's', className: 'badge-delay' };
      return { text: '+' + mins + ' min', className: 'badge-delay' };
    }
    var earlySecs = Math.abs(seconds);
    if (earlySecs < 60) {
      return { text: earlySecs + 's early', className: 'badge-early' };
    }
    return { text: '-' + Math.round(earlySecs / 60) + ' min', className: 'badge-early' };
  }

  function updateLocationLabel() {
    var label = document.getElementById('location-label');
    if (!label) return;

    if (state.gpsLive && state.latitude !== null) {
      label.textContent = state.latitude.toFixed(4) + ', ' + state.longitude.toFixed(4);
    } else {
      label.textContent = CONFIG.defaultLocation.label;
    }
  }

  function setStationsLoading(loading) {
    document.getElementById('loading').classList.toggle('hidden', !loading);
    if (loading) {
      document.getElementById('stations-content').classList.add('hidden');
      document.getElementById('error').classList.add('hidden');
    }
  }

  function setStationsError(message) {
    setStationsLoading(false);
    document.getElementById('stations-content').classList.add('hidden');
    var errorEl = document.getElementById('error');
    errorEl.classList.remove('hidden');
    var msg = errorEl.querySelector('.error-message');
    if (msg) msg.textContent = message || 'Something went wrong';
  }

  function setDeparturesLoading(loading) {
    document.getElementById('dep-loading').classList.toggle('hidden', !loading);
    if (loading) {
      document.getElementById('departures-content').classList.add('hidden');
      document.getElementById('dep-error').classList.add('hidden');
    }
  }

  function setDeparturesError(message) {
    setDeparturesLoading(false);
    document.getElementById('departures-content').classList.add('hidden');
    var errorEl = document.getElementById('dep-error');
    errorEl.classList.remove('hidden');
    var msg = errorEl.querySelector('.error-message');
    if (msg) msg.textContent = message || 'Could not load departures';
  }

  function getCoords() {
    return {
      latitude: state.latitude !== null ? state.latitude : CONFIG.defaultLocation.latitude,
      longitude: state.longitude !== null ? state.longitude : CONFIG.defaultLocation.longitude,
    };
  }

  function loadNearbyStations() {
    var coords = getCoords();
    updateLocationLabel();
    setStationsLoading(true);

    var url = CONFIG.apiBase + '/locations/nearby' +
      '?latitude=' + coords.latitude +
      '&longitude=' + coords.longitude +
      '&results=' + CONFIG.nearbyCount +
      '&stops=true&poi=false&pretty=false';

    return apiGet(url, { cacheKey: 'nearby-' + coords.latitude + ',' + coords.longitude })
      .then(function(stations) {
        if (!Array.isArray(stations) || stations.length === 0) {
          throw new Error('No stops found nearby');
        }
        state.stations = stations;
        renderStations();
        setStationsLoading(false);
        document.getElementById('stations-content').classList.remove('hidden');
      })
      .catch(function(err) {
        setStationsError(err.message || 'Failed to load nearby stops');
      });
  }

  function renderStations() {
    var container = document.getElementById('station-list');
    if (!container) return;
    container.innerHTML = '';

    state.stations.forEach(function(station) {
      var btn = document.createElement('button');
      btn.className = 'list-item focusable';
      btn.type = 'button';
      btn.dataset.action = 'select-station';
      btn.dataset.stationId = station.id;

      var content = document.createElement('div');
      content.className = 'list-item-content';

      var title = document.createElement('div');
      title.className = 'list-item-title';
      title.textContent = shortStopName(station.name);

      var meta = document.createElement('div');
      meta.className = 'list-item-meta';
      meta.textContent = formatDistance(station.distance);

      content.appendChild(title);
      content.appendChild(meta);

      var arrow = document.createElement('span');
      arrow.className = 'list-item-meta';
      arrow.textContent = '\u2192';

      btn.appendChild(content);
      btn.appendChild(arrow);
      container.appendChild(btn);
    });
  }

  function selectStation(stationId) {
    var station = state.stations.find(function(s) { return s.id === stationId; });
    if (!station) return;

    state.selectedStation = station;
    try {
      localStorage.setItem(CONFIG.storageKey, JSON.stringify({ lastStopId: station.id }));
    } catch (e) {}

    navigateTo('departures');
  }

  function loadDepartures() {
    if (!state.selectedStation) return;

    var stopName = document.getElementById('stop-name');
    if (stopName) stopName.textContent = shortStopName(state.selectedStation.name);

    setDeparturesLoading(true);

    var url = CONFIG.apiBase + '/stops/' + encodeURIComponent(state.selectedStation.id) +
      '/departures?results=' + CONFIG.departureCount + '&pretty=false';

    return apiGet(url, {
      cacheKey: 'dep-' + state.selectedStation.id,
      cacheDuration: 30 * 1000,
      noCache: false,
    })
      .then(function(data) {
        var deps = data.departures || data;
        if (!Array.isArray(deps) || deps.length === 0) {
          throw new Error('No departures found');
        }
        state.departures = deps;
        renderDepartures();
        setDeparturesLoading(false);
        document.getElementById('departures-content').classList.remove('hidden');
      })
      .catch(function(err) {
        setDeparturesError(err.message || 'Could not load departures');
      });
  }

  function renderDepartures() {
    var container = document.getElementById('departure-list');
    if (!container) return;
    container.innerHTML = '';

    state.departures.forEach(function(dep) {
      var row = document.createElement('div');
      row.className = 'list-item';
      row.setAttribute('tabindex', '-1');

      var line = dep.line || {};
      var lineBadge = document.createElement('div');
      lineBadge.className = 'line-badge';
      lineBadge.textContent = line.name || line.productName || '?';
      if (line.color && line.color.bg) {
        lineBadge.style.backgroundColor = line.color.bg;
        if (line.color.fg) lineBadge.style.color = line.color.fg;
      } else {
        lineBadge.style.backgroundColor = '#333';
      }

      var content = document.createElement('div');
      content.className = 'list-item-content';

      var direction = document.createElement('div');
      direction.className = 'dep-direction';
      direction.textContent = dep.direction || (dep.destination && dep.destination.name) || 'Unknown';

      var platform = document.createElement('div');
      platform.className = 'dep-platform';
      if (dep.platform) {
        platform.textContent = 'Platform ' + dep.platform;
      }

      content.appendChild(direction);
      if (dep.platform) content.appendChild(platform);

      var time = document.createElement('div');
      time.className = 'dep-time';
      time.textContent = formatTime(dep.when || dep.plannedWhen);

      var delay = formatDelay(dep.delay);
      var delayBadge = document.createElement('span');
      delayBadge.className = 'list-item-badge ' + delay.className;
      delayBadge.textContent = delay.text;

      row.appendChild(lineBadge);
      row.appendChild(content);
      row.appendChild(time);
      row.appendChild(delayBadge);
      container.appendChild(row);
    });
  }

  function applyPosition(position) {
    state.latitude = position.coords.latitude;
    state.longitude = position.coords.longitude;
    state.gpsLive = true;
    updateLocationLabel();
  }

  function applyGpsFallback() {
    state.latitude = CONFIG.defaultLocation.latitude;
    state.longitude = CONFIG.defaultLocation.longitude;
    state.gpsLive = false;
    updateLocationLabel();
    showToast('Using demo location');
  }

  function stopLocationWatch() {
    if (gpsWatchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchId);
      gpsWatchId = null;
    }
  }

  function startLocationWatch(onReady) {
    if (!navigator.geolocation) {
      applyGpsFallback();
      if (onReady) onReady();
      return;
    }

    stopLocationWatch();

    navigator.geolocation.getCurrentPosition(
      function(position) {
        applyPosition(position);
        if (onReady) onReady();
      },
      function() {
        applyGpsFallback();
        if (onReady) onReady();
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
    );

    gpsWatchId = navigator.geolocation.watchPosition(
      applyPosition,
      function() {},
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
    );
  }

  function handleAction(action, element) {
    switch (action) {
      case 'back':
        navigateBack();
        break;
      case 'refresh':
        state.cache = {};
        startLocationWatch(function() {
          loadNearbyStations();
        });
        break;
      case 'refresh-departures':
        state.cache = {};
        loadDepartures();
        break;
      case 'select-station':
        if (element && element.dataset.stationId) {
          selectStation(element.dataset.stationId);
        }
        break;
      default:
        break;
    }
  }

  function onScreenEnter(screenId) {
    switch (screenId) {
      case 'stations':
        loadNearbyStations();
        break;
      case 'departures':
        loadDepartures();
        break;
      default:
        break;
    }
  }

  function setupEvents() {
    document.addEventListener('click', function(e) {
      var el = e.target.closest('[data-action]');
      if (el) handleAction(el.dataset.action, el);
    });

    document.addEventListener('keydown', function(e) {
      switch (e.key) {
        case 'ArrowUp':
        case 'ArrowDown':
          moveFocus(e.key === 'ArrowUp' ? 'up' : 'down');
          e.preventDefault();
          break;
        case 'ArrowLeft':
        case 'ArrowRight':
          moveFocus(e.key === 'ArrowLeft' ? 'left' : 'right');
          e.preventDefault();
          break;
        case 'Enter':
          if (document.activeElement &&
              document.activeElement.classList.contains('focusable')) {
            document.activeElement.click();
          }
          e.preventDefault();
          break;
        case 'Escape':
          navigateBack();
          e.preventDefault();
          break;
      }
    });

    document.addEventListener('visibilitychange', function() {
      if (document.hidden) {
        stopLocationWatch();
      } else {
        startLocationWatch();
      }
    });
  }

  function init() {
    collectScreens();
    setupEvents();
    updateLocationLabel();

    startLocationWatch(function() {
      navigateTo('stations', { addToHistory: false });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

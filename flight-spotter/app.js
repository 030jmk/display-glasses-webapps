(function() {
  'use strict';

  var CONFIG = {
    appName: 'Flight Spotter',
    storageKey: 'mdg_flight_spotter',
    demoUrl: 'demo-flights.json',
    // Set this to your Cloudflare Worker URL after deploy (see README.md).
    proxyUrl: 'https://flight-spotter-api.yc5tpn2ry6.workers.dev',
    api: {
      radiusNm: 50,
      cacheDuration: 15000,
    },
    defaultLocation: {
      name: 'Frankfurt am Main',
      latitude: 50.1109,
      longitude: 8.6821,
      altitudeM: 100,
    },
    fov: {
      horizontal: 18,
      vertical: 14,
    },
    demoDefaultView: {
      heading: 14,
      elevation: 34,
    },
  };

  var state = {
    currentScreen: 'home',
    screenHistory: [],
    aircraft: [],
    dataSource: 'demo',
    location: null,
    orientation: { alpha: null, beta: null, gamma: null },
    sensorsActive: false,
    selectedAircraftIndex: -1,
    cache: {},
    lastMatch: null,
  };

  var screens = {};
  var orientationHandler = null;
  var refreshTimer = null;

  function collectScreens() {
    document.querySelectorAll('.screen').forEach(function(s) {
      if (s.id) screens[s.id] = s;
    });
  }

  function navigateTo(screenId, options) {
    options = options || {};
    if (options.addToHistory !== false && state.currentScreen) {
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
    setTimeout(function() { toast.classList.remove('visible'); }, 2500);
  }

  function getLocation() {
    return state.location || CONFIG.defaultLocation;
  }

  function toRad(deg) { return deg * Math.PI / 180; }
  function toDeg(rad) { return rad * 180 / Math.PI; }

  function distanceKm(lat1, lon1, lat2, lon2) {
    var R = 6371;
    var dLat = toRad(lat2 - lat1);
    var dLon = toRad(lon2 - lon1);
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function bearingTo(lat1, lon1, lat2, lon2) {
    var dLon = toRad(lon2 - lon1);
    var lat1r = toRad(lat1);
    var lat2r = toRad(lat2);
    var y = Math.sin(dLon) * Math.cos(lat2r);
    var x = Math.cos(lat1r) * Math.sin(lat2r) -
      Math.sin(lat1r) * Math.cos(lat2r) * Math.cos(dLon);
    return (toDeg(Math.atan2(y, x)) + 360) % 360;
  }

  function elevationTo(lat1, lon1, alt1m, lat2, lon2, alt2m) {
    var distM = distanceKm(lat1, lon1, lat2, lon2) * 1000;
    if (distM < 10) return 90;
    return toDeg(Math.atan2(alt2m - alt1m, distM));
  }

  function angleDiff(a, b) {
    var d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
  }

  function getViewDirection() {
    if (!state.sensorsActive && state.dataSource === 'demo') {
      return {
        heading: CONFIG.demoDefaultView.heading,
        elevation: CONFIG.demoDefaultView.elevation,
      };
    }

    var heading = state.orientation.alpha;
    if (heading === null || isNaN(heading)) heading = 0;
    var beta = state.orientation.beta;
    if (beta === null || isNaN(beta)) beta = 90;
    var elevation = 90 - beta;
    elevation = Math.max(-5, Math.min(85, elevation));
    return { heading: heading, elevation: elevation };
  }

  function formatRoute(origin, destination) {
    if (origin && destination) return origin + ' \u2192 ' + destination;
    if (origin) return 'From ' + origin;
    if (destination) return 'To ' + destination;
    return 'Route unknown';
  }

  function formatFlightMeta(aircraft) {
    var parts = [];
    if (aircraft.airline) parts.push(aircraft.airline);
    if (aircraft.registration) parts.push(aircraft.registration);
    return parts.length ? parts.join(' \u00B7 ') : 'Placeholder flight data';
  }

  function formatStatus(aircraft) {
    if (aircraft.status) return aircraft.status;
    if (aircraft.verticalRateFpm > 300) return 'Climb';
    if (aircraft.verticalRateFpm < -300) return 'Descent';
    return 'Cruise';
  }

  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text || '---';
  }

  function populateFlightCard(prefix, aircraft, distKm, offsetText) {
    setText(prefix + '-callsign', aircraft.callsign);
    setText(prefix + '-route', formatRoute(aircraft.origin, aircraft.destination));
    if (prefix === 'match') {
      setText('match-airline', formatFlightMeta(aircraft));
      setText('match-offset', offsetText ? 'Aligned ' + offsetText : '---');
      setText('match-altitude', formatAltitude(aircraft.altitudeM));
      setText('match-distance', formatDistance(distKm));
      setText('match-type', aircraft.aircraftType || 'Unknown');
      setText('match-status', formatStatus(aircraft));
    }
  }

  function formatAltitude(meters) {
    if (meters === null || meters === undefined || isNaN(meters)) return '---';
    var ft = Math.round(meters * 3.28084 / 100) * 100;
    return ft.toLocaleString() + ' ft';
  }

  function formatDistance(km) {
    if (km < 1) return Math.round(km * 1000) + ' m';
    return km.toFixed(1) + ' km';
  }

  function formatOffset(hDiff, vDiff, bearing, viewHeading) {
    var turn = bearing - viewHeading;
    if (turn > 180) turn -= 360;
    if (turn < -180) turn += 360;

    var hText;
    if (Math.abs(turn) < 2) hText = 'center';
    else if (turn > 0) hText = Math.round(Math.abs(turn)) + '\u00B0 right';
    else hText = Math.round(Math.abs(turn)) + '\u00B0 left';

    var vText;
    if (Math.abs(vDiff) < 2) vText = 'level';
    else if (vDiff > 0) vText = Math.round(vDiff) + '\u00B0 up';
    else vText = Math.round(Math.abs(vDiff)) + '\u00B0 down';

    return hText + ' \u00B7 ' + vText;
  }

  function analyzeAircraft(aircraft) {
    var loc = getLocation();
    var view = getViewDirection();
    var userAlt = loc.altitudeM || 100;

    var bearing = bearingTo(loc.latitude, loc.longitude, aircraft.latitude, aircraft.longitude);
    var elevation = elevationTo(
      loc.latitude, loc.longitude, userAlt,
      aircraft.latitude, aircraft.longitude, aircraft.altitudeM || 0
    );
    var hDiff = angleDiff(bearing, view.heading);
    var vDiff = elevation - view.elevation;
    var distKm = distanceKm(loc.latitude, loc.longitude, aircraft.latitude, aircraft.longitude);
    var inView = hDiff <= CONFIG.fov.horizontal && vDiff <= CONFIG.fov.vertical &&
      vDiff >= -CONFIG.fov.vertical;
    var score = hDiff + Math.abs(vDiff);

    return {
      aircraft: aircraft,
      bearing: bearing,
      elevation: elevation,
      hDiff: hDiff,
      vDiff: vDiff,
      distKm: distKm,
      inView: inView,
      score: score,
      offsetText: formatOffset(hDiff, vDiff, bearing, view.heading),
    };
  }

  function rankAircraft() {
    return state.aircraft
      .map(analyzeAircraft)
      .sort(function(a, b) { return a.score - b.score; });
  }

  function findBestInView(ranked) {
    for (var i = 0; i < ranked.length; i++) {
      if (ranked[i].inView) return ranked[i];
    }
    return null;
  }

  function setLoading(show) {
    var loading = document.getElementById('loading');
    var panel = document.getElementById('spotter-panel');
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

  function showPanel() {
    document.getElementById('loading').classList.add('hidden');
    document.getElementById('error').classList.add('hidden');
    document.getElementById('spotter-panel').classList.remove('hidden');
  }

  function normalizeAircraftList(data) {
    if (!data || !Array.isArray(data.aircraft)) return [];
    return data.aircraft.filter(function(ac) {
      return ac && typeof ac.latitude === 'number' && typeof ac.longitude === 'number';
    }).map(function(ac) {
      return {
        callsign: (ac.callsign || ac.flight || 'UNKNOWN').trim(),
        icao: ac.icao || ac.hex || '',
        registration: ac.registration || '',
        airline: ac.airline || '',
        aircraftType: ac.aircraftType || ac.type || '',
        origin: ac.origin || '',
        destination: ac.destination || '',
        status: ac.status || '',
        latitude: ac.latitude,
        longitude: ac.longitude,
        altitudeM: ac.altitudeM != null ? ac.altitudeM : ac.alt_baro || ac.alt_geom || 0,
        groundSpeedKts: ac.groundSpeedKts != null ? ac.groundSpeedKts : ac.gs || 0,
        heading: ac.heading != null ? ac.heading : ac.track || 0,
        verticalRateFpm: ac.verticalRateFpm || 0,
      };
    });
  }

  function fetchDemoFlights() {
    return fetch(CONFIG.demoUrl)
      .then(function(res) {
        if (!res.ok) throw new Error('Demo data unavailable');
        return res.json();
      })
      .then(function(data) {
        state.dataSource = 'demo';
        return normalizeAircraftList(data);
      });
  }

  function fetchLiveFlights() {
    if (!CONFIG.proxyUrl) return Promise.reject(new Error('No proxy configured'));

    var loc = getLocation();
    var url = CONFIG.proxyUrl +
      (CONFIG.proxyUrl.indexOf('?') >= 0 ? '&' : '?') +
      'lat=' + loc.latitude +
      '&lon=' + loc.longitude +
      '&radius=' + CONFIG.api.radiusNm;

    var cacheKey = url;
    if (state.cache[cacheKey] && Date.now() - state.cache[cacheKey].timestamp < CONFIG.api.cacheDuration) {
      state.dataSource = 'live';
      return Promise.resolve(normalizeAircraftList(state.cache[cacheKey].data));
    }

    return fetch(url)
      .then(function(res) {
        if (!res.ok) throw new Error('Proxy returned HTTP ' + res.status);
        return res.json();
      })
      .then(function(data) {
        state.cache[cacheKey] = { data: data, timestamp: Date.now() };
        state.dataSource = 'live';
        return normalizeAircraftList(data);
      });
  }

  function loadFlights() {
    setLoading(true);
    setError(false);

    var loader = CONFIG.proxyUrl ? fetchLiveFlights().catch(function() {
      return fetchDemoFlights();
    }) : fetchDemoFlights();

    return loader
      .then(function(aircraft) {
        state.aircraft = aircraft;
        setLoading(false);
        showPanel();
        updateModeLabel();
        updateDisplay();
      })
      .catch(function(err) {
        setLoading(false);
        setError(true, err.message || 'Could not load flight data');
      });
  }

  function updateModeLabel() {
    var label = document.getElementById('mode-label');
    if (label) {
      label.textContent = state.dataSource === 'live' ? 'Live' : 'Demo';
    }
  }

  function updateSensorChips() {
    var loc = getLocation();
    var locChip = document.getElementById('location-chip');
    var headingChip = document.getElementById('heading-chip');
    var sensorChip = document.getElementById('sensor-chip');

    if (locChip) {
      locChip.textContent = loc.name || 'GPS';
      locChip.classList.toggle('active', !!state.location);
    }
    if (headingChip) {
      var view = getViewDirection();
      var suffix = state.sensorsActive ? '' : ' (demo)';
      headingChip.textContent = Math.round(view.heading) + '\u00B0 / ' + Math.round(view.elevation) + '\u00B0 up' + suffix;
      headingChip.classList.toggle('active', state.sensorsActive);
    }
    if (sensorChip) {
      sensorChip.textContent = state.sensorsActive ? 'Sensors on' : 'Sensors off';
      sensorChip.classList.toggle('active', state.sensorsActive);
    }
  }

  function updateDisplay() {
    if (state.aircraft.length === 0) {
      document.getElementById('in-view').classList.add('hidden');
      document.getElementById('no-view').classList.remove('hidden');
      document.getElementById('no-view-hint').textContent = 'No aircraft data in range.';
      updateSensorChips();
      return;
    }

    var ranked = rankAircraft();
    var match = findBestInView(ranked);
    state.lastMatch = match;

    var inViewEl = document.getElementById('in-view');
    var noViewEl = document.getElementById('no-view');

    if (match) {
      inViewEl.classList.remove('hidden');
      noViewEl.classList.add('hidden');
      populateFlightCard('match', match.aircraft, match.distKm, match.offsetText);
    } else {
      inViewEl.classList.add('hidden');
      noViewEl.classList.remove('hidden');
      var nearest = ranked[0];
      var hint = nearest
        ? 'Nearest: ' + nearest.aircraft.callsign + ' (' + formatRoute(nearest.aircraft.origin, nearest.aircraft.destination) + ')'
        : 'Start sensors and point at the sky.';
      if (!state.sensorsActive && state.dataSource === 'demo') {
        hint = 'Demo mode: showing placeholder flights around Frankfurt.';
      }
      document.getElementById('no-view-hint').textContent = hint;
    }

    updateSensorChips();
  }

  function renderNearbyList() {
    var list = document.getElementById('nearby-list');
    var count = document.getElementById('nearby-count');
    if (!list) return;

    var ranked = rankAircraft();
    if (count) count.textContent = ranked.length + ' flights';

    list.innerHTML = '';
    ranked.forEach(function(item, index) {
      var btn = document.createElement('button');
      btn.className = 'list-item focusable' + (item.inView ? ' selected' : '');
      btn.dataset.action = 'view-flight';
      btn.dataset.flightIndex = String(index);
      btn.innerHTML =
        '<span class="list-item-icon">&#9992;</span>' +
        '<div class="list-item-content">' +
          '<div class="list-item-title">' + item.aircraft.callsign + '</div>' +
          '<div class="list-item-meta">' +
            formatRoute(item.aircraft.origin, item.aircraft.destination) +
          '</div>' +
          '<div class="list-item-meta">' +
            formatAltitude(item.aircraft.altitudeM) + ' \u00B7 ' + formatDistance(item.distKm) +
          '</div>' +
        '</div>' +
        '<span class="list-item-badge">' + item.offsetText + '</span>' +
        (item.inView ? '<span class="badge badge-info">In view</span>' : '');
      list.appendChild(btn);
    });
  }

  function renderFlightDetail(rankedIndex) {
    var ranked = rankAircraft();
    var item = ranked[rankedIndex];
    if (!item) return;

    state.selectedAircraftIndex = rankedIndex;
    var ac = item.aircraft;
    setText('detail-callsign', ac.callsign);
    setText('detail-route', formatRoute(ac.origin, ac.destination));
    setText('detail-heading', formatFlightMeta(ac));
    setText('detail-airline', ac.airline || 'Unknown');
    setText('detail-registration', ac.registration || (ac.icao ? ac.icao.toUpperCase() : '---'));
    setText('detail-altitude', formatAltitude(ac.altitudeM));
    setText('detail-distance', formatDistance(item.distKm));
    setText('detail-speed', Math.round(ac.groundSpeedKts) + ' kts');
    setText('detail-track', Math.round(ac.heading) + '\u00B0');
    setText('detail-type', ac.aircraftType || 'Unknown');
    setText('detail-status', formatStatus(ac));
    setText('detail-offset', item.offsetText);
  }

  function onOrientation(e) {
    state.orientation.alpha = e.alpha;
    state.orientation.beta = e.beta;
    state.orientation.gamma = e.gamma;
    if (state.currentScreen === 'home') updateDisplay();
  }

  async function startSensors() {
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        var perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== 'granted') {
          showToast('Orientation permission denied');
          return;
        }
      } catch (err) {
        showToast('Orientation unavailable');
        return;
      }
    }

    if (!orientationHandler) {
      orientationHandler = onOrientation.bind(null);
    }
    window.addEventListener('deviceorientation', onOrientation);
    state.sensorsActive = true;
    showToast('Sensors started');
    updateDisplay();
  }

  function stopSensors() {
    window.removeEventListener('deviceorientation', onOrientation);
    state.sensorsActive = false;
    showToast('Sensors stopped');
    updateDisplay();
  }

  function toggleSensors() {
    if (state.sensorsActive) stopSensors();
    else startSensors();
  }

  function requestGps() {
    if (!navigator.geolocation) return;

    navigator.geolocation.getCurrentPosition(
      function(pos) {
        state.location = {
          name: 'My Location',
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          altitudeM: pos.coords.altitude || 100,
        };
        state.cache = {};
        updateSensorChips();
        loadFlights();
      },
      function() {
        showToast('Using default location');
      },
      { timeout: 15000, maximumAge: 60000 }
    );
  }

  function handleAction(action, element) {
    switch (action) {
      case 'back':
        navigateBack();
        break;
      case 'refresh':
        state.cache = {};
        loadFlights();
        break;
      case 'retry':
        loadFlights();
        break;
      case 'nearby':
        navigateTo('nearby');
        break;
      case 'toggle-sensors':
        toggleSensors();
        break;
      case 'view-flight':
        renderFlightDetail(parseInt(element.dataset.flightIndex, 10));
        navigateTo('detail');
        break;
      default:
        break;
    }
  }

  function onScreenEnter(screenId) {
    switch (screenId) {
      case 'home':
        updateDisplay();
        break;
      case 'nearby':
        renderNearbyList();
        break;
      case 'detail':
        if (state.selectedAircraftIndex >= 0) {
          renderFlightDetail(state.selectedAircraftIndex);
        }
        break;
    }
  }

  function setupEvents() {
    document.addEventListener('click', function(e) {
      var actionEl = e.target.closest('[data-action]');
      if (actionEl) handleAction(actionEl.dataset.action, actionEl);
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
        case 'Escape':
          navigateBack();
          e.preventDefault();
          break;
      }
    });
  }

  function init() {
    collectScreens();
    setupEvents();
    requestGps();
    loadFlights().then(function() {
      navigateTo('home', { addToHistory: false });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

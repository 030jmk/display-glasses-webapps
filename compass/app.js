(function() {
  'use strict';

  var CONFIG = {
    storageKey: 'mdg_compass',
    pxPerDegree: 5,
    demoStepDeg: 5,
    fovDegrees: 120,
    tapeRangeStart: -360,
    tapeRangeEnd: 720,
    defaultLocation: {
      latitude: 50.1109,
      longitude: 8.6821,
      accuracy: null,
    },
  };

  var CARDINALS = [
    { deg: 0, label: 'N', cardinal: true, north: true },
    { deg: 45, label: 'NE', cardinal: true },
    { deg: 90, label: 'E', cardinal: true },
    { deg: 135, label: 'SE', cardinal: true },
    { deg: 180, label: 'S', cardinal: true },
    { deg: 225, label: 'SW', cardinal: true },
    { deg: 270, label: 'W', cardinal: true },
    { deg: 315, label: 'NW', cardinal: true },
  ];

  var state = {
    heading: 0,
    elevation: 0,
    sensorsActive: false,
    demoMode: true,
    location: null,
    gpsLive: false,
    gpsPending: false,
  };

  var tapeBuilt = false;
  var gpsWatchId = null;
  var sensorGraceTimer = null;

  function normalizeHeading(deg) {
    var h = deg % 360;
    return h < 0 ? h + 360 : h;
  }

  function headingToCardinal(deg) {
    var labels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    var idx = Math.round(normalizeHeading(deg) / 45) % 8;
    return labels[idx];
  }

  function getLocation() {
    return state.location || CONFIG.defaultLocation;
  }

  function formatLat(lat) {
    var hemi = lat >= 0 ? 'N' : 'S';
    return Math.abs(lat).toFixed(4) + '\u00B0 ' + hemi;
  }

  function formatLon(lon) {
    var hemi = lon >= 0 ? 'E' : 'W';
    return Math.abs(lon).toFixed(4) + '\u00B0 ' + hemi;
  }

  function formatAccuracy(meters) {
    if (meters === null || meters === undefined || isNaN(meters)) return 'Demo';
    return '\u00B1' + Math.round(meters) + ' m';
  }

  function updateGpsChips() {
    var loc = getLocation();
    var latChip = document.getElementById('lat-chip');
    var lonChip = document.getElementById('lon-chip');
    var gpsChip = document.getElementById('gps-chip');

    if (latChip) {
      latChip.textContent = formatLat(loc.latitude);
      latChip.className = 'hud-chip coord gps-live' + (state.gpsLive ? ' active' : '');
    }
    if (lonChip) {
      lonChip.textContent = formatLon(loc.longitude);
      lonChip.className = 'hud-chip coord gps-live' + (state.gpsLive ? ' active' : '');
    }
    if (gpsChip) {
      if (state.gpsPending) {
        gpsChip.textContent = 'GPS...';
      } else if (state.gpsLive) {
        gpsChip.textContent = formatAccuracy(loc.accuracy);
      } else {
        gpsChip.textContent = 'Demo GPS';
      }
      gpsChip.className = 'hud-chip gps-live' + (state.gpsLive ? ' active' : '');
    }
  }

  function applyPosition(position) {
    state.location = {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy: position.coords.accuracy,
    };
    state.gpsLive = true;
    state.gpsPending = false;
    updateGpsChips();
  }

  function applyGpsFallback() {
    state.location = {
      latitude: CONFIG.defaultLocation.latitude,
      longitude: CONFIG.defaultLocation.longitude,
      accuracy: null,
    };
    state.gpsLive = false;
    state.gpsPending = false;
    updateGpsChips();
  }

  function onGpsError() {
    applyGpsFallback();
    showToast('Using demo coordinates');
  }

  function stopLocationWatch() {
    if (gpsWatchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchId);
      gpsWatchId = null;
    }
  }

  function startLocationWatch() {
    if (!navigator.geolocation) {
      applyGpsFallback();
      return;
    }

    stopLocationWatch();
    state.gpsPending = true;
    updateGpsChips();

    gpsWatchId = navigator.geolocation.watchPosition(
      applyPosition,
      onGpsError,
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
    );
  }

  function degreeToTapeX(deg) {
    return (deg - CONFIG.tapeRangeStart) * CONFIG.pxPerDegree;
  }

  function buildTape() {
    if (tapeBuilt) return;
    var tape = document.getElementById('compass-tape');
    if (!tape) return;

    var px = CONFIG.pxPerDegree;
    var start = CONFIG.tapeRangeStart;
    var end = CONFIG.tapeRangeEnd;
    var width = (end - start) * px;
    tape.style.width = width + 'px';

    for (var d = start; d <= end; d++) {
      if (d % 5 !== 0) continue;

      var x = degreeToTapeX(d);
      var displayDeg = normalizeHeading(d);

      var tick = document.createElement('div');
      tick.className = 'tape-tick';
      if (displayDeg % 15 === 0) tick.classList.add('major');
      else if (displayDeg % 10 === 0) tick.classList.add('minor');
      else tick.classList.add('micro');
      tick.style.left = x + 'px';
      tape.appendChild(tick);

      if (displayDeg % 15 === 0) {
        var degLabel = document.createElement('div');
        degLabel.className = 'tape-degree';
        degLabel.textContent = String(displayDeg).padStart(3, '0');
        degLabel.style.left = x + 'px';
        tape.appendChild(degLabel);
      }
    }

    for (var d = start; d <= end; d++) {
      var norm = normalizeHeading(d);
      CARDINALS.forEach(function(c) {
        if (norm !== c.deg) return;
        var x = degreeToTapeX(d);
        var label = document.createElement('div');
        label.className = 'tape-label' + (c.cardinal ? ' cardinal' : '') + (c.north ? ' north' : '');
        label.textContent = c.label;
        label.style.left = x + 'px';
        tape.appendChild(label);
      });
    }

    tapeBuilt = true;
  }

  function updateDisplay() {
    var heading = normalizeHeading(state.heading);
    var tape = document.getElementById('compass-tape');
    var degEl = document.getElementById('heading-degrees');
    var cardEl = document.getElementById('heading-cardinal');

    if (tape) {
      var xOffset = degreeToTapeX(heading);
      tape.style.transform = 'translateX(-' + xOffset + 'px)';
    }

    if (degEl) degEl.textContent = String(Math.round(heading)).padStart(3, '0');
    if (cardEl) cardEl.textContent = headingToCardinal(heading);

    var modeChip = document.getElementById('mode-chip');
    var tiltChip = document.getElementById('tilt-chip');
    var demoNav = document.getElementById('demo-nav');

    if (modeChip) {
      modeChip.classList.toggle('hidden', state.sensorsActive);
    }
    if (tiltChip) {
      tiltChip.textContent = Math.round(state.elevation) + '\u00B0 up';
      tiltChip.classList.toggle('hidden', !state.sensorsActive);
    }
    if (demoNav) {
      demoNav.classList.toggle('hidden', state.sensorsActive);
      if (!state.sensorsActive) {
        var retryBtn = demoNav.querySelector('.focusable');
        if (retryBtn) retryBtn.focus();
      }
    }

    updateGpsChips();
  }

  function onOrientation(e) {
    if (!state.sensorsActive) {
      state.sensorsActive = true;
      state.demoMode = false;
      if (sensorGraceTimer) {
        clearTimeout(sensorGraceTimer);
        sensorGraceTimer = null;
      }
    }

    if (e.alpha !== null && !isNaN(e.alpha)) {
      state.heading = normalizeHeading(e.alpha);
    }
    if (e.beta !== null && !isNaN(e.beta)) {
      state.elevation = Math.max(-5, Math.min(85, 90 - e.beta));
    }
    updateDisplay();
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

  async function startSensors() {
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        var perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== 'granted') {
          enterDemoMode('Orientation permission denied');
          return false;
        }
      } catch (err) {
        enterDemoMode('Orientation unavailable');
        return false;
      }
    }

    window.removeEventListener('deviceorientation', onOrientation);
    window.addEventListener('deviceorientation', onOrientation);

    if (sensorGraceTimer) clearTimeout(sensorGraceTimer);
    sensorGraceTimer = setTimeout(function() {
      if (!state.sensorsActive) {
        enterDemoMode('Using demo heading');
      }
    }, 1500);

    updateDisplay();
    return true;
  }

  function enterDemoMode(message) {
    if (sensorGraceTimer) {
      clearTimeout(sensorGraceTimer);
      sensorGraceTimer = null;
    }
    window.removeEventListener('deviceorientation', onOrientation);
    state.sensorsActive = false;
    state.demoMode = true;
    updateDisplay();
    if (message) showToast(message);
  }

  function stopSensors() {
    if (sensorGraceTimer) {
      clearTimeout(sensorGraceTimer);
      sensorGraceTimer = null;
    }
    window.removeEventListener('deviceorientation', onOrientation);
    state.sensorsActive = false;
    state.demoMode = true;
    updateDisplay();
  }

  function adjustHeading(delta) {
    if (state.sensorsActive) return;
    state.heading = normalizeHeading(state.heading + delta);
    updateDisplay();
  }

  function moveFocus(direction) {
    var focusables = Array.from(document.querySelectorAll('.focusable'));
    if (focusables.length === 0) return;

    var idx = focusables.indexOf(document.activeElement);
    if (idx === -1) {
      focusables[0].focus();
      return;
    }

    var nextIdx;
    if (direction === 'up' || direction === 'left') {
      nextIdx = idx > 0 ? idx - 1 : focusables.length - 1;
    } else {
      nextIdx = idx < focusables.length - 1 ? idx + 1 : 0;
    }
    focusables[nextIdx].focus();
  }

  function handleAction(action) {
    switch (action) {
      case 'retry-sensors':
        startSensors();
        break;
      default:
        break;
    }
  }

  function setupEvents() {
    document.addEventListener('click', function(e) {
      var el = e.target.closest('[data-action]');
      if (el) handleAction(el.dataset.action);
    });

    document.addEventListener('keydown', function(e) {
      if (!state.sensorsActive) {
        if (e.key === 'ArrowLeft') {
          adjustHeading(-CONFIG.demoStepDeg);
          e.preventDefault();
          return;
        }
        if (e.key === 'ArrowRight') {
          adjustHeading(CONFIG.demoStepDeg);
          e.preventDefault();
          return;
        }
      }

      switch (e.key) {
        case 'ArrowUp':
        case 'ArrowDown':
          moveFocus(e.key === 'ArrowUp' ? 'up' : 'down');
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
    buildTape();
    setupEvents();
    applyGpsFallback();
    startLocationWatch();
    startSensors();
    updateDisplay();

    document.addEventListener('visibilitychange', function() {
      if (document.hidden) {
        stopLocationWatch();
        stopSensors();
      } else {
        startLocationWatch();
        startSensors();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

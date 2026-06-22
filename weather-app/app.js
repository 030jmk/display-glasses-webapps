(function() {
  'use strict';

  var CONFIG = {
    appName: 'Weather',
    storageKey: 'mdg_weather',
    api: {
      baseUrl: 'https://api.open-meteo.com/v1/forecast',
      cacheDuration: 5 * 60 * 1000,
    },
    defaultLocation: {
      name: 'Frankfurt am Main',
      country: 'Germany',
      latitude: 50.1109,
      longitude: 8.6821,
    },
    cities: [
      { name: 'Frankfurt am Main', country: 'Germany', latitude: 50.1109, longitude: 8.6821 },
      { name: 'New York', country: 'United States', latitude: 40.71, longitude: -74.01 },
      { name: 'London', country: 'United Kingdom', latitude: 51.51, longitude: -0.13 },
      { name: 'Tokyo', country: 'Japan', latitude: 35.68, longitude: 139.69 },
      { name: 'San Francisco', country: 'United States', latitude: 37.77, longitude: -122.42 },
      { name: 'Sydney', country: 'Australia', latitude: -33.87, longitude: 151.21 },
      { name: 'Paris', country: 'France', latitude: 48.86, longitude: 2.35 },
      { name: 'Singapore', country: 'Singapore', latitude: 1.35, longitude: 103.82 },
    ],
  };

  var WEATHER_LABELS = {
    0: 'Clear sky',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Foggy',
    48: 'Rime fog',
    51: 'Light drizzle',
    53: 'Drizzle',
    55: 'Heavy drizzle',
    61: 'Light rain',
    63: 'Rain',
    65: 'Heavy rain',
    71: 'Light snow',
    73: 'Snow',
    75: 'Heavy snow',
    77: 'Snow grains',
    80: 'Light showers',
    81: 'Showers',
    82: 'Heavy showers',
    85: 'Light snow showers',
    86: 'Heavy snow showers',
    95: 'Thunderstorm',
    96: 'Thunderstorm + hail',
    99: 'Severe thunderstorm',
  };

  var WEATHER_ICONS = {
    clear: '\u2600',
    partly: '\u26C5',
    cloudy: '\u2601',
    fog: '\u2591',
    drizzle: '\u2614',
    rain: '\u2614',
    snow: '\u2744',
    storm: '\u26C8',
  };

  var state = {
    currentScreen: 'home',
    screenHistory: [],
    isLoading: false,
    error: null,
    data: {
      location: null,
      forecast: null,
      selectedDayIndex: 0,
    },
    cache: {},
  };

  var screens = {};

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

    var scrollParent = focusables[nextIdx].closest('.content, .list-container');
    if (scrollParent) {
      focusables[nextIdx].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  function getWeatherLabel(code) {
    return WEATHER_LABELS[code] || 'Unknown';
  }

  function getWeatherIcon(code) {
    if (code === 0 || code === 1) return WEATHER_ICONS.clear;
    if (code === 2) return WEATHER_ICONS.partly;
    if (code === 3) return WEATHER_ICONS.cloudy;
    if (code === 45 || code === 48) return WEATHER_ICONS.fog;
    if (code >= 51 && code <= 55) return WEATHER_ICONS.drizzle;
    if (code >= 61 && code <= 65 || code >= 80 && code <= 82) return WEATHER_ICONS.rain;
    if (code >= 71 && code <= 77 || code >= 85 && code <= 86) return WEATHER_ICONS.snow;
    if (code >= 95) return WEATHER_ICONS.storm;
    return WEATHER_ICONS.partly;
  }

  function formatDayName(dateStr, index) {
    if (index === 0) return 'Today';
    if (index === 1) return 'Tomorrow';
    var date = new Date(dateStr + 'T12:00:00');
    return date.toLocaleDateString(undefined, { weekday: 'short' });
  }

  function formatTime() {
    return new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  function formatLocationName(location) {
    if (location.country) {
      return location.name + ', ' + location.country;
    }
    return location.name;
  }

  function formatTemp(value) {
    return Math.round(value) + '\u00B0C';
  }

  function getLocation() {
    return state.data.location || CONFIG.defaultLocation;
  }

  function setLocation(location) {
    state.data.location = location;
    saveData();
    var label = document.getElementById('location-label');
    if (label) label.textContent = formatLocationName(location);
  }

  function buildWeatherUrl(lat, lon) {
    return CONFIG.api.baseUrl +
      '?latitude=' + lat +
      '&longitude=' + lon +
      '&current_weather=true' +
      '&daily=temperature_2m_max,temperature_2m_min,weathercode' +
      '&timezone=auto&forecast_days=5&temperature_unit=celsius';
  }

  function apiGet(url, options) {
    options = options || {};
    var cacheKey = options.cacheKey || url;
    var cacheDuration = options.cacheDuration || CONFIG.api.cacheDuration;

    if (!options.noCache && state.cache[cacheKey]) {
      var cached = state.cache[cacheKey];
      if (Date.now() - cached.timestamp < cacheDuration) {
        return Promise.resolve(cached.data);
      }
    }

    setLoading(true);
    clearError();

    return fetch(url)
      .then(function(res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function(data) {
        state.cache[cacheKey] = { data: data, timestamp: Date.now() };
        setLoading(false);
        return data;
      })
      .catch(function(err) {
        setLoading(false);
        setError(err.message || 'Failed to load weather');
        throw err;
      });
  }

  function setLoading(isLoading) {
    state.isLoading = isLoading;
    var spinner = document.getElementById('loading');
    var content = document.getElementById('weather-content');
    if (spinner) spinner.classList.toggle('hidden', !isLoading);
    if (content && isLoading) content.classList.add('hidden');
  }

  function setError(message) {
    state.error = message;
    var errorEl = document.getElementById('error');
    var content = document.getElementById('weather-content');
    if (errorEl) {
      errorEl.classList.remove('hidden');
      var msgEl = errorEl.querySelector('.error-message');
      if (msgEl) msgEl.textContent = message;
    }
    if (content) content.classList.add('hidden');
  }

  function clearError() {
    state.error = null;
    var errorEl = document.getElementById('error');
    if (errorEl) errorEl.classList.add('hidden');
  }

  function showToast(message, type) {
    var toast = document.getElementById('toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      toast.className = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.className = 'toast' + (type ? ' ' + type : '');
    toast.offsetHeight;
    toast.classList.add('visible');
    setTimeout(function() { toast.classList.remove('visible'); }, 2500);
  }

  function loadWeather(noCache) {
    var loc = getLocation();
    var url = buildWeatherUrl(loc.latitude, loc.longitude);
    var options = { cacheKey: 'weather-' + loc.latitude + '-' + loc.longitude };
    if (noCache) options.noCache = true;

    return apiGet(url, options)
      .then(function(data) {
        state.data.forecast = data;
        saveData();
        renderWeather(data);
      })
      .catch(function() {});
  }

  function renderWeather(data) {
    clearError();
    var content = document.getElementById('weather-content');
    if (content) content.classList.remove('hidden');

    var current = data.current_weather;
    var daily = data.daily;

    document.getElementById('current-temp').textContent = formatTemp(current.temperature);
    document.getElementById('current-condition').textContent = getWeatherLabel(current.weathercode);
    document.getElementById('current-icon').textContent = getWeatherIcon(current.weathercode);
    document.getElementById('current-wind').textContent = 'Wind ' + Math.round(current.windspeed) + ' km/h';
    document.getElementById('current-updated').textContent = 'Updated ' + formatTime();

    var list = document.getElementById('forecast-list');
    if (!list) return;
    list.innerHTML = '';

    for (var i = 0; i < daily.time.length; i++) {
      var code = daily.weathercode[i];
      var high = Math.round(daily.temperature_2m_max[i]);
      var low = Math.round(daily.temperature_2m_min[i]);
      var dayName = formatDayName(daily.time[i], i);

      var btn = document.createElement('button');
      btn.className = 'list-item focusable';
      btn.dataset.action = 'view-day';
      btn.dataset.dayIndex = String(i);
      btn.innerHTML =
        '<span class="list-item-icon">' + getWeatherIcon(code) + '</span>' +
        '<div class="list-item-content">' +
          '<div class="list-item-title">' + dayName + '</div>' +
          '<div class="list-item-meta">' + getWeatherLabel(code) + '</div>' +
        '</div>' +
        '<span class="list-item-badge">' + formatTemp(high) + ' / ' + formatTemp(low) + '</span>';

      list.appendChild(btn);
    }
  }

  function renderDayDetail(index) {
    var data = state.data.forecast;
    if (!data || !data.daily) return;

    var daily = data.daily;
    var code = daily.weathercode[index];
    var high = Math.round(daily.temperature_2m_max[index]);
    var low = Math.round(daily.temperature_2m_min[index]);
    var dayName = formatDayName(daily.time[index], index);

    document.getElementById('detail-day-name').textContent = dayName;
    document.getElementById('detail-icon').textContent = getWeatherIcon(code);
    document.getElementById('detail-high').textContent = formatTemp(high);
    document.getElementById('detail-low').textContent = formatTemp(low);
    document.getElementById('detail-condition').textContent = getWeatherLabel(code);
    document.getElementById('detail-high-card').textContent = formatTemp(high);
    document.getElementById('detail-low-card').textContent = formatTemp(low);

    state.data.selectedDayIndex = index;
    saveData();
  }

  function renderCityList() {
    var container = document.getElementById('city-list');
    if (!container) return;
    container.innerHTML = '';

    var current = getLocation();

    CONFIG.cities.forEach(function(city) {
      var btn = document.createElement('button');
      var isSelected = current.name === city.name &&
        current.latitude === city.latitude &&
        current.longitude === city.longitude;
      btn.className = 'list-item focusable' + (isSelected ? ' selected' : '');
      btn.dataset.action = 'select-city';
      btn.dataset.cityName = city.name;
      btn.dataset.lat = String(city.latitude);
      btn.dataset.lon = String(city.longitude);
      if (city.country) btn.dataset.country = city.country;
      btn.innerHTML =
        '<span class="list-item-icon">&#127961;</span>' +
        '<div class="list-item-content">' +
          '<div class="list-item-title">' + city.name + '</div>' +
          '<div class="list-item-meta">' + (city.country || (city.latitude.toFixed(2) + ', ' + city.longitude.toFixed(2))) + '</div>' +
        '</div>' +
        (isSelected ? '<span class="badge badge-info">Active</span>' : '');
      container.appendChild(btn);
    });
  }

  function useGpsLocation() {
    if (!navigator.geolocation) {
      showToast('GPS not available', 'error');
      return;
    }

    showToast('Getting location...', 'info');
    navigator.geolocation.getCurrentPosition(
      function(position) {
        setLocation({
          name: 'My Location',
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        state.cache = {};
        loadWeather(true).then(function() {
          showToast('Location updated', 'success');
          navigateBack();
        });
      },
      function(error) {
        showToast('Location error: ' + error.message, 'error');
      },
      { timeout: 15000 }
    );
  }

  function loadData() {
    try {
      var saved = localStorage.getItem(CONFIG.storageKey);
      if (saved) {
        var data = JSON.parse(saved);
        Object.assign(state.data, data);
      }
    } catch (e) {
      console.error('[Storage] Load error:', e);
    }

    if (!state.data.location) {
      state.data.location = CONFIG.defaultLocation;
    }

    var label = document.getElementById('location-label');
    if (label) label.textContent = formatLocationName(getLocation());
  }

  function saveData() {
    try {
      localStorage.setItem(CONFIG.storageKey, JSON.stringify({
        location: state.data.location,
        selectedDayIndex: state.data.selectedDayIndex,
      }));
    } catch (e) {
      console.error('[Storage] Save error:', e);
    }
  }

  function handleAction(action, element) {
    switch (action) {
      case 'back':
        navigateBack();
        break;
      case 'refresh':
        state.cache = {};
        loadWeather(true);
        break;
      case 'settings':
        navigateTo('settings');
        break;
      case 'view-today':
        renderDayDetail(0);
        navigateTo('day-detail');
        break;
      case 'view-day':
        renderDayDetail(parseInt(element.dataset.dayIndex, 10));
        navigateTo('day-detail');
        break;
      case 'use-gps':
        useGpsLocation();
        break;
      case 'select-city':
        setLocation({
          name: element.dataset.cityName,
          country: element.dataset.country || undefined,
          latitude: parseFloat(element.dataset.lat),
          longitude: parseFloat(element.dataset.lon),
        });
        state.cache = {};
        loadWeather(true).then(function() {
          showToast('Switched to ' + element.dataset.cityName, 'success');
          navigateBack();
        });
        break;
      default:
        break;
    }
  }

  function onScreenEnter(screenId) {
    switch (screenId) {
      case 'home':
        if (state.data.forecast) {
          renderWeather(state.data.forecast);
        }
        loadWeather();
        break;
      case 'settings':
        renderCityList();
        break;
      case 'day-detail':
        if (state.data.forecast) {
          renderDayDetail(state.data.selectedDayIndex || 0);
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
      var isInput = document.activeElement &&
        (document.activeElement.tagName === 'INPUT' ||
         document.activeElement.tagName === 'TEXTAREA');
      if (isInput && !['Escape', 'Enter'].includes(e.key)) {
        return;
      }

      switch (e.key) {
        case 'ArrowUp':
          moveFocus('up');
          e.preventDefault();
          break;
        case 'ArrowDown':
          moveFocus('down');
          e.preventDefault();
          break;
        case 'ArrowLeft':
          moveFocus('left');
          e.preventDefault();
          break;
        case 'ArrowRight':
          moveFocus('right');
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
    loadData();

    setTimeout(function() {
      navigateTo('home', { addToHistory: false });
    }, 100);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

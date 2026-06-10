var CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(body, status, extraHeaders) {
  var headers = Object.assign({
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=15',
  }, CORS_HEADERS, extraHeaders || {});

  return new Response(JSON.stringify(body), { status: status || 200, headers: headers });
}

function parseNumber(value, fallback) {
  var num = parseFloat(value);
  return isNaN(num) ? fallback : num;
}

function normalizeAdsbAircraft(raw) {
  if (!raw || !Array.isArray(raw.ac)) return [];

  return raw.ac
    .filter(function(ac) {
      return ac && typeof ac.lat === 'number' && typeof ac.lon === 'number';
    })
    .map(function(ac) {
      var altFt = ac.alt_baro != null ? ac.alt_baro : ac.alt_geom;
      var altM = typeof altFt === 'number' ? Math.round(altFt * 0.3048) : 0;

      return {
        callsign: (ac.flight || ac.r || 'UNKNOWN').trim(),
        icao: ac.hex || '',
        latitude: ac.lat,
        longitude: ac.lon,
        altitudeM: altM,
        groundSpeedKts: ac.gs || 0,
        heading: ac.track || ac.true_heading || 0,
      };
    });
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method !== 'GET') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    var url = new URL(request.url);

    if (url.pathname === '/health') {
      return jsonResponse({ ok: true, service: 'flight-spotter-api' });
    }

    var lat = parseNumber(url.searchParams.get('lat'), null);
    var lon = parseNumber(url.searchParams.get('lon'), null);
    var radius = parseNumber(url.searchParams.get('radius'), 50);

    if (lat === null || lon === null) {
      return jsonResponse({
        error: 'Missing required query params: lat, lon',
        example: '/?lat=50.11&lon=8.68&radius=50',
      }, 400);
    }

    radius = Math.max(5, Math.min(radius, 250));

    var apiUrl = 'https://api.adsb.lol/v2/point/' +
      lat.toFixed(4) + '/' + lon.toFixed(4) + '/' + radius.toFixed(0);

    try {
      var upstream = await fetch(apiUrl, {
        headers: { 'User-Agent': 'flight-spotter-worker/1.0' },
      });

      if (!upstream.ok) {
        return jsonResponse({
          error: 'Upstream API error',
          status: upstream.status,
        }, 502);
      }

      var raw = await upstream.json();
      var aircraft = normalizeAdsbAircraft(raw);

      return jsonResponse({
        source: 'adsb.lol',
        timestamp: Math.floor(Date.now() / 1000),
        aircraft: aircraft,
      });
    } catch (err) {
      return jsonResponse({
        error: 'Proxy fetch failed',
        message: err.message || 'Unknown error',
      }, 500);
    }
  },
};

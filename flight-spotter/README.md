# Flight Spotter

Spot aircraft in your field of view on Meta Display Glasses. The app combines **GPS location** and **head orientation** to find which nearby flight aligns with where you are looking.

Works out of the box in **demo mode** on GitHub Pages (no proxy required). For **live ADS-B data**, deploy the included Cloudflare Worker proxy.

## Quick start (demo only)

Open the app locally or on GitHub Pages:

```bash
cd flight-spotter
python3 -m http.server 8080
# http://localhost:8080
```

Use **arrow keys + Enter** to navigate. Tap **Sensors** to enable orientation (on device). Demo aircraft are positioned around Frankfurt am Main.

## How it works

1. **Location** — GPS from the paired phone (falls back to Frankfurt am Main).
2. **View direction** — compass heading + up/down tilt from `DeviceOrientationEvent`.
3. **Flight data** — demo JSON locally, or live data via the Cloudflare Worker.
4. **Matching** — computes bearing and elevation to each aircraft and picks the one inside your field of view.

## Cloudflare Worker proxy setup

Live flight APIs block direct browser requests (CORS). The Worker fetches [adsb.lol](https://api.adsb.lol/docs) server-side and returns normalized JSON your app can read.

### Prerequisites

- A free [Cloudflare account](https://dash.cloudflare.com/sign-up)
- Node.js 18+ installed locally

### 1. Install Wrangler

From the `worker/` folder:

```bash
cd flight-spotter/worker
npm install
```

Or install Wrangler globally:

```bash
npm install -g wrangler
```

### 2. Log in to Cloudflare

```bash
npx wrangler login
```

This opens a browser to authorize the CLI.

### 3. Deploy the Worker

```bash
npm run deploy
```

Wrangler prints your Worker URL, for example:

```
https://flight-spotter-api.<your-subdomain>.workers.dev
```

### 4. Test the proxy

```bash
curl "https://flight-spotter-api.<your-subdomain>.workers.dev/?lat=50.11&lon=8.68&radius=50"
```

You should get JSON with an `aircraft` array. A health check is also available:

```bash
curl "https://flight-spotter-api.<your-subdomain>.workers.dev/health"
```

### 5. Connect the webapp

Open `app.js` and set `proxyUrl` to your deployed Worker URL (no trailing slash):

```javascript
proxyUrl: 'https://flight-spotter-api.<your-subdomain>.workers.dev',
```

Redeploy the static app to GitHub Pages (or refresh locally). The header badge switches from **Demo** to **Live** when the proxy responds. If the proxy fails, the app falls back to demo data automatically.

### Query parameters

| Param | Required | Default | Description |
|-------|----------|---------|-------------|
| `lat` | Yes | — | Your latitude (decimal degrees) |
| `lon` | Yes | — | Your longitude (decimal degrees) |
| `radius` | No | `50` | Search radius in nautical miles (5–250) |

The webapp passes these automatically based on GPS and `CONFIG.api.radiusNm`.

## Local Worker development

Run the Worker on your machine while testing the webapp:

```bash
cd flight-spotter/worker
npm run dev
```

Wrangler serves the Worker at `http://localhost:8787`. Temporarily set in `app.js`:

```javascript
proxyUrl: 'http://localhost:8787',
```

Note: local HTTP proxy calls from a GitHub Pages HTTPS URL will be blocked by mixed-content rules. Use local hosting for both app and Worker during development, or deploy the Worker first.

## Configuration

Edit `app.js`:

| Setting | Description |
|---------|-------------|
| `proxyUrl` | Cloudflare Worker URL (empty = demo only) |
| `api.radiusNm` | Search radius in nautical miles (default 50) |
| `defaultLocation` | Fallback when GPS unavailable |
| `fov.horizontal` / `fov.vertical` | Field-of-view cone in degrees |

## Screens

| Screen | Purpose |
|--------|---------|
| **Home** | Best-matching flight in your current view |
| **Nearby** | All aircraft sorted by alignment with your view |
| **Detail** | Altitude, distance, speed, heading, view offset |

## Files

```
flight-spotter/
  index.html           UI
  styles.css           Glasses theme
  app.js               GPS, orientation, matching logic
  demo-flights.json    Offline demo aircraft
  worker/
    wrangler.toml      Cloudflare Worker config
    src/index.js       adsb.lol proxy
    package.json       Wrangler scripts
```

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Header shows **Demo** after deploy | Check `proxyUrl` in `app.js` matches your Worker URL |
| Proxy returns 502 | adsb.lol may be temporarily unavailable; app falls back to demo |
| No aircraft in view | Start sensors, point at the sky, or check **Nearby** for offset hints |
| CORS error in browser | You are calling adsb.lol directly — use the Worker instead |
| Mixed content error | Serve the webapp over HTTP locally, or use HTTPS Worker URL from HTTPS Pages |
| Compass drifts | Normal on some devices; use **Nearby** list as fallback |

## Data sources

- **Demo:** `demo-flights.json` (bundled, same origin as the app)
- **Live:** [adsb.lol API](https://api.adsb.lol/docs) via Cloudflare Worker

adsb.lol data comes from community ADS-B feeders. Coverage varies by region. Not all aircraft broadcast position data.

## License note

adsb.lol and OpenSky data are for non-commercial use. Check their terms before shipping a public product.

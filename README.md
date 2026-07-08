# Display Glasses Web Apps

A sandbox for testing small web app ideas on [Meta Display Glasses](https://wearables.developer.meta.com/docs/develop/). Each subfolder is a standalone experiment—lightweight prototypes to explore what works on a 600×600dp additive waveguide display with D-pad navigation and no touchscreen.

This repository is not a production app suite. It is a place to try concepts quickly, validate interactions, and iterate before committing to a full implementation.

## Hosted on GitHub Pages

The project is published via [GitHub Pages](https://pages.github.com/). Once Pages is enabled for this repository, apps are available at:

| App | URL |
|-----|-----|
| Quotes | `https://030jmk.github.io/display-glasses-webapps/quotes-app/` |
| Weather | `https://030jmk.github.io/display-glasses-webapps/weather-app/` |
| Flight Spotter | `https://030jmk.github.io/display-glasses-webapps/flight-spotter/` |
| Erste Hilfe | `https://030jmk.github.io/display-glasses-webapps/erste-hilfe-app/` |
| Compass | `https://030jmk.github.io/display-glasses-webapps/compass/` |
| VBB | `https://030jmk.github.io/display-glasses-webapps/vbb/` |

Replace the base URL if your GitHub username or repository name differs.

To load an app on the glasses, add the full HTTPS URL in the Meta AI app under **Devices → Display Glasses settings → App connections → Web apps**.

## Apps

| Folder | Description |
|--------|-------------|
| [`quotes-app/`](quotes-app/) | Random inspirational quotes with author attribution |
| [`weather-app/`](weather-app/) | 5-day weather forecast with current conditions |
| [`flight-spotter/`](flight-spotter/) | Spot aircraft in your field of view (demo + optional live ADS-B via Cloudflare Worker) |
| [`erste-hilfe-app/`](erste-hilfe-app/) | First aid assistant — emergency schema and six Leitsymptom islands (German, based on Johanniter brochure) |
| [`compass/`](compass/) | FPS-style compass HUD with live heading from device orientation |
| [`vbb/`](vbb/) | Berlin & Brandenburg transit — nearby stops and live departures with delays |

Each app is self-contained (`index.html`, `styles.css`, `app.js`) and follows the Meta Display Glasses web app constraints: fixed 600×600 viewport, focus-based D-pad navigation, dark additive-friendly theme, and the `mrbd-web-app-capable` meta tag.

## Local development

Open any app folder in a browser and use arrow keys plus Enter to simulate D-pad input:

```bash
cd quotes-app
python3 -m http.server 8080
# Open http://localhost:8080
```

For on-device testing, apps must be served over HTTPS. GitHub Pages satisfies that requirement for hosted previews.

## Adding a new app

1. Create a new folder at the repository root (e.g. `my-app/`).
2. Add `index.html`, `styles.css`, and `app.js` following the patterns in existing apps.
3. Push to the default branch; GitHub Pages will serve the new app at `/my-app/`.

See [`AGENTS.md`](AGENTS.md) for design constraints, input model, and development workflows.

## Resources

- [Meta Wearables developer docs](https://wearables.developer.meta.com/docs/develop/)
- [Full API reference](https://wearables.developer.meta.com/llms.txt?full=true)

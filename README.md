<!--
SPDX-FileCopyrightText: 2026 The odh-freshness contributors

SPDX-License-Identifier: CC0-1.0
-->

# Pulse · Open Data Hub monitoring

[Dashboard](https://p0mpurin.github.io/odh-freshness/) · [Compatibility reports](https://p0mpurin.github.io/odh-freshness/#view=Compatibility) · [Original station report](https://p0mpurin.github.io/odh-freshness/legacy/)

Pulse is an independent community project. The dashboard reads [public monitoring snapshots](https://github.com/p0mpurin/pulse-snapshots/tree/latest) of Open Data Hub data. The monitor normally checks hourly. Check the displayed timestamps for delays. Charts use historical summaries and station details show the latest check.

The Issues view lists automated findings. Verify each one before reporting it. Saved AI suggestions are dated and can be wrong. Visitors cannot edit the list or run the assistant.

The dashboard source is in `ui/`. Use Node 24, run `npm ci` in that directory, then `npm test` and `npm run build:pages`. Serve `dist-pages` at `/odh-freshness/` alongside the public data at `/pulse-snapshots/`. GitHub Actions also generates the original report described below. The original data.json and report.json download URLs still work.

## Original freshness monitor

Shows which stations in the [Open Data Hub](https://opendatahub.com/) Mobility API are
flagged **active** but have stopped sending data, **when they stopped**, and for some
sources, **whether the source still lists them**.

The page has five parts: headline numbers, a **same-day stops timeline** (days on which 25 or
more stations of one source stopped at once), a **map**, a searchable **explorer** of every
stopped station, and a **per-source** overview. Filters live in the URL, so a view can be
shared, e.g. `#origin=sharedmobility-ch&date=2026-08-20`.

Many stations stay flagged active for months or years after their last measurement. This
tool finds them, groups them by station type and data source, and publishes a simple
static page several times a day.

## What it checks

For every station type returned by `GET /v2/flat`:

1. `GET /v2/flat/{type}?where=sactive.eq.true` lists the active stations.
2. `GET /v2/flat/{type}/*/latest?where=sactive.eq.true` gets the latest measurement of every data type.

Each station is judged by its **newest** measurement across all its data types:

| Status | Meaning |
| --- | --- |
| Live | within 3× its reporting period (`mperiod`), at least 1 hour |
| Late | older than that, but under 24 hours |
| Silent | 1 to 30 days without data |
| Dead | more than 30 days without data |
| No measurements | flagged active, but no value at all (often a place, not a sensor) |

Silent and dead stations together are the headline "stopped reporting" number.
Stations with no measurements are shown but not counted, because many are places rather than sensors.
Station types with active stations but no measurements at all (places, points of interest)
are treated as static: they are listed on the page but left out of the counts.

### Source feed check

A station that stopped may have a real problem, or it may have been removed upstream while
its active flag was never updated. For BFE and sharedmobility-ch, each run compares stations
with the same public feeds their transformers read:

| Result | Meaning |
| --- | --- |
| Gone from source feed | no longer listed, so it was probably removed upstream |
| Still in source feed | listed but silent, so it may have a real problem |
| Source not checked | any other source, or sharedmobility-ch provider records |

If a feed fails to load, is empty, or lists fewer than half of that source's live stations,
the run treats it as unreliable and leaves those stations as not checked.

## Run it

Needs Go 1.24 or newer.

```sh
go run . -out public        # writes the page, data.json and report.json into public/
cd public && python3 -m http.server 8000   # then open http://localhost:8000
```

The page loads `data.json` with `fetch`, so open it through a web server rather than as a
file. Any static server works (`npx serve`, `python -m http.server`, GitHub Pages).

```sh
```

Flags: `-carto-key` (see below), `-api` (base URL), `-out`, `-workers` (default 4; keep it low, it's a shared public API),
`-dead-days` (default 30), `-timeout`.

```sh
go test ./...               # unit tests + an end-to-end run against a fake API
```

## Publish on a schedule (GitHub Pages)

`.github/workflows/publish.yml` tests, runs the check and deploys `public/` to GitHub Pages. It is
scheduled every hour, but GitHub often delays scheduled workflows, so in practice the page updates
every few hours. The update time is shown at the top of the page.
In the repo settings, set **Pages → Source** to **GitHub Actions**. The actions are pinned to commit
SHAs and checkout runs with `persist-credentials: false`.

## Map tiles

The map looks best with CARTO's muted Positron tiles, which need a free API key: request one at
[carto.com/basemaps/apikey](https://carto.com/basemaps/apikey) (no account needed) and pass it with
`-carto-key` or the `CARTO_API_KEY` environment variable. The key ends up in `data.json` and in every
tile request, so it is public by design. Without a key the map uses OpenStreetMap's tiles in grayscale.

For the GitHub workflow, add the key as a repository **variable** named `CARTO_API_KEY`
(Settings → Secrets and variables → Actions → Variables) and pass it in the run step:
`env: CARTO_API_KEY: ${{ vars.CARTO_API_KEY }}`.

## Rebranding

The page uses a neutral black-and-white style with Source Sans 3. All colours and the font are
CSS variables at the top of `web/style.css`, so it can take on another visual identity by
changing a few lines.

## Code layout

| File | Purpose |
| --- | --- |
| `odh.go` | API client: station types, active stations, latest measurements, timestamp parsing |
| `report.go` | Classification rules and aggregation by station type and source |
| `data.go` | Same-day stop detection, timeline, compact `data.json` for the page |
| `source.go` | Compares stations with their source feeds |
| `web/` | The static page: `index.html`, `style.css`, `app.js` (no build step, no framework) |
| `web.go` | Embeds `web/` into the binary and copies it to the output folder |
| `main.go` | Flags, parallel fetching, output files |

## License

Code: AGPL-3.0-or-later, like the Open Data Hub's own repositories. Docs and config: CC0-1.0.
Bundled: [Leaflet](https://leafletjs.com/) (BSD-2-Clause) and Source Sans 3 (OFL-1.1), served
locally so the page loads no third-party scripts or fonts. Map tiles: © OpenStreetMap
contributors (and © CARTO when a CARTO key is set).
This is an independent project built on Open Data Hub data, not an official NOI Techpark service.

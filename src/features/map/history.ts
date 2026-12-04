/**
 * Air Check history (air-check 1.5.0). Two files published by the tool next to map_points.geojson; the site only
 * reads them:
 * - aircheck_history.json: the measured daily mean PM2.5 at each station, one value per day from `start` to `end`
 *   (`null` = no valid measurement that day; nothing is filled in), plus the EEA index bands used for the colours;
 * - reanalysis/index.json: an optional background from the CAMS European air quality reanalysis, one PNG per day
 *   (a model estimate with the station measurements assimilated, not a measurement).
 * The points keep their ids from map_points.geojson, so the same dots are recoloured for the day shown.
 */

export type HistoryBand = { key: string; label: string; color: string; range: string; upper: number | null }

export type History = {
  start: string
  end: string
  unit: string
  verified_until: string | null
  bands: HistoryBand[]
  stations: Record<string, (number | null)[]>
}

export type ReanalysisYear = {
  type: string
  days: string[]
  vs_stations?: { n: number; bias?: number; mae?: number; r?: number }
}

export type Reanalysis = {
  label: string
  attribution: string
  path: string
  bounds: [[number, number], [number, number]]   // [[lat_min, lon_min], [lat_max, lon_max]], cell edges
  years: Record<string, ReanalysisYear>
}

type Feature = { type: string; geometry: unknown; properties?: Record<string, unknown> | null }
export type Points = { type: string; features: Feature[] }

const DAY_MS = 86_400_000
const ISO = /^\d{4}-\d{2}-\d{2}$/
const HEX = /^#[0-9a-fA-F]{6}$/

const t0 = (h: History) => Date.parse(`${h.start}T00:00:00Z`)

/** Number of days in the history, `start` and `end` included. */
export const dayCount = (h: History) => Math.round((Date.parse(`${h.end}T00:00:00Z`) - t0(h)) / DAY_MS) + 1

/** ISO date of day `i` (0 = `start`). */
export const isoDay = (h: History, i: number) => new Date(t0(h) + i * DAY_MS).toISOString().slice(0, 10)

/** Index of an ISO date (may fall outside the history). */
export const dayIndex = (h: History, iso: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - t0(h)) / DAY_MS)

/** "14 Jul 2025" for an ISO date, always in UTC (the daily means are UTC days). */
export const formatDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** The band of a value: upper limit included, as in air-check (config.PM25_BANDS); `null` = the no_data band. */
export function bandOf(h: History, value: number | null): HistoryBand {
  const noData = h.bands.find((b) => b.key === 'no_data') as HistoryBand
  if (value === null) return noData
  return h.bands.find((b) => b.key !== 'no_data' && (b.upper === null || value <= b.upper)) ?? noData
}

/** The same points, coloured by the measurement on day `i`; the popup text says what was measured that day. */
export function recolor(base: Points, h: History, i: number): Points {
  const date = formatDay(isoDay(h, i))
  return {
    ...base,
    features: base.features.map((feature) => {
      const p = feature.properties ?? {}
      const series = h.stations[String(p.id ?? '')]
      const value = series ? series[i] ?? null : null
      const band = bandOf(h, value)
      const description = !series
        ? 'This station is not in the history file.'
        : value === null
          ? `No valid measurement on ${date}.`
          : `${value.toFixed(1)} µg/m³ measured on ${date} (daily mean, ${band.label}).`
      return { ...feature, properties: { ...p, color: band.color, reading_band: band.key, description } }
    }),
  }
}

function fail(what: string, detail: string): never {
  throw new Error(`${what}: ${detail}`)
}

/** Checks the shape of aircheck_history.json; a file that does not match the contract is an error, not a guess. */
export function parseHistory(raw: unknown): History {
  const what = 'aircheck_history.json'
  const h = raw as History
  if (!h || typeof h !== 'object') fail(what, 'not an object')
  if (!ISO.test(String(h.start)) || !ISO.test(String(h.end))) fail(what, 'start/end are not dates')
  if (h.verified_until !== undefined && h.verified_until !== null && !ISO.test(String(h.verified_until)))
    fail(what, 'verified_until is not a date')
  if (!Array.isArray(h.bands) || !h.bands.some((b) => b.key === 'no_data')) fail(what, 'bands without no_data')
  for (const b of h.bands) {
    if (!HEX.test(String(b.color))) fail(what, `band ${b.key}: colour ${b.color}`)
    if (b.upper !== null && typeof b.upper !== 'number') fail(what, `band ${b.key}: upper ${b.upper}`)
  }
  if (!h.stations || typeof h.stations !== 'object') fail(what, 'no stations')
  const n = dayCount(h)
  if (!(n > 0)) fail(what, `end ${h.end} before start ${h.start}`)
  for (const [id, values] of Object.entries(h.stations)) {
    if (!Array.isArray(values) || values.length !== n) fail(what, `station ${id}: ${values?.length} values for ${n} days`)
  }
  return { ...h, verified_until: h.verified_until ?? null }
}

/** Checks the shape of reanalysis/index.json. */
export function parseReanalysis(raw: unknown): Reanalysis {
  const what = 'reanalysis/index.json'
  const r = raw as Reanalysis
  if (!r || typeof r !== 'object') fail(what, 'not an object')
  if (typeof r.path !== 'string' || !r.path.includes('{date}')) fail(what, 'no image path')
  const b = r.bounds
  if (!Array.isArray(b) || b.length !== 2 || ![...b[0], ...b[1]].every((x) => typeof x === 'number'))
    fail(what, 'bounds are not [[lat_min, lon_min], [lat_max, lon_max]]')
  if (!(b[0][0] < b[1][0] && b[0][1] < b[1][1])) fail(what, `bounds in the wrong order ${JSON.stringify(b)}`)
  if (!r.years || typeof r.years !== 'object') fail(what, 'no years')
  return { ...r, label: String(r.label ?? ''), attribution: String(r.attribution ?? '') }
}

/** Years that have at least one background image. */
export const reanalysisYears = (r: Reanalysis) => Object.keys(r.years).filter((y) => r.years[y].days?.length).sort()

/** The background image of one day, or null when the index does not list that day. */
export function reanalysisFor(r: Reanalysis, iso: string): { path: string; type: string; year: string } | null {
  const year = iso.slice(0, 4)
  const entry = r.years[year]
  if (!entry || !entry.days?.includes(iso)) return null
  return { path: r.path.replace('{year}', year).replace('{date}', iso), type: entry.type, year }
}

/** Image corners for MapLibre (top left, top right, bottom right, bottom left) as [lon, lat]. The PNG rows are
 * spaced evenly in Web Mercator, so the image can be stretched linearly between its corners. */
export function corners(r: Reanalysis): [[number, number], [number, number], [number, number], [number, number]] {
  const [[latMin, lonMin], [latMax, lonMax]] = r.bounds
  return [[lonMin, latMax], [lonMax, latMax], [lonMax, latMin], [lonMin, latMin]]
}

/** Reads a published JSON file; `null` when the file is not published yet (HTTP 404). */
export async function loadJson(url: string): Promise<unknown | null> {
  const response = await fetch(url, { cache: 'no-store' })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return response.json()
}

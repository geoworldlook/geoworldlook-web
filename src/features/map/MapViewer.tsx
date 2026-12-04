"use client"

import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { MAP_CONFIG } from './config'
import { PM25_BANDS, STATUS_COLOR, STATUS_LEGEND } from './status'
import HistoryBar from './HistoryBar'
import {
  corners, dayCount, formatDay, isoDay, loadJson, parseHistory, parseReanalysis, reanalysisFor, recolor,
  type History, type Points, type Reanalysis,
} from './history'

/**
 * Generic map. Shows point features from a GeoJSON file: a file in public/ or a live file published by a project
 * (read in the browser on every visit, so the map is always current). Each feature may have "title",
 * "description" and "url" properties for the popup. With `fit`, the map zooms to the points (again whenever the card
 * changes size). With `byStatus`, each point takes the colour of its "status" property and a legend is shown;
 * points without a known status keep `color`. A point with its own "color" property (Air Check: the band of the last
 * measured PM2.5) uses that colour, and if the points carry "reading_band" the legend shows the PM2.5 bands instead.
 * With `historyUrl` (Air Check), a time slider under the map recolours the same points with the PM2.5 measured on any
 * past day; with `reanalysisUrl` it can also show the CAMS reanalysis of that day as a background (a model estimate,
 * labelled as such). Both files are optional: if they are not published yet, the map works as before.
 */
export default function MapViewer({
  geojsonUrl,
  color = '#10b981',
  fit = false,
  byStatus = false,
  historyUrl = '',
  reanalysisUrl = '',
}: {
  geojsonUrl: string
  color?: string
  fit?: boolean
  byStatus?: boolean
  historyUrl?: string
  reanalysisUrl?: string
}) {
  const mapContainer = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [statuses, setStatuses] = useState<string[]>([])
  const [bands, setBands] = useState(false)
  const legendRef = useRef<HTMLUListElement>(null)
  const refitRef = useRef<() => void>(() => {})
  const mapRef = useRef<maplibregl.Map | null>(null)
  const baseRef = useRef<Points | null>(null)        // the points as published (latest readings)
  const [ready, setReady] = useState(false)
  const [history, setHistory] = useState<History | null>(null)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [reanalysis, setReanalysis] = useState<Reanalysis | null>(null)
  const [backgroundError, setBackgroundError] = useState<string | null>(null)   // the index could not be read
  const [imageError, setImageError] = useState<string | null>(null)             // the image of the day shown
  const [day, setDay] = useState<number | null>(null)   // null = latest readings
  const [playing, setPlaying] = useState(false)
  const [showBackground, setShowBackground] = useState(false)

  useEffect(() => {
    if (!mapContainer.current) return

    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: MAP_CONFIG.style,
      center: MAP_CONFIG.center,
      zoom: MAP_CONFIG.zoom,
      minZoom: MAP_CONFIG.minZoom,
      maxZoom: MAP_CONFIG.maxZoom,
    })
    map.addControl(new maplibregl.NavigationControl(), 'bottom-left')
    mapRef.current = map
    setReady(false)
    map.on('error', (e) => {
      // a background image listed in the index but missing on the server: say so, keep the map
      if ((e as { sourceId?: string }).sourceId === 'reanalysis') setImageError(e.error?.message ?? 'image not available')
    })
    let bounds: maplibregl.LngLatBounds | null = null
    const refit = () => {
      // top: room for the legend, whose height depends on the card width (it wraps on a phone)
      const top = Math.max(40, (legendRef.current?.offsetHeight ?? 0) + 24)
      if (bounds) map.fitBounds(bounds, { padding: { top, bottom: 40, left: 40, right: 40 }, maxZoom: 7, duration: 0 })
    }
    // the card can change size after the map starts (fonts, layout, phone rotation): keep all points in view
    const observer = new ResizeObserver(() => {
      map.resize()
      refit()
    })
    observer.observe(mapContainer.current)
    refitRef.current = refit

    map.on('load', async () => {
      try {
        const response = await fetch(geojsonUrl, { cache: 'no-store' })
        if (!response.ok) throw new Error(`${geojsonUrl}: HTTP ${response.status}`)
        const data = await response.json()
        baseRef.current = data
        map.addSource('points', { type: 'geojson', data })
        const features: { geometry?: { type?: string; coordinates?: unknown }; properties?: { status?: unknown; reading_band?: unknown } }[] =
          Array.isArray(data.features) ? data.features : []
        if (byStatus) {
          setStatuses([...new Set(features.map((f) => String(f.properties?.status ?? '')))])
          setBands(features.some((f) => typeof f.properties?.reading_band === 'string'))
        }
        if (fit && features.length > 0) {
          const b = new maplibregl.LngLatBounds()
          for (const feature of features) {
            if (feature.geometry?.type === 'Point') b.extend(feature.geometry.coordinates as [number, number])
          }
          if (!b.isEmpty()) {
            bounds = b
            refit()
          }
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
        return
      }

      map.addLayer({
        id: 'points-layer',
        type: 'circle',
        source: 'points',
        paint: {
          'circle-radius': 8,
          // a point's own "color" first (Air Check: PM2.5 band), then the colour of its status, then the source colour
          'circle-color': byStatus
            ? (['to-color', ['get', 'color'], ['match', ['get', 'status'], ...Object.entries(STATUS_COLOR).flat(), color]] as unknown as maplibregl.ExpressionSpecification)
            : color,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
          'circle-opacity': 0.9,
        },
      })

      map.on('click', 'points-layer', (e) => {
        const feature = e.features?.[0]
        if (!feature || feature.geometry.type !== 'Point') return
        const { title = '', description = '', url = '' } = feature.properties ?? {}
        const popup = document.createElement('div')
        popup.className = 'text-black text-sm'
        const heading = document.createElement('strong')
        heading.textContent = String(title)
        const body = document.createElement('p')
        body.textContent = String(description)
        popup.append(heading, body)
        if (typeof url === 'string' && url.startsWith('https://')) {
          const link = document.createElement('a')
          link.href = url
          link.target = '_blank'
          link.rel = 'noopener noreferrer'
          link.textContent = 'Open the live panel'
          link.className = 'underline'
          popup.append(link)
        }
        new maplibregl.Popup({ maxWidth: '320px' })
          .setLngLat(feature.geometry.coordinates as [number, number])
          .setDOMContent(popup)
          .addTo(map)
      })
      map.on('mouseenter', 'points-layer', () => { map.getCanvas().style.cursor = 'pointer' })
      map.on('mouseleave', 'points-layer', () => { map.getCanvas().style.cursor = '' })
      setReady(true)
    })

    return () => {
      observer.disconnect()
      mapRef.current = null
      map.remove()
    }
  }, [geojsonUrl, color, fit, byStatus])

  // history files (optional): a file that is not published yet (404) leaves the map as it was
  useEffect(() => {
    let cancelled = false
    const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
    if (historyUrl) {
      loadJson(historyUrl)
        .then((raw) => { if (!cancelled && raw !== null) setHistory(parseHistory(raw)) })
        .catch((e) => { if (!cancelled) setHistoryError(message(e)) })
    }
    if (historyUrl && reanalysisUrl) {
      loadJson(reanalysisUrl)
        .then((raw) => { if (!cancelled && raw !== null) setReanalysis(parseReanalysis(raw)) })
        .catch((e) => { if (!cancelled) setBackgroundError(message(e)) })
    }
    return () => { cancelled = true }
  }, [historyUrl, reanalysisUrl])

  // the day shown: recolour the same points (latest = the published colours)
  useEffect(() => {
    const map = mapRef.current
    const source = map?.getSource('points') as maplibregl.GeoJSONSource | undefined
    if (!ready || !source || !baseRef.current) return
    source.setData((history && day !== null ? recolor(baseRef.current, history, day) : baseRef.current) as never)
  }, [ready, history, day])

  // background of the day shown (CAMS reanalysis): only when the index lists that day
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const entry = reanalysis && history && day !== null ? reanalysisFor(reanalysis, isoDay(history, day)) : null
    const visible = showBackground && entry !== null
    const source = map.getSource('reanalysis') as maplibregl.ImageSource | undefined
    setImageError(null)
    if (visible && reanalysis && entry) {
      // image paths in the index are relative to the folder above reanalysis/ (air-check: docs/showcase/)
      const url = new URL(entry.path, new URL('../', reanalysisUrl)).href
      const coordinates = corners(reanalysis)
      if (source) source.updateImage({ url, coordinates })
      else {
        map.addSource('reanalysis', { type: 'image', url, coordinates })
        // under the place names, above the base map; the points stay on top
        const labels = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
        map.addLayer({
          id: 'reanalysis-layer',
          type: 'raster',
          source: 'reanalysis',
          paint: { 'raster-opacity': 1, 'raster-resampling': 'nearest', 'raster-fade-duration': 0 },
        }, labels && map.getLayer(labels) ? labels : 'points-layer')
      }
    } else if (source) {
      map.removeLayer('reanalysis-layer')
      map.removeSource('reanalysis')
    }
    // dark outline on the coloured background, white on the dark base map (as in the Air Check panel)
    if (map.getLayer('points-layer')) map.setPaintProperty('points-layer', 'circle-stroke-color', visible ? '#1f2a22' : '#ffffff')
  }, [ready, reanalysis, reanalysisUrl, history, day, showBackground])

  // play: one day every 0.45 s, stop on the last day of the history
  useEffect(() => {
    if (!playing || !history) return
    const last = dayCount(history) - 2
    const timer = setInterval(() => setDay((d) => Math.min((d ?? last) + 1, last)), 450)
    return () => clearInterval(timer)
  }, [playing, history])
  useEffect(() => {
    if (playing && history && day !== null && day >= dayCount(history) - 2) setPlaying(false)
  }, [playing, history, day])

  const play = () => {
    if (!history) return
    if (playing) { setPlaying(false); return }
    const n = dayCount(history)
    if (day === null || day >= n - 2) setDay(Math.max(0, n - 31))   // from the latest: play the last 30 days
    setPlaying(true)
  }

  // the legend appears after the data has loaded: fit the points again below it
  useEffect(() => { refitRef.current() }, [bands, statuses])

  const past = history !== null && day !== null
  const legend = past
    ? history.bands.map((b) => ({ color: b.color, label: b.key === 'no_data' ? 'No measurement that day' : b.range ? `${b.label} ${b.range}` : b.label }))
    : bands
      ? PM25_BANDS.map((b) => ({ color: b.color, label: b.range ? `${b.label} ${b.range}` : b.label }))
      : STATUS_LEGEND.filter((entry) => entry.statuses.some((s) => statuses.includes(s)))
  const legendTitle = past
    ? `Measured PM2.5 on ${formatDay(isoDay(history, day))}, µg/m³ (EEA index bands):`
    : bands ? 'Last measured PM2.5, µg/m³ (EEA index bands):' : ''

  const mapBox = (
    <div className={historyUrl ? 'relative w-full h-[360px] rounded-xl border border-white/[0.06] overflow-hidden' : 'relative w-full h-full overflow-hidden'}>
      <div ref={mapContainer} className="w-full h-full rounded-xl overflow-hidden shadow-2xl" />
      {legend.length > 0 && (
        <ul ref={legendRef} className="absolute top-3 left-3 right-3 z-10 w-fit flex flex-wrap gap-x-3 gap-y-0.5 bg-black/70 rounded px-2.5 py-1 text-[11px] text-gray-300">
          {legendTitle && <li className="text-gray-400">{legendTitle}</li>}
          {legend.map((entry) => (
            <li key={entry.label} className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
              {entry.label}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="absolute bottom-3 right-3 text-xs text-red-400 bg-black/70 px-3 py-1 rounded">
          Map data could not be loaded ({error})
        </p>
      )}
    </div>
  )

  if (!historyUrl) return mapBox
  return (
    <div className="space-y-3">
      {mapBox}
      {history && (
        <HistoryBar
          history={history}
          day={day}
          onDay={(d) => { setPlaying(false); setDay(d) }}
          playing={playing}
          onPlay={play}
          reanalysis={reanalysis}
          showBackground={showBackground}
          onShowBackground={setShowBackground}
          backgroundError={backgroundError ?? imageError}
        />
      )}
      {historyError && <p className="text-xs text-red-400">History could not be loaded ({historyError})</p>}
    </div>
  )
}

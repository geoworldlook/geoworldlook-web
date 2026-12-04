"use client"

import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { MAP_CONFIG } from './config'
import { PM25_BANDS, STATUS_COLOR, STATUS_LEGEND } from './status'

/**
 * Generic map. Shows point features from a GeoJSON file: a file in public/ or a live file published by a project
 * (read in the browser on every visit, so the map is always current). Each feature may have "title",
 * "description" and "url" properties for the popup. With `fit`, the map zooms to the points (again whenever the card
 * changes size). With `byStatus`, each point takes the colour of its "status" property and a legend is shown;
 * points without a known status keep `color`. A point with its own "color" property (Air Check: the band of the last
 * measured PM2.5) uses that colour, and if the points carry "reading_band" the legend shows the PM2.5 bands instead.
 */
export default function MapViewer({
  geojsonUrl,
  color = '#10b981',
  fit = false,
  byStatus = false,
}: {
  geojsonUrl: string
  color?: string
  fit?: boolean
  byStatus?: boolean
}) {
  const mapContainer = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [statuses, setStatuses] = useState<string[]>([])
  const [bands, setBands] = useState(false)
  const legendRef = useRef<HTMLUListElement>(null)
  const refitRef = useRef<() => void>(() => {})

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
    })

    return () => {
      observer.disconnect()
      map.remove()
    }
  }, [geojsonUrl, color, fit, byStatus])

  // the legend appears after the data has loaded: fit the points again below it
  useEffect(() => { refitRef.current() }, [bands, statuses])

  const legend = bands
    ? PM25_BANDS.map((b) => ({ color: b.color, label: b.range ? `${b.label} ${b.range}` : b.label }))
    : STATUS_LEGEND.filter((entry) => entry.statuses.some((s) => statuses.includes(s)))

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div ref={mapContainer} className="w-full h-full rounded-xl overflow-hidden shadow-2xl" />
      {legend.length > 0 && (
        <ul ref={legendRef} className="absolute top-3 left-3 right-3 z-10 w-fit flex flex-wrap gap-x-3 gap-y-0.5 bg-black/70 rounded px-2.5 py-1 text-[11px] text-gray-300">
          {bands && <li className="text-gray-400">Last measured PM2.5, µg/m³ (EEA index bands):</li>}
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
}

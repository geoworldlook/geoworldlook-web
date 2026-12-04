/**
 * Status colours shared by the live maps and the readings lists. The status comes from the "status" property that
 * each project writes into its published GeoJSON (data contract unchanged).
 */
export const STATUS_COLOR: Record<string, string> = {
  better: '#34d399',
  confirmed: '#34d399',
  stable: '#34d399',
  similar: '#9ca3af',
  partly: '#fbbf24',
  worse: '#f87171',
  'not confirmed': '#f87171',
  unstable: '#f87171',
  insufficient: '#4b5563',
}

export const UNKNOWN_STATUS_COLOR = '#4b5563'

/** Legend entries in display order: one per colour. */
export const STATUS_LEGEND: { color: string; label: string; statuses: string[] }[] = [
  { color: '#34d399', label: 'confirmed', statuses: ['better', 'confirmed', 'stable'] },
  { color: '#9ca3af', label: 'no clear difference', statuses: ['similar'] },
  { color: '#fbbf24', label: 'partly', statuses: ['partly'] },
  { color: '#f87171', label: 'not confirmed', statuses: ['worse', 'not confirmed', 'unstable'] },
  { color: '#4b5563', label: 'too little data', statuses: ['insufficient'] },
]

/**
 * Air Check: dot colour = last measured daily PM2.5, in the bands of the European Air Quality Index (EEA, 2024 revision).
 * Each point carries its own "color" and "reading_band" in the published GeoJSON (air-check 1.4.0); this list only
 * gives the legend its order and ranges. The colours are the same as in air-check/aircheck/config.py (PM25_BANDS).
 */
export const PM25_BANDS: { key: string; label: string; range: string; color: string }[] = [
  { key: 'good', label: 'Good', range: '0–5', color: '#50f0e6' },
  { key: 'fair', label: 'Fair', range: '5–15', color: '#50ccaa' },
  { key: 'moderate', label: 'Moderate', range: '15–50', color: '#f0e641' },
  { key: 'poor', label: 'Poor', range: '50–90', color: '#ff5050' },
  { key: 'very_poor', label: 'Very poor', range: '90–140', color: '#960032' },
  { key: 'extremely_poor', label: 'Extremely poor', range: '> 140', color: '#7d2181' },
  { key: 'no_data', label: 'No recent measurement', range: '', color: '#8a8f88' },
]

/** Dot colour for one feature: its own "color" (a hex value) if it has one, otherwise the colour of its status. */
export function featureColor(properties: Record<string, unknown>): string {
  const own = properties.color
  if (typeof own === 'string' && /^#[0-9a-fA-F]{6}$/.test(own)) return own
  return STATUS_COLOR[String(properties.status ?? '')] ?? UNKNOWN_STATUS_COLOR
}

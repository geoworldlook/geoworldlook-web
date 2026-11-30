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

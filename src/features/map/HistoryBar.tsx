"use client"

import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { dayCount, dayIndex, formatDay, isoDay, reanalysisFor, reanalysisYears, type History, type Reanalysis } from './history'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** First day of each month in the history, for the "jump to month" list. */
function monthOptions(h: History): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = []
  let [y, m] = h.start.slice(0, 7).split('-').map(Number)
  const [ey, em] = h.end.slice(0, 7).split('-').map(Number)
  while (y < ey || (y === ey && m <= em)) {
    out.push({ value: `${y}-${String(m).padStart(2, '0')}`, label: `${MONTHS[m - 1]} ${y}` })
    m += 1
    if (m > 12) { m = 1; y += 1 }
  }
  return out
}

const button = 'shrink-0 rounded border border-white/10 px-2 py-1 text-xs text-gray-300 hover:border-emerald-400/40 hover:text-white disabled:opacity-40'

/**
 * Time slider under the Air Check map. `day` = null shows the latest readings (the live map); any other value is a
 * day of the history (0 = `start`). The last slider position is "latest", as in the Air Check panel.
 */
export default function HistoryBar({
  history,
  day,
  onDay,
  playing,
  onPlay,
  reanalysis,
  showBackground,
  onShowBackground,
  backgroundError,
}: {
  history: History
  day: number | null
  onDay: (day: number | null) => void
  playing: boolean
  onPlay: () => void
  reanalysis: Reanalysis | null
  showBackground: boolean
  onShowBackground: (show: boolean) => void
  backgroundError: string | null
}) {
  const n = dayCount(history)
  const latest = day === null
  const iso = latest ? null : isoDay(history, day)
  const go = (i: number) => onDay(i >= n - 1 ? null : Math.max(0, i))
  const preliminary = history.verified_until !== null && (iso === null || iso > history.verified_until)
  const background = reanalysis && iso ? reanalysisFor(reanalysis, iso) : null
  const years = reanalysis ? reanalysisYears(reanalysis) : []
  const agreement = background ? reanalysis?.years[background.year]?.vs_stations : undefined

  return (
    <div className="space-y-2 text-xs text-gray-400">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={button} onClick={() => go((day ?? n - 1) - 1)} aria-label="previous day" disabled={day === 0}>
          <ChevronLeft size={14} />
        </button>
        <input
          type="range"
          min={0}
          max={n - 1}
          step={1}
          value={day ?? n - 1}
          onChange={(e) => go(Number(e.target.value))}
          aria-label="day shown on the map"
          className="flex-1 min-w-[140px] accent-emerald-400"
        />
        <button type="button" className={button} onClick={() => go((day ?? n - 1) + 1)} aria-label="next day" disabled={latest}>
          <ChevronRight size={14} />
        </button>
        <span className="shrink-0 min-w-[84px] text-sm font-medium text-white" aria-live="polite">
          {latest ? 'Latest' : formatDay(iso as string)}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select
          className={`${button} bg-[#111]`}
          aria-label="jump to month"
          value={(iso ?? history.end).slice(0, 7)}
          onChange={(e) => go(dayIndex(history, `${e.target.value}-01`))}
        >
          {monthOptions(history).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
        <button type="button" className={`${button} inline-flex items-center gap-1`} onClick={onPlay}>
          {playing ? <Pause size={12} /> : <Play size={12} />}
          {playing ? 'Stop' : 'Play'}
        </button>
        <button type="button" className={button} onClick={() => onDay(null)} disabled={latest}>
          Latest
        </button>
        {reanalysis && (
          <label className={`basis-full inline-flex items-center gap-1.5 ${background ? 'text-gray-300' : 'text-gray-600'}`}>
            <input
              type="checkbox"
              className="accent-emerald-400"
              checked={showBackground}
              disabled={!background}
              onChange={(e) => onShowBackground(e.target.checked)}
            />
            <span>
              Model background (CAMS reanalysis, not a measurement)
              {!background && ` · ${years.length === 0 ? 'no days available yet' : latest ? 'pick a day on the slider' : `available for ${years.join(', ')}`}`}
            </span>
          </label>
        )}
      </div>
      <p className="leading-relaxed">
        {latest
          ? `Dots: the last measured daily mean PM2.5 at each station (grey if older than 4 days). Move the slider to see any day since ${formatDay(history.start)}.`
          : 'Dots: the measured daily mean PM2.5 at each station on this day. Grey = no valid measurement that day; nothing is filled in.'}
        {preliminary && ` Measurements after ${formatDay(history.verified_until as string)} are preliminary (not yet verified by the national networks).`}
      </p>
      {showBackground && background && reanalysis && (
        <p className="leading-relaxed text-gray-500">
          {reanalysis.label} {background.type.startsWith('validated') ? 'Validated' : 'Interim'} reanalysis for {background.year}, in the same colour bands as the dots.
          {agreement && agreement.n > 0 && typeof agreement.r === 'number' && typeof agreement.bias === 'number' && (
            <> Against the stations in {background.year}: r = {agreement.r}, mean difference {agreement.bias > 0 ? '+' : ''}{agreement.bias} µg/m³ (not an independent check: the station data are assimilated).</>
          )}{' '}
          <span className="text-gray-600">{reanalysis.attribution}</span>
        </p>
      )}
      {backgroundError && <p className="text-red-400">Model background could not be loaded ({backgroundError})</p>}
    </div>
  )
}

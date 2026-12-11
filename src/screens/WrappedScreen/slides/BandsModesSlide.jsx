// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { forwardRef } from 'react'
import { G, Path, Rect, Text as SvgText } from 'react-native-svg'
import { fmtFreq, fmtNumber, fmtPercent } from '@ham2k/lib-format-tools'
import { EXTENDED_BANDS } from '@ham2k/lib-operation-data'

import { bottomBlockBaseline, END_BEARING, FONTS, Reveal, SLIDE_WIDTH, SlideCanvas } from '../components/SlideCanvas'

const COLORS = ['#0F5257', '#062A30']
const HEAT = '#FFD23F'

// Each band is a strip of the dial, its edges the widest any region allows, in kHz
const BAND_EDGES = {
  '160m': [1800, 2000],
  '80m': [3500, 4000],
  '60m': [5250, 5450], // The UK's channels start at 5258.5
  '40m': [7000, 7300],
  '30m': [10100, 10150],
  '20m': [14000, 14350],
  '17m': [18068, 18168],
  '15m': [21000, 21450],
  '12m': [24890, 24990],
  '10m': [28000, 29700],
  '6m': [50000, 54000],
  '2m': [144000, 148000],
  '1.25m': [222000, 225000],
  '70cm': [420000, 450000]
}

const CHART = { top: 560, height: 840, maxRows: 10, maxPitch: 130, barX: 250, barRight: 860, binWidth: 5 }
// The busiest frequency's marker and label, in the gap under each band's strip
const NOTE = { size: 26, marker: 10, gap: 4 }
const PERCENT_RIGHT = SLIDE_WIDTH - 90
// Busier slots are brighter; four steps keep it to four paths a band
const HEAT_LEVELS = [0.3, 0.5, 0.75, 1]

// The mode family's QSOs, and who that makes you. Families are PoLo's: USB, LSB, AM, FM and
// digital voice are all phone, FT8, RTTY and friends are data.
function modeFamilyText (family, count, t) {
  if (family === 'CW') {
    return [t('screens.wrapped.bandsModes.cwLine', '{{fmtCount}} CW QSOs make you', { count, fmtCount: fmtNumber(count) }), t('screens.wrapped.bandsModes.persona.CW', 'a CW connoisseur')]
  }
  if (family === 'PHONE') {
    return [t('screens.wrapped.bandsModes.phoneLine', '{{fmtCount}} phone QSOs make you', { count, fmtCount: fmtNumber(count) }), t('screens.wrapped.bandsModes.persona.voice', 'a voice of the airwaves')]
  }
  return [t('screens.wrapped.bandsModes.dataLine', '{{fmtCount}} digital QSOs make you', { count, fmtCount: fmtNumber(count) }), t('screens.wrapped.bandsModes.persona.digital', 'a digital whisperer')]
}

// The busiest bands, up to ten, in dial order
function chartBands (bands) {
  return bands.slice(0, CHART.maxRows).sort((a, b) => EXTENDED_BANDS.indexOf(a.key) - EXTENDED_BANDS.indexOf(b.key))
}

// The band's QSOs as vertical strokes across its strip, one slot per `binWidth`, grouped by
// how busy each slot was so the strip reads as a one-line heat map
function frequencyEntries (frequencies) {
  return Object.entries(frequencies || {}).map(([khz, count]) => [Number(khz), count])
}

// The kHz the strip spans: the band's edges, or for a band without known edges, the QSOs' own spread
function bandSpan (entries, band) {
  return BAND_EDGES[band] ?? [Math.min(...entries.map(e => e[0])) - 1, Math.max(...entries.map(e => e[0])) + 1]
}

function heatPaths (frequencies, band, y, height) {
  const entries = frequencyEntries(frequencies)
  if (entries.length === 0) return []
  const [low, high] = bandSpan(entries, band)
  const bins = Math.floor((CHART.barRight - CHART.barX) / CHART.binWidth)
  const counts = Array(bins).fill(0)
  for (const [khz, count] of entries) {
    if (khz < low || khz > high) continue
    counts[Math.min(bins - 1, Math.floor(((khz - low) / (high - low)) * bins))] += count
  }
  const max = Math.max(...counts)
  if (max === 0) return []
  const paths = HEAT_LEVELS.map(() => '')
  counts.forEach((count, i) => {
    if (!count) return
    const level = Math.min(HEAT_LEVELS.length, Math.ceil(Math.sqrt(count / max) * HEAT_LEVELS.length)) - 1
    paths[level] += `M${CHART.barX + (i + 0.5) * CHART.binWidth} ${y}v${height}`
  })
  return paths.map((d, level) => ({ d, opacity: HEAT_LEVELS[level] })).filter(path => path.d)
}

// The kHz with the most QSOs on the band, where it falls along the strip, and its label: the
// frequency, and how many QSOs were made on it. Nothing for a band with no frequencies logged.
function busiestFrequency (frequencies, band, t) {
  const entries = frequencyEntries(frequencies)
  if (entries.length === 0) return undefined
  const [khz, count] = entries.reduce((best, entry) => entry[1] > best[1] ? entry : best)
  const [low, high] = bandSpan(entries, band)
  if (khz < low || khz > high) return undefined
  const x = CHART.barX + ((khz - low) / (high - low)) * (CHART.barRight - CHART.barX)
  const label = t('screens.wrapped.bandsModes.busiest', '{{freq}} · {{fmtCount}} QSOs', { freq: fmtFreq(khz), count, fmtCount: fmtNumber(count) })
  // Roughly how wide the label runs, so it can be kept within the strip's ends
  const halfWidth = label.length * NOTE.size * 0.27
  const labelX = Math.min(Math.max(x, CHART.barX + halfWidth), CHART.barRight - halfWidth)
  return { x, label, labelX }
}

function percentText (fraction) {
  return fraction < 0.005 ? '<1%' : fmtPercent(fraction, 'integer')
}

export const BandsModesSlide = forwardRef(function BandsModesSlide ({ stats, call, active, t }, ref) {
  const topBand = stats.bands[0]
  const topFamily = stats.modeFamilies[0]
  const [modeLine, persona] = modeFamilyText(topFamily.key, topFamily.count, t)

  const rows = chartBands(stats.bands)
  const pitch = Math.min(CHART.maxPitch, CHART.height / rows.length)
  const barHeight = Math.round(pitch * 0.45)
  const labelSize = Math.round(Math.min(46, barHeight * 0.9 + 8))
  const chartBottom = CHART.top + rows.length * pitch
  const modeY = bottomBlockBaseline(chartBottom, 54, 100)

  return (
    <SlideCanvas ref={ref} colors={COLORS} call={call} year={stats.year}>
      <Reveal active={active}>
        <SvgText x={90} y={300} fontFamily={FONTS.body} fontSize={58} fill="#FFFFFF">
          {t('screens.wrapped.bandsModes.kicker', 'Your home on the dial was')}
        </SvgText>
        <SvgText x={90} y={460} fontFamily={FONTS.title} fontSize={170} fill={HEAT}>
          {topBand.key}
        </SvgText>
      </Reveal>

      {rows.map((band, i) => {
        const barY = CHART.top + i * pitch + 6
        const baseline = barY + barHeight / 2 + labelSize * 0.36
        const color = band.key === topBand.key ? HEAT : '#FFFFFF'
        const busiest = busiestFrequency(stats.bandFrequencies?.[band.key], band.key, t)
        const markerY = barY + barHeight + 2
        return (
          <Reveal key={band.key} active={active} delay={500 + i * 120}>
            <SvgText x={90} y={baseline} fontFamily={FONTS.bold} fontSize={labelSize} fill={color}>
              {band.key}
            </SvgText>
            <Rect x={CHART.barX} y={barY} width={CHART.barRight - CHART.barX} height={barHeight} rx={8} fill="#FFFFFF" fillOpacity={0.1} />
            <G>
              {heatPaths(stats.bandFrequencies?.[band.key], band.key, barY + 6, barHeight - 12).map(path => (
                <Path key={path.opacity} d={path.d} stroke={HEAT} strokeOpacity={path.opacity} strokeWidth={CHART.binWidth * 0.7} />
              ))}
            </G>
            <SvgText x={PERCENT_RIGHT + labelSize * END_BEARING} y={baseline} textAnchor="end" fontFamily={FONTS.bold} fontSize={labelSize} fill={color}>
              {percentText(band.count / stats.qsoCount)}
            </SvgText>
            {busiest && (
              <>
                <Path d={`M${busiest.x} ${markerY}l${-NOTE.marker * 0.7} ${NOTE.marker}h${NOTE.marker * 1.4}z`} fill={HEAT} />
                <SvgText x={busiest.labelX} y={markerY + NOTE.marker + NOTE.gap + NOTE.size * 0.75} textAnchor="middle" fontFamily={FONTS.body} fontSize={NOTE.size} fill="#FFFFFF" fillOpacity={0.8}>
                  {busiest.label}
                </SvgText>
              </>
            )}
          </Reveal>
        )
      })}

      <Reveal active={active} delay={1800}>
        <SvgText x={90} y={modeY} fontFamily={FONTS.body} fontSize={54} fill="#FFFFFF">
          {modeLine}
        </SvgText>
        <SvgText x={90} y={modeY + 100} fontFamily={FONTS.title} fontSize={76} fill="#3DDC97">
          {persona}
        </SvgText>
      </Reveal>
    </SlideCanvas>
  )
})

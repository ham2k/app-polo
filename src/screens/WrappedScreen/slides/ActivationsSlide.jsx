// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { forwardRef } from 'react'
import { G, Path } from 'react-native-svg'
import { fmtNumber } from '@ham2k/lib-format-tools'

import { Reveal } from '../components/SlideCanvas'
import { ProgramSlide, programIcon, programName } from '../components/ProgramSlide'
import { ACTIVITY_ICON_PATHS } from '../components/activityIcons'

const COLORS = ['#2D6A4F', '#081C15']
// One ink per program, in the order the slide lists them
const INKS = ['#95D5B2', '#FFD23F', '#FFFFFF', '#9EE6C9', '#FFB870']

// The picture's band, between the line under the number and the other programs
const BAND = { top: 760, bottom: 1220 }
const ROW_GAP = 105
// NumberWithUnit's count-up, which the icons keep pace with, and how many steps they come in at most
const COUNT = { delay: 300, duration: 1400 }
const MAX_BATCHES = 20

// Only complete activations count, as each program scores them
export const ActivationsSlide = forwardRef(function ActivationsSlide ({ stats, call, active, t }, ref) {
  return (
    <ProgramSlide
      ref={ref} call={call} year={stats.year} active={active} t={t}
      summaries={stats.activations} colors={COLORS} accent="#95D5B2"
      kicker={t('screens.wrapped.activations.kicker', 'You went out and activated')}
      countLine={main => t('screens.wrapped.activations.countLine', 'in {{fmtCount}} complete {{program}} activations', { count: main.count, fmtCount: fmtNumber(main.count), program: programName(main.program) })}
      picture={<Places summaries={stats.activations} active={active} />}
      favoriteTitle={t('screens.wrapped.activations.favorite', 'Your favorite spot')}
      favoriteCount={count => t('screens.wrapped.activations.favoriteCount', '{{fmtCount}} activations', { count, fmtCount: fmtNumber(count) })}
    />
  )
})

// One icon per place activated, each in its program's icon (the extension's own), in rows
// that fill out as the count grows
function Places ({ summaries, active }) {
  const places = summaries
    .flatMap((summary, i) => Array.from({ length: summary.refCount }, () => ({ program: summary.program, color: INKS[i % INKS.length] })))
    .slice(0, 60)
  const rows = places.length <= 8 ? 1 : places.length <= 20 ? 2 : places.length <= 40 ? 3 : 4
  const size = places.length <= 8 ? 120 : places.length <= 20 ? 100 : 80
  const height = (rows - 1) * ROW_GAP + size
  const firstTop = BAND.top + (BAND.bottom - BAND.top - height) / 2

  let seed = 11
  const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
  // Shuffled, so each program's places mix with the others' instead of bunching up together
  for (let i = places.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [places[i], places[j]] = [places[j], places[i]]
  }

  // Laid out row by row, but revealed in the shuffled order, so they pop up all over and keep
  // pace with the number counting up above them (same timing as NumberWithUnit's count)
  const laidOut = places.map((place, index) => ({ ...place, index, row: index % rows }))
  const icons = Array.from({ length: rows }, (_, row) => {
    const inRow = laidOut.filter(place => place.row === row)
    const spacing = 900 / inRow.length
    return inRow.map((place, i) => {
      // Scattered rather than lined up: nudged around their spot, a little bigger or
      // smaller, a little tilted
      const x = 90 + spacing * (i + 0.5) + (random() - 0.5) * spacing * 0.6 + (row % 2 ? spacing / 4 : 0)
      const y = firstTop + size / 2 + row * ROW_GAP + (random() - 0.5) * ROW_GAP * 0.5
      const scale = (size / 24) * (0.8 + random() * 0.4)
      const angle = (random() - 0.5) * 24
      return { ...place, transform: `translate(${x} ${y}) rotate(${angle}) scale(${scale}) translate(-12 -12)` }
    })
  }).flat()

  const batches = Math.min(icons.length, MAX_BATCHES)
  return Array.from({ length: batches }, (_, batch) => {
    const inBatch = icons.filter(icon => Math.floor((icon.index * batches) / icons.length) === batch)
    return (
      <Reveal key={batch} active={active} delay={countReachedAt((batch + 1) / batches)}>
        {inBatch.map(icon => (
          <G key={icon.index} transform={icon.transform}>
            <Path d={ACTIVITY_ICON_PATHS[programIcon(icon.program)] ?? ACTIVITY_ICON_PATHS['map-outline']} fill={icon.color} />
          </G>
        ))}
      </Reveal>
    )
  })
}

// When useCountUp, eased out over COUNT.duration after COUNT.delay, gets `fraction` of the way
function countReachedAt (fraction) {
  return COUNT.delay + (1 - Math.cbrt(1 - fraction)) * COUNT.duration
}

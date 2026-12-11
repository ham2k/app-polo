// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { forwardRef } from 'react'
import { G, Rect, Text as SvgText } from 'react-native-svg'
import { fmtNumber } from '@ham2k/lib-format-tools'

import { FONTS, Reveal, SLIDE_WIDTH } from '../components/SlideCanvas'
import { ProgramSlide, programName } from '../components/ProgramSlide'

const COLORS = ['#C4661F', '#3A1A08']
const INKS = ['#FFD23F', '#FFFFFF', '#FFE3C2', '#9EE6C9']
// A page of up to nine stamps, clear of the line above it (700) and the other programs below (1290)
const STAMP = { width: 250, height: 118, columns: 3, pitchX: 295, pitchY: 130, centerY: 965 }

export const HuntingSlide = forwardRef(function HuntingSlide ({ stats, call, active, t }, ref) {
  const stamps = stats.hunted
    .flatMap(summary => summary.topRefs.map(ref => ({ ...ref, program: summary.program })))
    .sort((a, b) => b.count - a.count)
    .slice(0, 9)

  return (
    <ProgramSlide
      ref={ref} call={call} year={stats.year} active={active} t={t}
      summaries={stats.hunted} colors={COLORS} accent="#FFB870"
      kicker={t('screens.wrapped.hunting.kicker', 'From the other end, you hunted')}
      countLine={main => t('screens.wrapped.hunting.countLine', 'in {{fmtCount}} {{program}} QSOs', { count: main.count, fmtCount: fmtNumber(main.count), program: programName(main.program) })}
      picture={<Stamps stamps={stamps} active={active} />}
      favoriteTitle={t('screens.wrapped.hunting.favorite', 'The one you kept coming back to')}
      favoriteCount={count => t('screens.wrapped.hunting.favoriteCount', '{{fmtCount}} QSOs', { count, fmtCount: fmtNumber(count) })}
    />
  )
})

// The references hunted most, as stamps collected on a passport page, a little askew
function Stamps ({ stamps, active }) {
  let seed = 5
  const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
  const rows = Math.ceil(stamps.length / STAMP.columns)

  return stamps.map((stamp, i) => {
    const row = Math.floor(i / STAMP.columns)
    const inRow = Math.min(STAMP.columns, stamps.length - row * STAMP.columns)
    const x = SLIDE_WIDTH / 2 + (i % STAMP.columns - (inRow - 1) / 2) * STAMP.pitchX + (random() - 0.5) * 24
    const y = STAMP.centerY + (row - (rows - 1) / 2) * STAMP.pitchY + (random() - 0.5) * 20
    const angle = (random() - 0.5) * 14
    const ink = INKS[i % INKS.length]
    // Long references shrink to fit; Roboto Mono is 0.6em a character
    const refSize = Math.min(36, (STAMP.width - 30) / (stamp.key.length * 0.6))
    return (
      <Reveal key={`${stamp.program}-${stamp.key}`} active={active} delay={900 + i * 120}>
        <G transform={`translate(${x} ${y}) rotate(${angle})`}>
          <Rect x={-STAMP.width / 2} y={-STAMP.height / 2} width={STAMP.width} height={STAMP.height} rx={14} fill={ink} fillOpacity={0.08} stroke={ink} strokeWidth={5} />
          <Rect x={-STAMP.width / 2 + 10} y={-STAMP.height / 2 + 10} width={STAMP.width - 20} height={STAMP.height - 20} rx={8} fill="none" stroke={ink} strokeOpacity={0.6} strokeWidth={2} strokeDasharray="8 6" />
          <SvgText x={0} y={-12} textAnchor="middle" fontFamily={FONTS.bold} fontSize={24} fill={ink}>
            {programName(stamp.program)}
          </SvgText>
          <SvgText x={0} y={30} textAnchor="middle" fontFamily={FONTS.monoBold} fontSize={refSize} fill={ink}>
            {stamp.key}
          </SvgText>
        </G>
      </Reveal>
    )
  })
}

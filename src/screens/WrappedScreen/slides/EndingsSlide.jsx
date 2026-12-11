// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { forwardRef } from 'react'
import { G, Rect, Text as SvgText } from 'react-native-svg'
import { fmtNumber } from '@ham2k/lib-format-tools'

import { bottomBlockBaseline, FONTS, Reveal, SLIDE_WIDTH, SlideCanvas, titleInk } from '../components/SlideCanvas'

const COLORS = ['#D81B60', '#3B0918']
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const TILE = { width: 132, height: 150, gap: 18, columns: 6, top: 540 }
// Naming every missing letter only reads well while there are a few
const MISSING_NAMED = 8

export const EndingsSlide = forwardRef(function EndingsSlide ({ stats, call, active, t }, ref) {
  const { endings } = stats
  const count = Object.keys(endings).length
  const missing = LETTERS.filter(letter => !endings[letter])
  const numberInk = titleInk(String(count), 150)
  const rows = Math.ceil(LETTERS.length / TILE.columns)
  const verdictY = bottomBlockBaseline(TILE.top + rows * (TILE.height + TILE.gap) - TILE.gap, 54, missing.length > 0 ? 80 : 0)

  return (
    <SlideCanvas ref={ref} colors={COLORS} call={call} year={stats.year}>
      <Reveal active={active}>
        <SvgText x={90} y={280} fontFamily={FONTS.body} fontSize={58} fill="#FFFFFF">
          {missing.length === 0
            ? t('screens.wrapped.endings.kickerAll', 'Calls ending in every letter,')
            : t('screens.wrapped.endings.kicker', 'You worked calls ending in')}
        </SvgText>
        {missing.length === 0 ? (
          <SvgText x={90} y={440} fontFamily={FONTS.title} fontSize={150} fill="#FFD23F">
            {t('screens.wrapped.endings.aToZ', 'A to Z')}
          </SvgText>
        ) : (
          <>
            <SvgText x={90} y={440} fontFamily={FONTS.title} fontSize={150} fill="#FFD23F">{count}</SvgText>
            <SvgText x={90 + numberInk.advance + 20} y={440} fontFamily={FONTS.bold} fontSize={64} fill="#FFFFFF">
              {t('screens.wrapped.endings.ofLetters', 'of {{total}} letters', { total: LETTERS.length })}
            </SvgText>
          </>
        )}
      </Reveal>

      {Array.from({ length: rows }, (_, row) => {
        const letters = LETTERS.slice(row * TILE.columns, (row + 1) * TILE.columns)
        // A short last row is centered under the others
        const left = (SLIDE_WIDTH - letters.length * TILE.width - (letters.length - 1) * TILE.gap) / 2
        return (
          <Reveal key={row} active={active} delay={500 + row * 150}>
            {letters.map((letter, i) => (
              <Tile key={letter} letter={letter} call={endings[letter]} x={left + i * (TILE.width + TILE.gap)} y={TILE.top + row * (TILE.height + TILE.gap)} />
            ))}
          </Reveal>
        )
      })}

      <Reveal active={active} delay={1600}>
        <SvgText x={90} y={verdictY} fontFamily={FONTS.bold} fontSize={54} fill="#FFD23F">
          {missing.length === 0
            ? t('screens.wrapped.endings.all', 'Every single one.')
            : missing.length <= MISSING_NAMED
              ? t('screens.wrapped.endings.missing', 'Still missing: {{letters}}', { letters: missing.join(', ') })
              : t('screens.wrapped.endings.missingCount', '{{fmtCount}} letters still to find', { count: missing.length, fmtCount: fmtNumber(missing.length) })}
        </SvgText>
        {missing.length > 0 && (
          <SvgText x={90} y={verdictY + 80} fontFamily={FONTS.body} fontSize={46} fill="#FFFFFF" fillOpacity={0.85}>
            {t('screens.wrapped.endings.nextYear', 'Something to chase next year')}
          </SvgText>
        )}
      </Reveal>
    </SlideCanvas>
  )
})

// A letter, lit with the call worked most that ends in it, or left dim
function Tile ({ letter, call, x, y }) {
  // Long calls shrink to fit the tile; Roboto Mono is 0.6em a character
  const callSize = call && Math.min(26, (TILE.width - 12) / (call.length * 0.6))
  return (
    <G>
      <Rect
        x={x} y={y} width={TILE.width} height={TILE.height} rx={18}
        fill="#FFFFFF" fillOpacity={call ? 0.16 : 0} stroke="#FFFFFF" strokeOpacity={call ? 0.5 : 0.25} strokeWidth={3}
        strokeDasharray={call ? undefined : '10 8'}
      />
      <SvgText x={x + TILE.width / 2} y={y + 86} textAnchor="middle" fontFamily={FONTS.title} fontSize={76} fill="#FFFFFF" fillOpacity={call ? 1 : 0.3}>
        {letter}
      </SvgText>
      {call && (
        <SvgText x={x + TILE.width / 2} y={y + 128} textAnchor="middle" fontFamily={FONTS.monoBold} fontSize={callSize} fill="#FFD23F">
          {call}
        </SvgText>
      )}
    </G>
  )
}

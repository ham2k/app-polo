// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { forwardRef } from 'react'
import { Text as SvgText } from 'react-native-svg'
import { fmtNumber } from '@ham2k/lib-format-tools'

import { bottomBlockBaseline, FONTS, NumberWithUnit, Reveal, SlideCanvas } from '../components/SlideCanvas'

const COLORS = ['#FF5E5B', '#7A1F5C']
const MINUTES_IN_YEAR = 365 * 24 * 60

export const TotalsSlide = forwardRef(function TotalsSlide ({ stats, call, active, t }, ref) {
  const hours = Math.floor(stats.onAirMinutes / 60)
  const everyMinutes = Math.round(MINUTES_IN_YEAR / stats.qsoCount)
  const every = everyMinutes < 120
    ? t('screens.wrapped.totals.everyMinutes', '{{fmtCount}} minutes', { count: everyMinutes, fmtCount: fmtNumber(everyMinutes) })
    : t('screens.wrapped.totals.everyHours', '{{fmtCount}} hours', { count: Math.round(everyMinutes / 60), fmtCount: fmtNumber(Math.round(everyMinutes / 60)) })

  const everyY = bottomBlockBaseline(1340, 58, 80)

  return (
    <SlideCanvas ref={ref} colors={COLORS} call={call} year={stats.year}>
      <Reveal active={active}>
        <SvgText x={90} y={460} fontFamily={FONTS.body} fontSize={60} fill="#FFFFFF">
          {t('screens.wrapped.totals.kicker', 'This year you logged')}
        </SvgText>
      </Reveal>
      <NumberWithUnit
        centered value={stats.qsoCount} active={active} unit={t('screens.wrapped.totals.qsos', 'QSOs')}
        y={760} fontSize={280} color="#FFFFFF" unitY={920} unitFontSize={80} unitColor="#FFD23F"
      />
      <Reveal active={active} delay={1600}>
        <SvgText x={90} y={1160} fontFamily={FONTS.body} fontSize={54} fill="#FFFFFF">
          {t('screens.wrapped.totals.operations', 'in {{fmtCount}} operations', { count: stats.operationCount, fmtCount: fmtNumber(stats.operationCount) })}
        </SvgText>
        <SvgText x={90} y={1250} fontFamily={FONTS.body} fontSize={54} fill="#FFFFFF">
          {t('screens.wrapped.totals.days', 'on {{fmtCount}} different days', { count: stats.activeDays, fmtCount: fmtNumber(stats.activeDays) })}
        </SvgText>
        <SvgText x={90} y={1340} fontFamily={FONTS.body} fontSize={54} fill="#FFFFFF">
          {/* Scattered single contacts add up to little time on the air; under an hour, say minutes */}
          {hours > 0
            ? t('screens.wrapped.totals.hours', 'over {{fmtCount}} hours on the air', { count: hours, fmtCount: fmtNumber(hours) })
            : stats.onAirMinutes > 0
              ? t('screens.wrapped.totals.minutes', 'over {{fmtCount}} minutes on the air', { count: stats.onAirMinutes, fmtCount: fmtNumber(stats.onAirMinutes) })
              : ''}
        </SvgText>
      </Reveal>
      <Reveal active={active} delay={2400}>
        <SvgText x={90} y={everyY} fontFamily={FONTS.bold} fontSize={58} fill="#FFD23F">
          {t('screens.wrapped.totals.every', 'That\'s one QSO every {{every}},', { every })}
        </SvgText>
        <SvgText x={90} y={everyY + 80} fontFamily={FONTS.bold} fontSize={58} fill="#FFD23F">
          {t('screens.wrapped.totals.allYear', 'all year long.')}
        </SvgText>
      </Reveal>
    </SlideCanvas>
  )
})

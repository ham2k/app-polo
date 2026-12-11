// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { forwardRef } from 'react'
import { Text as SvgText } from 'react-native-svg'
import { fmtNumber } from '@ham2k/lib-format-tools'

import { bottomBlockBaseline, FONTS, NumberWithUnit, Reveal, SlideCanvas } from '../components/SlideCanvas'

const COLORS = ['#7B2CBF', '#240046']

export const PeopleSlide = forwardRef(function PeopleSlide ({ stats, call, active, t }, ref) {
  const [bestie, ...rest] = stats.topCalls
  const regulars = rest.filter(regular => regular.count > 1)
  const regularsY = bottomBlockBaseline(1080, 44, 80 + (regulars.length - 1) * 78)

  return (
    <SlideCanvas ref={ref} colors={COLORS} call={call} year={stats.year}>
      <Reveal active={active}>
        <SvgText x={90} y={300} fontFamily={FONTS.body} fontSize={58} fill="#FFFFFF">
          {t('screens.wrapped.people.kicker', 'You worked')}
        </SvgText>
      </Reveal>
      <NumberWithUnit
        value={stats.uniqueCalls} unit={t('screens.wrapped.people.stations', 'different stations', { count: stats.uniqueCalls })} active={active}
        y={520} fontSize={200} color="#E0AAFF" unitY={610} unitFontSize={64}
      />
      {stats.onceCalls > 0 && (
        <Reveal active={active} delay={600}>
          <SvgText x={90} y={700} fontFamily={FONTS.body} fontSize={50} fill="#FFFFFF" fillOpacity={0.85}>
            {t('screens.wrapped.people.once', '{{fmtCount}} of them just once', { count: stats.onceCalls, fmtCount: fmtNumber(stats.onceCalls) })}
          </SvgText>
        </Reveal>
      )}

      {/* A single QSO doesn't make a bestie */}
      {bestie?.count > 1 && (
        <Reveal active={active} delay={1200}>
          <SvgText x={90} y={860} fontFamily={FONTS.body} fontSize={54} fill="#FFFFFF">
            {t('screens.wrapped.people.bestie', 'Your bestie on the air')}
          </SvgText>
          <SvgText x={90} y={1000} fontFamily={FONTS.monoBold} fontSize={130} fill="#FFD23F">
            {bestie.key}
          </SvgText>
          <SvgText x={90} y={1080} fontFamily={FONTS.bold} fontSize={54} fill="#FFFFFF">
            {t('screens.wrapped.people.together', '{{fmtCount}} QSOs together', { count: bestie.count, fmtCount: fmtNumber(bestie.count) })}
          </SvgText>
        </Reveal>
      )}

      {bestie?.count > 1 && regulars.length > 0 && (
        <Reveal active={active} delay={1900}>
          <SvgText x={90} y={regularsY} fontFamily={FONTS.body} fontSize={44} fill="#FFFFFF" fillOpacity={0.8}>
            {t('screens.wrapped.people.regulars', 'Also on your speed dial')}
          </SvgText>
          {regulars.map((regular, i) => (
            <React.Fragment key={regular.key}>
              <SvgText x={90} y={regularsY + 80 + i * 78} fontFamily={FONTS.monoBold} fontSize={54} fill="#FFFFFF">
                {regular.key}
              </SvgText>
              <SvgText x={990} y={regularsY + 80 + i * 78} textAnchor="end" fontFamily={FONTS.body} fontSize={46} fill="#FFFFFF" fillOpacity={0.85}>
                {t('screens.wrapped.people.qsos', '{{fmtCount}} QSOs', { count: regular.count, fmtCount: fmtNumber(regular.count) })}
              </SvgText>
            </React.Fragment>
          ))}
        </Reveal>
      )}
    </SlideCanvas>
  )
})

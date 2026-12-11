// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { forwardRef } from 'react'
import { Circle, Ellipse, Text as SvgText, TSpan } from 'react-native-svg'
import { fmtDistance } from '@ham2k/lib-geo-tools'
import { fmtInteger, fmtOneDecimal } from '@ham2k/lib-format-tools'

import { bottomBlockBaseline, FONTS, NumberWithUnit, Reveal, SLIDE_WIDTH, SlideCanvas } from '../components/SlideCanvas'

const COLORS = ['#0B3C5D', '#071A2B']
const EARTH_KM = 40075
const MOON_KM = 384400
const KM_PER_MILE = 1.609344

// Some big-but-graspable way to picture all those kilometers
function comparison (totalKm, t) {
  if (totalKm >= MOON_KM) {
    return t('screens.wrapped.distance.moon', 'That\'s {{fmtCount}} trips to the Moon', { count: totalKm / MOON_KM, fmtCount: fmtOneDecimal(totalKm / MOON_KM) })
  } else if (totalKm >= EARTH_KM) {
    return t('screens.wrapped.distance.laps', 'That\'s {{fmtCount}} laps around the Earth', { count: totalKm / EARTH_KM, fmtCount: fmtOneDecimal(totalKm / EARTH_KM) })
  } else {
    return t('screens.wrapped.distance.partLap', 'That\'s {{percent}}% of the way around the Earth', { percent: Math.round((totalKm / EARTH_KM) * 100) })
  }
}

export const DistanceSlide = forwardRef(function DistanceSlide ({ stats, call, settings, active, t }, ref) {
  const units = settings?.distanceUnits === 'miles' ? 'miles' : 'km'
  const toUnits = (km) => units === 'miles' ? km / KM_PER_MILE : km
  const { longest } = stats.distance
  const longestY = bottomBlockBaseline(1330, 50, 90)
  const orbits = Math.min(8, Math.ceil(stats.distance.totalKm / EARTH_KM))

  return (
    <SlideCanvas ref={ref} colors={COLORS} call={call} year={stats.year}>
      <Reveal active={active}>
        <SvgText x={90} y={300} fontFamily={FONTS.body} fontSize={58} fill="#FFFFFF">
          {t('screens.wrapped.distance.kicker', 'Your signals traveled')}
        </SvgText>
      </Reveal>
      <NumberWithUnit
        value={Math.round(toUnits(stats.distance.totalKm))} active={active}
        unit={units === 'miles' ? t('screens.wrapped.distance.miles', 'miles') : t('screens.wrapped.distance.km', 'kilometers')}
        y={480} fontSize={150} color="#5BC0EB" unitY={570} unitFontSize={64}
      />

      {Array.from({ length: orbits }, (_, i) => (
        <Reveal key={i} active={active} delay={800 + i * 180}>
          <Ellipse
            cx={SLIDE_WIDTH / 2} cy={960} rx={200 + i * 45} ry={70 + i * 22}
            stroke="#FFD23F" strokeOpacity={0.9 - i * 0.09} strokeWidth={5} strokeDasharray="18 14" fill="none"
          />
        </Reveal>
      ))}
      <Reveal active={active} delay={500}>
        <Circle cx={SLIDE_WIDTH / 2} cy={960} r={130} fill="#3DDC97" />
        <Circle cx={SLIDE_WIDTH / 2 - 40} cy={920} r={45} fill="#0F5257" fillOpacity={0.6} />
        <Circle cx={SLIDE_WIDTH / 2 + 55} cy={1000} r={35} fill="#0F5257" fillOpacity={0.6} />
      </Reveal>

      <Reveal active={active} delay={1800}>
        <SvgText x={SLIDE_WIDTH / 2} y={1330} textAnchor="middle" fontFamily={FONTS.bold} fontSize={58} fill="#FFD23F">
          {comparison(stats.distance.totalKm, t)}
        </SvgText>
      </Reveal>
      {longest && (
        <Reveal active={active} delay={2500}>
          <SvgText x={90} y={longestY} fontFamily={FONTS.body} fontSize={50} fill="#FFFFFF">
            {t('screens.wrapped.distance.longest', 'Your longest QSO reached')}
          </SvgText>
          <SvgText x={90} y={longestY + 90} fontFamily={FONTS.bold} fontSize={64} fill="#FFFFFF">
            <TSpan fontFamily={FONTS.monoBold}>{longest.call}</TSpan>
            <TSpan>{`, ${fmtDistance(toUnits(longest.km), { units })}`}</TSpan>
          </SvgText>
        </Reveal>
      )}
    </SlideCanvas>
  )
})

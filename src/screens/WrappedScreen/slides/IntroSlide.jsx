// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { forwardRef, useEffect } from 'react'
import { G, Path, Text as SvgText } from 'react-native-svg'
import Animated, { cancelAnimation, Easing, useAnimatedProps, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated'

import { fmtNumber } from '@ham2k/lib-format-tools'

import { FONTS, FOOTER, Reveal, SLIDE_WIDTH, SlideCanvas, titleInk } from '../components/SlideCanvas'
import { WRAPPED_MIN_QSOS } from '../../../tools/wrapped/computeWrappedStats'

export const INTRO_COLORS = ['#1B1464', '#0B0B2B']
// `from` is the side each wave sweeps in from, and the way it keeps drifting;
// `seconds` is how long it takes to drift one full wavelength
export const WAVES = [
  { color: '#FFD23F', cycles: 3, amplitude: 90, y: 1250, from: -1, seconds: 9 },
  { color: '#3DDC97', cycles: 5, amplitude: 60, y: 1310, from: 1, seconds: 5 },
  { color: '#FF5E5B', cycles: 8, amplitude: 40, y: 1370, from: -1, seconds: 6 }
]

// Three slides wide, so the wave still spans the screen wherever it is in its drift
function wavePath ({ cycles, amplitude, y }) {
  const points = []
  for (let x = -SLIDE_WIDTH; x <= SLIDE_WIDTH * 2; x += 12) {
    points.push(`${x},${(y + Math.sin((x / SLIDE_WIDTH) * cycles * 2 * Math.PI) * amplitude).toFixed(1)}`)
  }
  return `M${points.join(' L')}`
}

// Where the year's ink starts and ends when centered, so "Your" can line up with its left
// edge and "on the air" with its right
function yearLayout (year) {
  const fontSize = 300
  const ink = titleInk(year, fontSize)
  const x = (SLIDE_WIDTH - ink.left - ink.right) / 2
  return { fontSize, x, left: x + ink.left, right: x + ink.right }
}

// "Swipe up" sits midway between the lowest wave's trough and the footer. Waves only
// drift sideways, so their lowest point never changes. Cap height is Roboto's.
const SWIPE = (() => {
  const fontSize = 50
  const wavesBottom = Math.max(...WAVES.map(wave => wave.y + wave.amplitude)) + 5
  return { fontSize, y: (wavesBottom + FOOTER.y) / 2 + fontSize * 0.711 / 2 }
})()

const AnimatedG = Animated.createAnimatedComponent(G)

// Sweeps in from the side, then drifts forever. A drift of exactly one wavelength
// looks identical to where it started, so the loop never shows a seam.
export function DriftingWave ({ wave, active, delay }) {
  // The path is three slides wide, so it has to start two widths out to be fully off screen
  const offScreen = wave.from * SLIDE_WIDTH * 2
  const entry = useSharedValue(offScreen)
  const drift = useSharedValue(0)
  const wavelength = SLIDE_WIDTH / wave.cycles

  useEffect(() => {
    if (active) {
      entry.value = withDelay(delay, withTiming(0, { duration: 1800, easing: Easing.out(Easing.cubic) }))
      drift.value = withRepeat(withTiming(-wave.from * wavelength, { duration: wave.seconds * 1000, easing: Easing.linear }), -1, false)
    } else {
      cancelAnimation(entry)
      cancelAnimation(drift)
      entry.value = offScreen
      drift.value = 0
    }
  }, [active, delay, entry, drift, wave, wavelength, offScreen])

  // Animate react-native-svg's native `matrix`; see `Reveal` for why not `translateX`
  const animatedProps = useAnimatedProps(() => ({
    matrix: [1, 0, 0, 1, entry.value + drift.value, 0]
  }))

  return (
    <AnimatedG animatedProps={animatedProps}>
      <Path d={wavePath(wave)} stroke={wave.color} strokeWidth={10} fill="none" strokeLinecap="round" />
    </AnimatedG>
  )
}

// While the year is being counted, `progress` (0 to 1) says how far along it is, and the
// line under the waves shows it; once counted, the line says what to do next
function bottomLine (stats, progress, t) {
  if (progress !== undefined) {
    return t('screens.wrapped.intro.counting', 'Tuning in… {{percent}}%', { percent: Math.round(progress * 100) })
  }
  if (stats.error) return t('screens.wrapped.intro.error', 'Your log couldn\'t be read')
  if (!stats.eligible) {
    return t('screens.wrapped.intro.notEnough', 'Wrapped needs {{fmtCount}} QSOs in {{year}}', { count: WRAPPED_MIN_QSOS, fmtCount: fmtNumber(WRAPPED_MIN_QSOS), year: stats.year })
  }
  return t('screens.wrapped.intro.swipe', 'Swipe up to unwrap your year!')
}

export const IntroSlide = forwardRef(function IntroSlide ({ stats, progress, call, active, lift, t }, ref) {
  const year = yearLayout(stats.year)

  return (
    <SlideCanvas ref={ref} colors={INTRO_COLORS} call={call} year={stats.year} lift={lift}>
      <Reveal active={active}>
        <SvgText x={year.left} y={515} fontFamily={FONTS.body} fontSize={96} fill="#FFFFFF">
          {t('screens.wrapped.intro.kicker', 'Your')}
        </SvgText>
        <SvgText x={year.x} y={760} fontFamily={FONTS.title} fontSize={year.fontSize} fill="#FFD23F">
          {stats.year}
        </SvgText>
        {/* The final "r" stops a few units short of its advance width */}
        <SvgText x={year.right + 4} y={870} textAnchor="end" fontFamily={FONTS.body} fontSize={96} fill="#FFFFFF">
          {t('screens.wrapped.intro.onTheAir', 'on the air')}
        </SvgText>
      </Reveal>
      {WAVES.map((wave, i) => (
        <DriftingWave key={wave.color} wave={wave} active={active} delay={400 + i * 250} />
      ))}
      <Reveal active={active} delay={progress === undefined ? 1300 : 300}>
        <SvgText x={SLIDE_WIDTH / 2} y={SWIPE.y} textAnchor="middle" fontFamily={FONTS.body} fontSize={SWIPE.fontSize} fill="#FFFFFF" fillOpacity={0.8}>
          {bottomLine(stats, progress, t)}
        </SvgText>
      </Reveal>
    </SlideCanvas>
  )
})

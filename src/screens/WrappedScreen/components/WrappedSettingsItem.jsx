// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { useMemo, useState } from 'react'
import { Pressable } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop, Text as SvgText } from 'react-native-svg'
import { useTranslation } from 'react-i18next'
import { useIsFocused } from '@react-navigation/native'

import { inWrappedSeason, useWrappedNoticeState } from '../useWrappedNotice'
import { FONTS, SLIDE_WIDTH } from './SlideCanvas'
import { DriftingWave, INTRO_COLORS, WAVES } from '../slides/IntroSlide'

// In dp. Inside, it's drawn in the slides' units across its width, and whatever height that
// makes, so the words and waves are placed as fractions of it.
const ROW_HEIGHT = 84

// Once the home screen's Wrapped notice is gone, closed or opened, Wrapped stays a tap away
// in Settings for the rest of the season, dressed like its first slide
export function WrappedSettingsItem ({ navigation }) {
  const { t } = useTranslation()
  const { year, dismissed } = useWrappedNoticeState()
  // The waves only drift while Settings shows
  const isFocused = useIsFocused()
  const [width, setWidth] = useState()
  const height = width && SLIDE_WIDTH * ROW_HEIGHT / width
  // The intro's waves, small, running under the words. Made once per size: a new wave
  // restarts its drift.
  const waves = useMemo(() => height && WAVES.map((wave, i) => ({ ...wave, y: height * (0.81 + i * 0.055), amplitude: wave.amplitude * 0.16 })), [height])

  if (!dismissed || !inWrappedSeason()) return null

  const title = t('screens.wrapped.settings.title', '{{year}} Wrapped', { year })
  const description = t('screens.wrapped.settings.description', 'Your year in ham radio!')

  return (
    <Pressable
      onPress={() => navigation.navigate('Wrapped')}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${description}`}
      style={{ height: ROW_HEIGHT, marginHorizontal: 16, marginVertical: 8, borderRadius: 12, overflow: 'hidden', backgroundColor: INTRO_COLORS[1] }}
    >
      {width > 0 ? (
        <Svg width="100%" height="100%" viewBox={`0 0 ${SLIDE_WIDTH} ${height}`}>
          <Defs>
            <LinearGradient id="settingsBackground" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={INTRO_COLORS[0]} />
              <Stop offset="1" stopColor={INTRO_COLORS[1]} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={SLIDE_WIDTH} height={height} fill="url(#settingsBackground)" />
          {waves.map((wave, i) => (
            <DriftingWave key={wave.color} wave={wave} active={isFocused} delay={200 + i * 250} />
          ))}
          <SvgText x={48} y={height * 0.42} fontFamily={FONTS.title} fontSize={height * 0.3} fill="#FFD23F">
            {title}
          </SvgText>
          <SvgText x={48} y={height * 0.66} fontFamily={FONTS.body} fontVariantLigatures="none" fontSize={height * 0.17} fill="#FFFFFF">
            {description}
          </SvgText>
        </Svg>
      ) : null}
    </Pressable>
  )
}

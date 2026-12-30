// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React from 'react'
import { useWindowDimensions, View } from 'react-native'
import { Button, IconButton } from 'react-native-paper'
import Svg, { Defs, LinearGradient, Rect, Stop, Text as SvgText } from 'react-native-svg'
import { useTranslation } from 'react-i18next'
import { useIsFocused } from '@react-navigation/native'

import { FONTS, SLIDE_WIDTH } from './SlideCanvas'
import { DriftingWave, INTRO_COLORS, WAVES } from '../slides/IntroSlide'

// Drawn in the same units as the slides, two to one, so text and waves keep their places
// whatever the notice's width
const HEIGHT = SLIDE_WIDTH / 2
// The intro's waves, smaller, in a band between the words and the buttons
const NOTICE_WAVES = WAVES.map((wave, i) => ({ ...wave, y: 300 + i * 26, amplitude: wave.amplitude * 0.38 }))

// The home screen's notice that Wrapped is ready, dressed like Wrapped's first slide
export function WrappedNotice ({ notice, handleAction, handleDismiss, onLayout, maxHeight, maxWidth }) {
  const { t } = useTranslation()
  // The waves only drift while the home screen shows, not under Wrapped or anything else
  const isFocused = useIsFocused()
  // A size of its own: the notice space takes its size from the notice, so one that only
  // keeps a proportion would come out with none. As wide as notices get, 85% of the screen,
  // but no taller than the notice space allows, or wide screens would crop off the buttons,
  // and no wider than a list it sits in, which a split view makes narrower than the screen.
  const window = useWindowDimensions()
  const width = Math.round(Math.min(window.width * 0.85, maxHeight ? maxHeight * 2 : Infinity, maxWidth || Infinity))

  return (
    <View
      onLayout={onLayout}
      style={{ width, height: width / 2, borderRadius: 12, overflow: 'hidden', backgroundColor: INTRO_COLORS[1] }}
    >
      {/* The label is on the picture, not the card, so screen readers still reach the buttons */}
      <Svg
        width="100%" height="100%" viewBox={`0 0 ${SLIDE_WIDTH} ${HEIGHT}`} preserveAspectRatio="xMidYMid meet"
        accessible accessibilityRole="text"
        accessibilityLabel={`${t('screens.wrapped.notice.reflect', 'It\'s time to reflect')} ${t('screens.wrapped.notice.onYourYear', 'on your {{year}}', { year: notice.year })}`}
      >
        <Defs>
          <LinearGradient id="noticeBackground" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={INTRO_COLORS[0]} />
            <Stop offset="1" stopColor={INTRO_COLORS[1]} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={SLIDE_WIDTH} height={HEIGHT} fill="url(#noticeBackground)" />
        {NOTICE_WAVES.map((wave, i) => (
          <DriftingWave key={wave.color} wave={wave} active={isFocused} delay={200 + i * 250} />
        ))}
        <SvgText x={64} y={110} fontFamily={FONTS.body} fontVariantLigatures="none" fontSize={66} fill="#FFFFFF">
          {t('screens.wrapped.notice.reflect', 'It\'s time to reflect')}
        </SvgText>
        <SvgText x={64} y={225} fontFamily={FONTS.title} fontSize={112} fill="#FFD23F">
          {t('screens.wrapped.notice.onYourYear', 'on your {{year}}', { year: notice.year })}
        </SvgText>
      </Svg>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 8 }}>
        <Button
          mode="contained" compact buttonColor="#FFD23F" textColor={INTRO_COLORS[1]}
          labelStyle={{ fontWeight: 'bold' }} contentStyle={{ paddingHorizontal: 8 }}
          onPress={() => handleAction(notice, notice.actions?.[0])}
        >
          {t('screens.wrapped.notice.go', 'Let\'s go!')}
        </Button>
        {handleDismiss && (
          <IconButton
            icon="close" iconColor="#FFFFFF" size={20} style={{ margin: 0 }}
            onPress={() => handleDismiss(notice)}
            accessibilityLabel={t('general.buttons.close', 'Close')}
          />
        )}
      </View>
    </View>
  )
}

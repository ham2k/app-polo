// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSelector } from 'react-redux'
import { View, useWindowDimensions } from 'react-native'
import { IconButton } from 'react-native-paper'
import PagerView from 'react-native-pager-view'
import Share from 'react-native-share'
import { SystemBars } from 'react-native-edge-to-edge'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTranslation } from 'react-i18next'
import { cancelAnimation, Easing, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated'

import { selectAllOperations } from '../../store/operations'
import { selectSettings } from '../../store/settings'
import { reportError, trackEvent, useWrappedSupportForDistribution } from '../../distro'
import { SLIDE_HEIGHT, SLIDE_WIDTH } from './components/SlideCanvas'
import { currentWrappedYear, loadWrappedStats } from './loadWrappedStats'
import { computeWrappedStats } from '../../tools/wrapped/computeWrappedStats'
import { demoWrappedData } from '../../tools/wrapped/demoWrappedData'
import { IntroSlide } from './slides/IntroSlide'
import { TotalsSlide } from './slides/TotalsSlide'
import { BandsModesSlide } from './slides/BandsModesSlide'
import { TimeHabitsSlide } from './slides/TimeHabitsSlide'
import { DistanceSlide } from './slides/DistanceSlide'
import { ActivationsSlide } from './slides/ActivationsSlide'
import { HuntingSlide } from './slides/HuntingSlide'
import { PeopleSlide } from './slides/PeopleSlide'
import { DXCCSlide } from './slides/DXCCSlide'
import { MapSlide } from './slides/MapSlide'
import { EndingsSlide } from './slides/EndingsSlide'
import { SupportSlide } from './slides/SupportSlide'

const SLIDES = [
  { key: 'intro', component: IntroSlide },
  { key: 'totals', component: TotalsSlide },
  { key: 'bandsModes', component: BandsModesSlide, show: stats => stats.bands?.length > 0 && stats.modes?.length > 0 },
  { key: 'activations', component: ActivationsSlide, show: stats => stats.activations?.length > 0 },
  { key: 'hunting', component: HuntingSlide, show: stats => stats.hunted?.length > 0 },
  { key: 'people', component: PeopleSlide, show: stats => stats.uniqueCalls > 0 },
  { key: 'dxcc', component: DXCCSlide, show: stats => stats.entityCount > 0 },
  { key: 'map', component: MapSlide, show: stats => stats.gridSquareCount > 0 },
  { key: 'distance', component: DistanceSlide, show: stats => stats.distance?.totalKm > 0 },
  { key: 'time', component: TimeHabitsSlide },
  { key: 'endings', component: EndingsSlide, show: stats => Object.keys(stats.endings ?? {}).length > 0 },
  // Only once we know whether to thank or to ask, and never in distributions that take no contributions
  { key: 'support', component: SupportSlide, show: (stats, support) => !!support }
]

export default function WrappedScreen ({ navigation, route }) {
  const { t } = useTranslation()
  const safeArea = useSafeAreaInsets()

  const settings = useSelector(selectSettings)
  const operations = useSelector(selectAllOperations)
  // A typed WRAPPED0099 or a stray deep link asks for no year anyone logged; this one stands in
  const askedYear = route?.params?.year
  const year = askedYear >= 1900 && askedYear <= new Date().getUTCFullYear() ? askedYear : currentWrappedYear()
  // Made-up QSOs are for developers designing slides, never for a real operator's year
  const demo = route?.params?.demo && (__DEV__ || settings?.devMode)

  const support = useWrappedSupportForDistribution({ settings })

  const [stats, setStats] = useState()
  const [progress, setProgress] = useState(0)
  const [page, setPage] = useState(0)
  useEffect(() => {
    // Another year asked for, or Wrapped closed: the count under way stops, and never shows
    let cancelled = false
    setStats(undefined)
    setProgress(0)
    setPage(0)
    if (demo) {
      setStats(computeWrappedStats({ ...demoWrappedData(year), year }))
      return
    }
    loadWrappedStats({
      year,
      operations,
      onProgress: fraction => cancelled || setProgress(fraction),
      isCancelled: () => cancelled
    }).then(result => {
      if (!cancelled) setStats(result)
    }).catch(error => {
      if (cancelled) return
      reportError('Error loading Wrapped stats', error)
      setStats({ year, qsoCount: 0, error })
    })
    return () => { cancelled = true }
  }, [year, demo]) // eslint-disable-line react-hooks/exhaustive-deps -- operations only feed the first load

  // The first slide shows right away and tells how the counting is going; the rest follow
  // once there's a year worth showing
  const slides = useMemo(() => stats?.eligible ? SLIDES.filter(slide => !slide.show || slide.show(stats, support)) : [SLIDES[0]], [stats, support])
  const slideRefs = useRef({})

  // A first slide that sits still doesn't say there's more below, so after a moment it
  // peeks: it lifts a little, as if starting a swipe, and settles back. A few times, a
  // few seconds apart, and never after a real swipe. The lift happens inside the slide's
  // drawing, in poster units, rather than by moving its view: a moving view can be
  // composited differently, and some devices showed the slide's colors shift.
  const nudge = useSharedValue(0)
  const window = useWindowDimensions()
  const peekDistance = 20 / Math.min(window.width / SLIDE_WIDTH, window.height / SLIDE_HEIGHT)
  const onFirstSlide = page === 0
  const hasSwiped = useRef(false)
  if (!onFirstSlide) hasSwiped.current = true
  useEffect(() => {
    if (!stats?.eligible || !onFirstSlide || hasSwiped.current) return
    const peek = (delay) => withDelay(delay, withSequence(
      withTiming(-peekDistance, { duration: 220, easing: Easing.out(Easing.quad) }),
      withDelay(120, withTiming(0, { duration: 320, easing: Easing.inOut(Easing.quad) }))
    ))
    nudge.value = withSequence(peek(3000), peek(3500), peek(3500), peek(3500))
    return () => {
      cancelAnimation(nudge)
      nudge.value = 0
    }
  }, [stats, onFirstSlide, nudge, peekDistance])

  useEffect(() => { trackEvent('wrapped_opened', { year }) }, [year])

  const handleShare = useCallback(() => {
    const slide = slides[page]
    // A peeking first slide would be captured lifted off the poster, so it settles first
    cancelAnimation(nudge)
    nudge.value = 0
    setTimeout(() => slideRefs.current[slide.key]?.toDataURL(async (base64) => {
      try {
        const result = await Share.open({
          url: `data:image/png;base64,${base64}`,
          type: 'image/png',
          filename: `polo-wrapped-${year}-${slide.key}`,
          message: t('screens.wrapped.shareMessage', 'My {{year}} on the air, with Ham2K Portable Logger #PoLoWrapped', { year }),
          failOnCancel: false
        })
        if (!result?.dismissedAction) trackEvent('wrapped_shared', { year, slide: slide.key })
      } catch (error) {
        reportError('Error sharing Wrapped slide', error)
      }
    }, { width: SLIDE_WIDTH, height: SLIDE_HEIGHT }), 100)
  }, [slides, page, year, t, nudge])

  return (
    <View style={{ flex: 1, backgroundColor: '#0B0B2B' }}>
      <SystemBars style="light" />
      {/* On iOS the pager rebuilds itself when its page count changes and can stop reporting
          pages, leaving every slide after the first unstarted. So it's made anew once the full
          deck is known, on the slide showing, and also follows its scrolling, settled on a page. */}
      <PagerView
        key={slides.length}
        style={{ flex: 1 }}
        orientation="vertical"
        initialPage={Math.min(page, slides.length - 1)}
        onPageSelected={(event) => setPage(event.nativeEvent.position)}
        onPageScroll={(event) => { if (event.nativeEvent.offset === 0) setPage(event.nativeEvent.position) }}
      >
        {slides.map((slide, i) => (
          <View key={slide.key} style={{ flex: 1 }}>
            {/* Each slide is a full-screen drawing, and Android keeps a screen-sized image of every
                one. Only the one showing and its neighbors are drawn, so a long deck doesn't run a
                small phone out of memory; the next slide is always ready before it's swiped to. */}
            {Math.abs(i - page) <= 1 && <slide.component
              ref={ref => { slideRefs.current[slide.key] = ref }}
              stats={stats ?? { year }}
              progress={stats ? undefined : progress}
              call={settings?.operatorCall}
              settings={settings}
              active={i === page}
              lift={i === 0 ? nudge : undefined}
              support={support}
              t={t}
            />}
          </View>
        ))}
      </PagerView>
      <View style={{ position: 'absolute', top: safeArea.top, left: 0 }}>
        <IconButton icon="close" iconColor="#FFFFFF" onPress={() => navigation.goBack()} accessibilityLabel={t('general.buttons.close', 'Close')} />
      </View>
      {/* An ask isn't something to share; a supporter's thank-you is */}
      {stats?.eligible && !(slides[page]?.key === 'support' && support?.status !== 'supporter') && (
        <View style={{ position: 'absolute', bottom: safeArea.bottom, right: 0 }}>
          <IconButton icon="share-variant" iconColor="#FFFFFF" onPress={handleShare} accessibilityLabel={t('screens.wrapped.share', 'Share this slide')} />
        </View>
      )}
    </View>
  )
}

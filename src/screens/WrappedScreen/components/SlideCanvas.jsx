// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { forwardRef, useEffect, useState } from 'react'
import { View } from 'react-native'
import Svg, { Defs, G, Line, LinearGradient, Rect, Stop, Text as SvgText, TSpan } from 'react-native-svg'
import Animated, { runOnJS, useAnimatedProps, useSharedValue, withDelay, withTiming, Easing } from 'react-native-reanimated'
import { useTranslation } from 'react-i18next'
import { getCurrentLocale } from '@ham2k/lib-format-tools'

import { Ham2KLogo } from './Ham2KLogo'

// Every slide is drawn on a 9:16 poster, the shape of a phone story, so that
// what's on screen is exactly the image that gets shared
export const SLIDE_WIDTH = 1080
export const SLIDE_HEIGHT = 1920

export const FONTS = {
  title: 'Roboto Slab Black',
  body: 'Roboto',
  bold: 'Roboto Black',
  mono: 'Roboto Mono',
  monoBold: 'Roboto Mono Bold'
}

// Advance width and ink extents, in ems, of the characters big numbers and titles are made of,
// from Roboto Slab Black. Its characters are not all one width, so lining something up with a
// title's edge means adding them up. A space, or a no-break space as a thousands separator,
// has no ink. Characters not here are taken as an average letter.
const TITLE_GLYPHS = {
  0: [0.5718, 0.0400, 0.5386],
  1: [0.4604, 0.0137, 0.4385],
  2: [0.5562, 0.0200, 0.5317],
  3: [0.5449, 0.0210, 0.5405],
  4: [0.5566, 0.0122, 0.5396],
  5: [0.5366, 0.0220, 0.5244],
  6: [0.5586, 0.0352, 0.5488],
  7: [0.5342, 0.0156, 0.5317],
  8: [0.5396, 0.0249, 0.5229],
  9: [0.5532, 0.0244, 0.5225],
  A: [0.7319, 0.0112, 0.7207],
  B: [0.6631, 0.0195, 0.6499],
  C: [0.6543, 0.0171, 0.6289],
  D: [0.7178, 0.0195, 0.6812],
  E: [0.6392, 0.0195, 0.5952],
  F: [0.6206, 0.0195, 0.6050],
  G: [0.6787, 0.0132, 0.6436],
  H: [0.7876, 0.0195, 0.7681],
  I: [0.3574, 0.0195, 0.3379],
  J: [0.5967, 0.0093, 0.5967],
  K: [0.7681, 0.0195, 0.7651],
  L: [0.5830, 0.0195, 0.5684],
  M: [1.0342, 0.0156, 1.0244],
  N: [0.7866, 0.0190, 0.7803],
  O: [0.7349, 0.0303, 0.7080],
  P: [0.6553, 0.0195, 0.6431],
  Q: [0.7295, 0.0317, 0.7285],
  R: [0.6943, 0.0195, 0.6768],
  S: [0.6211, 0.0420, 0.6021],
  T: [0.6733, 0.0068, 0.6675],
  U: [0.7690, 0.0098, 0.7603],
  V: [0.7578, 0.0073, 0.7515],
  W: [1.0972, 0.0054, 1.0918],
  X: [0.7349, 0.0039, 0.7310],
  Y: [0.7505, 0.0088, 0.7393],
  Z: [0.6074, 0.0312, 0.6006],
  a: [0.5698, 0.0347, 0.5615],
  b: [0.5874, -0.0127, 0.5532],
  c: [0.5332, 0.0293, 0.5029],
  d: [0.5898, 0.0293, 0.5850],
  e: [0.5322, 0.0308, 0.4990],
  f: [0.4126, 0.0273, 0.4155],
  g: [0.5977, 0.0293, 0.5835],
  h: [0.6318, 0.0103, 0.6255],
  i: [0.3257, 0.0107, 0.3174],
  j: [0.3159, -0.0137, 0.2690],
  k: [0.6514, 0.0059, 0.6323],
  l: [0.3188, 0.0059, 0.3135],
  m: [0.9180, 0.0068, 0.9121],
  n: [0.6274, 0.0068, 0.6216],
  o: [0.5732, 0.0293, 0.5439],
  p: [0.6187, 0.0220, 0.5894],
  q: [0.5698, 0.0293, 0.5815],
  r: [0.4424, 0.0337, 0.4375],
  s: [0.5083, 0.0444, 0.4800],
  t: [0.3604, 0.0127, 0.3398],
  u: [0.6313, 0.0137, 0.6157],
  v: [0.6211, 0.0098, 0.6133],
  w: [0.8892, 0.0103, 0.8794],
  x: [0.6792, 0.0112, 0.6675],
  y: [0.6558, 0.0098, 0.6479],
  z: [0.5635, 0.0430, 0.5195],
  '!': [0.2549, 0.0508, 0.2222],
  '?': [0.4912, 0.0117, 0.5024],
  "'": [0.2158, 0.0596, 0.1831],
  '’': [0.2461, 0.0332, 0.2026],
  '-': [0.4033, 0.0571, 0.3550],
  '&': [0.6206, 0.0132, 0.6460],
  ',': [0.2754, 0.0391, 0.2217],
  '.': [0.2637, 0.0581, 0.2285],
  ' ': [0.2432, 0, 0],
  '\u00A0': [0.2432, 0, 0],
  '\u202F': [0.2432, 0, 0]
}
const TITLE_GLYPH_FALLBACK = [0.55, 0.03, 0.53]

// Where `text` set in FONTS.title starts and stops inking, measured from its starting x
export function titleInk (text, fontSize) {
  let advance = 0
  let left
  let right = 0
  for (const char of String(text)) {
    const [width, inkStart, inkEnd] = TITLE_GLYPHS[char] ?? TITLE_GLYPH_FALLBACK
    if (inkEnd > inkStart) {
      left = left ?? advance + inkStart
      right = advance + inkEnd
    }
    advance += width
  }
  return { advance: advance * fontSize, left: (left ?? 0) * fontSize, right: right * fontSize }
}

// Roboto's final letters stop about this far short of their advance width, in ems; adding it
// to an end-anchored label's x lines its ink up with an edge
export const END_BEARING = 0.03

// Roboto's capitals reach this far above the baseline, in ems
const CAP_HEIGHT = 0.71

// Where the first baseline of a slide's bottom block of text goes, so the block sits midway
// between the baseline of what's above it and the footer. `fontSize` is the first line's, and
// `span` how far the last baseline is below the first.
export function bottomBlockBaseline (above, fontSize, span = 0) {
  return (above + FOOTER.y - span + fontSize * CAP_HEIGHT) / 2
}

// The logo sits left of the slide's center line, and the call and year right of it
export const FOOTER = { y: 1700, height: 150, gap: 28 }

export const SlideCanvas = forwardRef(function SlideCanvas ({ colors, call, year, lift, children }, ref) {
  const { t } = useTranslation()

  return (
    <View style={{ flex: 1 }}>
      <Svg ref={ref} width="100%" height="100%" viewBox={`0 0 ${SLIDE_WIDTH} ${SLIDE_HEIGHT}`} preserveAspectRatio="xMidYMid meet">
        <Defs>
          <LinearGradient id="background" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors[0]} />
            <Stop offset="1" stopColor={colors[1]} />
          </LinearGradient>
        </Defs>
        <Lift lift={lift}>
          {/* The background runs past the poster's edges, so screens taller or wider than 9:16 show no
              bands; the shared image is cut to the poster. The gradient only runs top to bottom, over the
              poster's own height, and solid color carries on above and below it. */}
          <Rect x={-SLIDE_WIDTH} y={-SLIDE_HEIGHT} width={SLIDE_WIDTH * 3} height={SLIDE_HEIGHT} fill={colors[0]} />
          <Rect x={-SLIDE_WIDTH} y={0} width={SLIDE_WIDTH * 3} height={SLIDE_HEIGHT} fill="url(#background)" />
          <Rect x={-SLIDE_WIDTH} y={SLIDE_HEIGHT} width={SLIDE_WIDTH * 3} height={SLIDE_HEIGHT} fill={colors[1]} />
          {children}
          {/* Signs every slide, and so every shared image: whose year it was, and where it came from */}
          <Ham2KLogo x={SLIDE_WIDTH / 2 - FOOTER.gap - FOOTER.height} y={FOOTER.y} size={FOOTER.height} />
          <Line x1={SLIDE_WIDTH / 2} y1={FOOTER.y + 20} x2={SLIDE_WIDTH / 2} y2={FOOTER.y + FOOTER.height - 20} stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={3} />
          {call ? (
            <>
              <SvgText x={SLIDE_WIDTH / 2 + FOOTER.gap} y={FOOTER.y + 68} fontFamily={FONTS.bold} fontSize={52} fill="#FFFFFF">
                {whoseParts(t, call).map((part, i) => (
                  part === call
                    ? <TSpan key={i} fontFamily={FONTS.monoBold}>{part}</TSpan>
                    : <TSpan key={i}>{part}</TSpan>
                ))}
              </SvgText>
              <SvgText x={SLIDE_WIDTH / 2 + FOOTER.gap} y={FOOTER.y + 128} fontFamily={FONTS.body} fontSize={52} fill="#FFFFFF" fillOpacity={0.8}>
                {year}
              </SvgText>
            </>
          ) : (
            <SvgText x={SLIDE_WIDTH / 2 + FOOTER.gap} y={FOOTER.y + 98} fontFamily={FONTS.bold} fontSize={52} fill="#FFFFFF">
              {year}
            </SvgText>
          )}
        </Lift>
      </Svg>
    </View>
  )
})

// "KI2D's", split so the callsign can be set in monospace, as calls are elsewhere in PoLo,
// while the translation decides the words around it
const CALL_MARKER = '\u0000'
function whoseParts (t, call) {
  return t('screens.wrapped.footer.whose', '{{call}}\'s', { call: CALL_MARKER })
    .split(CALL_MARKER)
    .flatMap((part, i) => i === 0 ? [part] : [call, part])
    .filter(Boolean)
}

const AnimatedG = Animated.createAnimatedComponent(G)

// Moves the whole slide up by `lift` poster units, for the first slide's peek.
//
// All of a slide's text inherits its font settings from here. Without `fontVariantLigatures="none"`,
// react-native-svg asks iOS for every ligature a font has, and Roboto's decorative "st" shows up in
// words like "bestie".
function Lift ({ lift, children }) {
  const still = useSharedValue(0)
  const offset = lift ?? still
  const animatedProps = useAnimatedProps(() => ({ matrix: [1, 0, 0, 1, 0, offset.value] }))
  return <AnimatedG animatedProps={animatedProps} fontVariantLigatures="none">{children}</AnimatedG>
}

// Fades its content in each time the slide becomes active. Only fades: react-native-svg tells
// React about every element whose on-screen box changes, on every frame, so sliding text into
// place flooded the main thread with layout events, up to stalling the app for most of a minute.
//
// The fade itself is applied straight to the native view, which React doesn't know about. When
// the deck gains its slides after counting, the pager rebuilds its pages from what React knows,
// so a finished fade also tells React it's fully shown, or the page would come back blank.
export function Reveal ({ active, delay = 0, children }) {
  const progress = useSharedValue(0)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    if (active) {
      progress.value = withDelay(delay, withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) }, finished => {
        if (finished) runOnJS(setShown)(true)
      }))
    } else {
      progress.value = 0
      setShown(false)
    }
  }, [active, delay, progress])

  const animatedProps = useAnimatedProps(() => ({ opacity: progress.value }))

  return <AnimatedG animatedProps={animatedProps} opacity={shown ? 1 : 0}>{children}</AnimatedG>
}

// A big number in FONTS.title with its unit on the line below, ending where the number does.
// It counts up to `value` once the slide is active; the layout follows `value`, so nothing
// shifts while it counts. Left-aligned numbers grow rightward toward the unit's edge;
// centered ones grow leftward from it. A unit wider than its number (roughly 0.55em a letter)
// can't end there without sticking out on the left, so it starts where the number does, or
// is centered under a centered number.
export function NumberWithUnit ({ value, unit, y, unitY, fontSize, unitFontSize, color, unitColor = '#FFFFFF', centered, active, countDelay = 300, unitDelay = 200 }) {
  const count = useCountUp(value, active, { delay: countDelay })
  const ink = titleInk(fmtCount(value), fontSize)
  const x = centered ? (SLIDE_WIDTH - ink.left - ink.right) / 2 : 90
  const unitFits = unit.length * unitFontSize * 0.55 <= ink.right - ink.left

  return (
    <>
      <SvgText x={centered ? x + ink.advance : x} textAnchor={centered ? 'end' : 'start'} y={y} fontFamily={FONTS.title} fontSize={fontSize} fill={color}>
        {fmtCount(count)}
      </SvgText>
      <Reveal active={active} delay={unitDelay}>
        <SvgText
          x={unitFits ? x + ink.right + unitFontSize * END_BEARING : centered ? SLIDE_WIDTH / 2 : x + ink.left}
          textAnchor={unitFits ? 'end' : centered ? 'middle' : 'start'}
          y={unitY} fontFamily={FONTS.bold} fontSize={unitFontSize} fill={unitColor}
        >
          {unit}
        </SvgText>
      </Reveal>
    </>
  )
}

// A whole number as fmtInteger writes it, from one shared formatter: fmtInteger makes a new
// one on every call, and on Android each is a native object, too costly for every frame of
// a count-up
const COUNT_FORMAT = new Intl.NumberFormat(getCurrentLocale(), { minimumFractionDigits: 0, maximumFractionDigits: 0 })
export function fmtCount (n) {
  return COUNT_FORMAT.format(n)
}

// Counts up to `value` once the slide is active, ending on the exact number
export function useCountUp (value, active, { duration = 1400, delay = 0 } = {}) {
  const [current, setCurrent] = useState(0)

  useEffect(() => {
    if (!active) { setCurrent(0); return }
    let frame
    const startAt = Date.now() + delay
    const tick = () => {
      const t = Math.min(1, Math.max(0, (Date.now() - startAt) / duration))
      setCurrent(Math.round(value * (1 - Math.pow(1 - t, 3))))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value, active, duration, delay])

  return current
}

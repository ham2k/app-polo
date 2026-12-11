// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { forwardRef, useState } from 'react'
import { View } from 'react-native'
import { Button } from 'react-native-paper'
import Animated, { FadeIn } from 'react-native-reanimated'
import { Image as SvgImage, Text as SvgText } from 'react-native-svg'

import { END_BEARING, FONTS, Reveal, SLIDE_HEIGHT, SLIDE_WIDTH, SlideCanvas, titleInk } from '../components/SlideCanvas'

const COLORS = ['#6A1B9A', '#1C0630']
const MARGIN = 90
const TRUSTING = { y: 540, fontSize: 62 }
const BADGE = { size: 340, top: 680 }
const BODY_TOP = 1115
// The button is drawn by the app over the slide, not in it, so a shared image never carries it.
// It's about this tall, in poster units.
const BUTTON = { gap: 80, height: 150, delay: 1700 }
// Roboto's letters average about this wide, in ems (measured on these lines), which is close
// enough to break lines
const EM_PER_LETTER = { body: 0.46, bold: 0.5 }

// The last slide thanks everyone for trusting PoLo with their year, then thanks a Supporter
// of the current campaign, thanks a subscriber, who could still add the badge, or asks everyone else
export const SupportSlide = forwardRef(function SupportSlide ({ stats, call, active, support, t }, ref) {
  const { status, year, lastChance, badge, presentPaywall } = support
  // Once the campaign's year is over, whoever hasn't got the badge hears it's going away
  const lastChanceText = t('screens.wrapped.support.lastChance', 'This is your last chance to get the {{year}} badge', { year })
  const [frame, setFrame] = useState()
  const scale = frame && Math.min(frame.width / SLIDE_WIDTH, frame.height / SLIDE_HEIGHT)

  const paragraphs = {
    supporter: [
      { text: t('screens.wrapped.support.isSupporter', 'and thank you for being a {{year}} supporter!', { year }), highlight: true },
      { text: t('screens.wrapped.support.moreHelp', 'But we can always use more help to keep this project going.') }
    ],
    subscriber: [
      { text: t('screens.wrapped.support.isSubscriber', 'and thank you for being a subscriber!'), highlight: true },
      { text: lastChance ? lastChanceText : t('screens.wrapped.support.badgeToo', 'Want the {{year}} badge too?', { year }) }
    ],
    none: [
      { text: t('screens.wrapped.support.openSource', 'PoLo is free and open source.'), highlight: true },
      { text: t('screens.wrapped.support.relyOnYou', 'We rely on the support of users like you to keep this project going!') }
    ]
  }[status]
  const { lines, bottom } = layOut(paragraphs, BODY_TOP)
  const buttonY = bottom + BUTTON.gap

  // "for trusting…" hangs from the title's right edge
  const thankYou = t('screens.wrapped.support.thankYou', 'Thank You')
  const titleRight = MARGIN + titleInk(thankYou, 150).right
  const trusting = wrap(t('screens.wrapped.support.trusting', 'for trusting Ham2K with all those QSOs!'), TRUSTING.fontSize * EM_PER_LETTER.bold, titleRight - MARGIN)

  return (
    <View style={{ flex: 1 }} onLayout={event => setFrame(event.nativeEvent.layout)}>
      <SlideCanvas ref={ref} colors={COLORS} call={call} year={stats.year}>
        <Reveal active={active}>
          <SvgText x={MARGIN} y={280} fontFamily={FONTS.body} fontSize={58} fill="#FFFFFF">
            {t('screens.wrapped.support.weWantTo', 'We want to')}
          </SvgText>
          <SvgText x={MARGIN} y={440} fontFamily={FONTS.title} fontSize={150} fill="#FFD23F">
            {thankYou}
          </SvgText>
          {trusting.map((line, i) => (
            <SvgText key={i} x={titleRight + TRUSTING.fontSize * END_BEARING} y={TRUSTING.y + i * TRUSTING.fontSize * 1.25} textAnchor="end" fontFamily={FONTS.bold} fontSize={TRUSTING.fontSize} fill="#FFFFFF">
              {line}
            </SvgText>
          ))}
        </Reveal>

        {/* Keyed by status, so after a purchase the thank-you fades in in place of the ask */}
        <Reveal key={`badge-${status}`} active={active} delay={500}>
          {/* Earned in full color, and a faded promise otherwise */}
          <SvgImage
            href={badge}
            x={(SLIDE_WIDTH - BADGE.size) / 2} y={BADGE.top} width={BADGE.size} height={BADGE.size}
            opacity={status === 'supporter' ? 1 : 0.3}
          />
        </Reveal>

        <Reveal key={`body-${status}`} active={active} delay={1100}>
          {lines.map((line, i) => (
            <SvgText
              key={i} x={SLIDE_WIDTH / 2} y={line.y} textAnchor="middle"
              fontFamily={line.highlight ? FONTS.bold : FONTS.body} fontSize={line.fontSize}
              fill={line.highlight ? '#FFD23F' : '#FFFFFF'} fillOpacity={line.highlight ? 1 : 0.85}
            >
              {line.text}
            </SvgText>
          ))}
        </Reveal>

        {status === 'none' && (
          <Reveal active={active} delay={BUTTON.delay}>
            {lastChance
              ? wrap(lastChanceText, 40 * EM_PER_LETTER.bold, SLIDE_WIDTH - 2 * MARGIN).map((line, i) => (
                <SvgText key={i} x={SLIDE_WIDTH / 2} y={buttonY + BUTTON.height + 70 + i * 48} textAnchor="middle" fontFamily={FONTS.bold} fontSize={40} fill="#FFD23F">
                  {line}
                </SvgText>
              ))
              : (
                <SvgText x={SLIDE_WIDTH / 2} y={buttonY + BUTTON.height + 90} textAnchor="middle" fontFamily={FONTS.body} fontSize={40} fill="#FFFFFF" fillOpacity={0.7}>
                  {t('screens.wrapped.support.sharingHelps', 'Not today? Sharing your Wrapped helps too.')}
                </SvgText>
                )}
          </Reveal>
        )}
      </SlideCanvas>

      {active && scale && (
        <Animated.View
          entering={FadeIn.delay(BUTTON.delay).duration(700)}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: (frame.height - SLIDE_HEIGHT * scale) / 2 + buttonY * scale,
            alignItems: 'center'
          }}
        >
          <Button
            mode={status === 'none' ? 'contained' : 'outlined'}
            buttonColor={status === 'none' ? '#FFD23F' : undefined}
            textColor={status === 'none' ? '#1C0630' : '#FFD23F'}
            style={status === 'none' ? undefined : { borderColor: '#FFD23F', borderWidth: 2 }}
            labelStyle={{ fontSize: 18, fontWeight: 'bold' }}
            contentStyle={{ paddingVertical: 8, paddingHorizontal: 16 }}
            onPress={presentPaywall}
          >
            {status === 'supporter'
              ? t('screens.wrapped.support.contributeMore', 'Contribute more')
              : t('screens.wrapped.support.become', 'Become a {{year}} Supporter', { year })}
          </Button>
        </Animated.View>
      )}
    </View>
  )
})

// Highlighted paragraphs are set larger; each is broken into lines that fit between the margins
function layOut (paragraphs, top) {
  const lines = []
  paragraphs.forEach((paragraph, i) => {
    const fontSize = paragraph.highlight ? 54 : 46
    wrap(paragraph.text, fontSize * (paragraph.highlight ? EM_PER_LETTER.bold : EM_PER_LETTER.body), SLIDE_WIDTH - 2 * MARGIN).forEach((text, j) => {
      const previous = lines[lines.length - 1]
      // A new paragraph starts a little further down than a new line
      const y = previous ? previous.y + fontSize * (j === 0 ? 1.8 : 1.3) : top
      lines.push({ text, y, fontSize, highlight: paragraph.highlight })
    })
  })
  // Just below the last line's descenders
  return { lines, bottom: lines[lines.length - 1].y + 30 }
}

// `letterWidth` is the average letter's, in poster units. Lines come out about even, rather
// than full ones with a word or two left over.
function wrap (text, letterWidth, width) {
  let perLine = Math.floor(width / letterWidth)
  const lines = breakLines(text, perLine)
  while (perLine > 1 && breakLines(text, perLine - 1).length === lines.length) perLine--
  return breakLines(text, perLine)
}

function breakLines (text, perLine) {
  const lines = []
  let line = ''
  text.split(/\s+/).forEach(word => {
    if (line && (line.length + 1 + word.length) > perLine) {
      lines.push(line)
      line = word
    } else {
      line = line ? `${line} ${word}` : word
    }
  })
  if (line) lines.push(line)
  return lines
}

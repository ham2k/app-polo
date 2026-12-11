// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { forwardRef } from 'react'
import { Text as SvgText, TSpan } from 'react-native-svg'
import { fmtInteger } from '@ham2k/lib-format-tools'

import { bottomBlockBaseline, FONTS, Reveal, SLIDE_WIDTH, SlideCanvas, titleInk, useCountUp, fmtCount } from './SlideCanvas'

// Each activity program's short name and icon, as its extension has them, and what its
// references are in plain words, for lines like "12 parks"
const PROGRAMS = {
  pota: { name: 'POTA', unit: 'parks', icon: 'pine-tree' },
  sota: { name: 'SOTA', unit: 'summits', icon: 'image-filter-hdr' },
  wwff: { name: 'WWFF', unit: 'nature preserves', icon: 'flower' },
  gma: { name: 'GMA', unit: 'summits', icon: 'summit' },
  wwbota: { name: 'WWBOTA', unit: 'bunkers', icon: 'nuke' },
  blha: { name: 'BLHA', unit: 'lighthouses', icon: 'lighthouse' },
  ela: { name: 'ELA', unit: 'lighthouses', icon: 'lighthouse' },
  bca: { name: 'BCA', unit: 'castles', icon: 'castle' },
  eca: { name: 'ECA', unit: 'castles', icon: 'castle' },
  wca: { name: 'WCA', unit: 'castles', icon: 'castle' },
  llota: { name: 'LLOTA', unit: 'lakes', icon: 'waves' },
  siota: { name: 'SiOTA', unit: 'silos', icon: 'silo' },
  tota: { name: 'TOTA', unit: 'towers', icon: 'tower-fire' },
  mota: { name: 'MOTA', unit: 'mills', icon: 'wind-turbine' },
  zlota: { name: 'ZLOTA', unit: 'places', icon: 'fa-kiwi-bird' },
  pga: { name: 'PGA', unit: 'gminas', icon: 'map-outline' }
}

export function programName (program) {
  return PROGRAMS[program]?.name ?? program.toUpperCase()
}

export function programIcon (program) {
  return PROGRAMS[program]?.icon
}

export function programUnit (program, count, t) {
  return t(`screens.wrapped.programs.${program}`, PROGRAMS[program]?.unit ?? 'references', { count })
}

// Roboto Black's letters average about half an em wide; close enough to center a short unit
const UNIT_EM_PER_LETTER = 0.5

/*
 * A big number in FONTS.title and its unit on the same line, "16 parks", centered together and
 * shrunk to fit when a long unit won't. It counts up once active; the layout follows the final
 * value, with the number ending where the unit starts, so nothing shifts while it counts.
 */
function NumberAndUnit ({ value, unit, y, fontSize, unitFontSize, color, active }) {
  const count = useCountUp(value, active, { delay: 300 })
  const gap = unitFontSize * 0.35
  const fullInk = titleInk(fmtCount(value), fontSize)
  const fullWidth = fullInk.right - fullInk.left + gap + unit.length * unitFontSize * UNIT_EM_PER_LETTER
  const scale = Math.min(1, (SLIDE_WIDTH - 180) / fullWidth)
  const ink = titleInk(fmtCount(value), fontSize * scale)
  const x = (SLIDE_WIDTH - fullWidth * scale) / 2 - ink.left

  return (
    <>
      <SvgText x={x + ink.advance} textAnchor="end" y={y} fontFamily={FONTS.title} fontSize={fontSize * scale} fill={color}>
        {fmtCount(count)}
      </SvgText>
      <Reveal active={active} delay={200}>
        <SvgText x={x + ink.right + gap * scale} y={y} fontFamily={FONTS.bold} fontSize={unitFontSize * scale} fill="#FFFFFF">
          {unit}
        </SvgText>
      </Reveal>
    </>
  )
}

/*
 * The shape the activations and hunting slides share: the main program's references as a
 * big centered number, under a centered kicker and over a centered line about it, then a
 * picture, the other programs, and the favorite reference.
 * `summaries` come from computeWrappedStats, largest program first.
 */
export const ProgramSlide = forwardRef(function ProgramSlide ({ summaries, colors, accent, kicker, countLine, picture, favoriteTitle, favoriteCount, call, year, active, t }, ref) {
  const [main, ...others] = summaries
  const favorite = [...summaries].sort((a, b) => b.topRefCount - a.topRefCount)[0]
  const othersShown = others.slice(0, 3)
  // Below the last of the other programs, or the picture's band when there are none
  const favoriteY = bottomBlockBaseline(othersShown.length ? 1290 + (othersShown.length - 1) * 80 : 1220, 50, 85)

  return (
    <SlideCanvas ref={ref} colors={colors} call={call} year={year}>
      <Reveal active={active}>
        <SvgText x={SLIDE_WIDTH / 2} y={300} textAnchor="middle" fontFamily={FONTS.body} fontSize={58} fill="#FFFFFF">{kicker}</SvgText>
      </Reveal>
      <NumberAndUnit
        value={main.refCount} unit={programUnit(main.program, main.refCount, t)} active={active}
        y={560} fontSize={220} color={accent} unitFontSize={144}
      />
      <Reveal active={active} delay={600}>
        <SvgText x={SLIDE_WIDTH / 2} y={670} textAnchor="middle" fontFamily={FONTS.body} fontSize={50} fill="#FFFFFF" fillOpacity={0.85}>
          {countLine(main)}
        </SvgText>
      </Reveal>

      {picture}

      {othersShown.map((other, i) => (
        <Reveal key={other.program} active={active} delay={1800 + i * 150}>
          <SvgText x={90} y={1290 + i * 80} fontFamily={FONTS.title} fontSize={64} fill={accent}>
            {fmtInteger(other.refCount)}
          </SvgText>
          <SvgText x={90 + titleInk(fmtInteger(other.refCount), 64).advance + 18} y={1290 + i * 80} fontFamily={FONTS.bold} fontSize={54} fill="#FFFFFF">
            {t('screens.wrapped.programRefs', '{{program}} {{unit}}', { program: programName(other.program), unit: programUnit(other.program, other.refCount, t) })}
          </SvgText>
        </Reveal>
      ))}

      {/* Once is no favorite */}
      {favorite.topRefCount > 1 && (
        <Reveal active={active} delay={2400}>
          <SvgText x={90} y={favoriteY} fontFamily={FONTS.body} fontSize={50} fill="#FFFFFF">{favoriteTitle}</SvgText>
          <SvgText x={90} y={favoriteY + 85} fontFamily={FONTS.bold} fontSize={64} fill="#FFD23F">
            <TSpan fontFamily={FONTS.monoBold}>{favorite.topRef}</TSpan>
            <TSpan fill="#FFFFFF">{`  ${favoriteCount(favorite.topRefCount)}`}</TSpan>
          </SvgText>
        </Reveal>
      )}
    </SlideCanvas>
  )
})

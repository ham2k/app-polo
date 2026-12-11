// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { forwardRef } from 'react'
import { Rect, Text as SvgText } from 'react-native-svg'
import { fmtNumber, fmtTimeZulu } from '@ham2k/lib-format-tools'

import { bottomBlockBaseline, FONTS, Reveal, SlideCanvas } from '../components/SlideCanvas'
import { timePersona } from '../../../tools/wrapped/wrappedPersonas'

const COLORS = ['#2B1055', '#0B0B2B']
const GRID = { x: 150, y: 820, cell: 36, gap: 0 }

function personaText (persona, t) {
  switch (persona) {
    case 'nightOwl': return [t('screens.wrapped.time.nightOwl', 'Night Owl'), t('screens.wrapped.time.nightOwlLine', 'The bands are better after dark')]
    case 'earlyBird': return [t('screens.wrapped.time.earlyBird', 'Dawn Patrol'), t('screens.wrapped.time.earlyBirdLine', 'On the air before breakfast')]
    case 'lunchBreak': return [t('screens.wrapped.time.lunchBreak', 'Lunch-Break Operator'), t('screens.wrapped.time.lunchBreakLine', 'Sandwich in one hand, mic in the other')]
    case 'weekendWarrior': return [t('screens.wrapped.time.weekendWarrior', 'Weekend Warrior'), t('screens.wrapped.time.weekendWarriorLine', 'Saturdays and Sundays belong to radio')]
    default: return [t('screens.wrapped.time.anytime', 'Anytime Operator'), t('screens.wrapped.time.anytimeLine', 'Any hour is a good hour for radio')]
  }
}

// Narrow weekday names in the operator's language, Sunday first like `getDay()`
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2026, 0, 4 + i)).toLocaleDateString(undefined, { weekday: 'narrow', timeZone: 'UTC' }))

export const TimeHabitsSlide = forwardRef(function TimeHabitsSlide ({ stats, call, active, t }, ref) {
  const [title, line] = personaText(timePersona(stats.hourOfWeek), t)
  const max = Math.max(...stats.hourOfWeek.flat())
  const busiest = new Date(`${stats.busiestDay.date}T12:00:00Z`).toLocaleDateString(undefined, { month: 'long', day: 'numeric', timeZone: 'UTC' })
  // UTC, like the time beside it; a short month keeps the line within the slide
  const bestHourDate = new Date(stats.bestHour.startAtMillis).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const recordsY = bottomBlockBaseline(GRID.y + 7 * GRID.cell + 36, 50, 90)

  return (
    <SlideCanvas ref={ref} colors={COLORS} call={call} year={stats.year}>
      <Reveal active={active}>
        <SvgText x={90} y={330} fontFamily={FONTS.body} fontSize={58} fill="#FFFFFF">
          {t('screens.wrapped.time.kicker', 'Your operating hours say')}
        </SvgText>
        <SvgText x={90} y={470} fontFamily={FONTS.title} fontSize={110} fill="#FFD23F">
          {title}
        </SvgText>
        <SvgText x={90} y={560} fontFamily={FONTS.body} fontSize={48} fill="#FFFFFF" fillOpacity={0.85}>
          {line}
        </SvgText>
      </Reveal>

      <Reveal active={active} delay={600}>
        {stats.hourOfWeek.map((hours, weekday) => (
          <React.Fragment key={weekday}>
            <SvgText x={GRID.x - 30} y={GRID.y + weekday * GRID.cell + 27} textAnchor="end" fontFamily={FONTS.body} fontSize={28} fill="#FFFFFF" fillOpacity={0.7}>
              {WEEKDAYS[weekday]}
            </SvgText>
            {hours.map((count, hour) => (
              <Rect
                key={hour}
                x={GRID.x + hour * GRID.cell} y={GRID.y + weekday * GRID.cell}
                width={GRID.cell - 4} height={GRID.cell - 4} rx={6}
                fill={count ? '#FFD23F' : '#FFFFFF'}
                fillOpacity={count ? 0.2 + 0.8 * Math.sqrt(count / max) : 0.08}
              />
            ))}
          </React.Fragment>
        ))}
        {[0, 6, 12, 18].map(hour => (
          <SvgText key={hour} x={GRID.x + hour * GRID.cell} y={GRID.y + 7 * GRID.cell + 36} fontFamily={FONTS.body} fontSize={28} fill="#FFFFFF" fillOpacity={0.7}>
            {String(hour).padStart(2, '0')}:00
          </SvgText>
        ))}
      </Reveal>

      <Reveal active={active} delay={1600}>
        <SvgText x={90} y={recordsY} fontFamily={FONTS.body} fontSize={50} fill="#FFFFFF">
          {t('screens.wrapped.time.bestHour', 'Best hour: {{fmtCount}} QSOs, {{date}} at {{time}}', { count: stats.bestHour.count, fmtCount: fmtNumber(stats.bestHour.count), date: bestHourDate, time: fmtTimeZulu(stats.bestHour.startAtMillis, { compact: true }) })}
        </SvgText>
        <SvgText x={90} y={recordsY + 90} fontFamily={FONTS.body} fontSize={50} fill="#FFFFFF">
          {t('screens.wrapped.time.busiestDay', 'Busiest day: {{date}}, {{fmtCount}} QSOs', { date: busiest, count: stats.busiestDay.count, fmtCount: fmtNumber(stats.busiestDay.count) })}
        </SvgText>
      </Reveal>
    </SlideCanvas>
  )
})

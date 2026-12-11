// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { forwardRef } from 'react'
import { Text as SvgText } from 'react-native-svg'
import { DXCC_BY_PREFIX } from '@ham2k/lib-dxcc-data'
import { fmtInteger, fmtNumber } from '@ham2k/lib-format-tools'

import { bottomBlockBaseline, FONTS, FOOTER, NumberWithUnit, Reveal, SlideCanvas } from '../components/SlideCanvas'

const COLORS = ['#0077B6', '#03045E']
const NEW_SHOWN = 4

const entityName = (prefix) => DXCC_BY_PREFIX[prefix]?.name ?? prefix
const entityFlag = (prefix) => DXCC_BY_PREFIX[prefix]?.flag

// Flags get a column of their own, so names line up whether or not their entity has one
const NAME_X = 172

function Flag ({ prefix, y, fontSize }) {
  const flag = entityFlag(prefix)
  if (!flag) return null
  return <SvgText x={90} y={y} fontSize={fontSize}>{flag}</SvgText>
}

export const DXCCSlide = forwardRef(function DXCCSlide ({ stats, call, active, t }, ref) {
  const { newEntities, topEntities } = stats
  // Long lists of new entities are cut short, so the most-worked list keeps its place
  const newShown = newEntities.length > NEW_SHOWN + 1 ? newEntities.slice(0, NEW_SHOWN) : newEntities
  const newRows = newShown.length + (newShown.length < newEntities.length ? 1 : 0)
  const above = newEntities.length > 0 ? 960 + (newRows - 1) * 62 : 700
  // As many of the most worked as fit with comfortable room above and below
  const room = FOOTER.y - above - 2 * 90 - 44 * 0.71 - 72
  const topShown = topEntities.slice(0, Math.max(1, Math.floor(room / 66) + 1))
  const topY = bottomBlockBaseline(above, 44, 72 + (topShown.length - 1) * 66)

  return (
    <SlideCanvas ref={ref} colors={COLORS} call={call} year={stats.year}>
      <Reveal active={active}>
        <SvgText x={90} y={300} fontFamily={FONTS.body} fontSize={58} fill="#FFFFFF">
          {t('screens.wrapped.dxcc.kicker', 'Your signals reached')}
        </SvgText>
      </Reveal>
      <NumberWithUnit
        value={stats.entityCount} unit={t('screens.wrapped.dxcc.entities', 'DXCC entities', { count: stats.entityCount })} active={active}
        y={520} fontSize={220} color="#90E0EF" unitY={610} unitFontSize={64}
      />
      <Reveal active={active} delay={600}>
        <SvgText x={90} y={700} fontFamily={FONTS.body} fontSize={50} fill="#FFFFFF" fillOpacity={0.85}>
          {t('screens.wrapped.dxcc.continents', 'on {{fmtCount}} continents', { count: stats.continents.length, fmtCount: fmtNumber(stats.continents.length) })}
        </SvgText>
      </Reveal>

      {newEntities.length > 0 && (
        <Reveal active={active} delay={1200}>
          <SvgText x={90} y={880} fontFamily={FONTS.bold} fontSize={56} fill="#FFD23F">
            {t('screens.wrapped.dxcc.new', '{{fmtCount}} new to your log', { count: newEntities.length, fmtCount: fmtNumber(newEntities.length) })}
          </SvgText>
          {newShown.map((prefix, i) => (
            <React.Fragment key={prefix}>
              <Flag prefix={prefix} y={960 + i * 62} fontSize={46} />
              <SvgText x={NAME_X} y={960 + i * 62} fontFamily={FONTS.body} fontSize={46} fill="#FFFFFF">
                {entityName(prefix)}
              </SvgText>
            </React.Fragment>
          ))}
          {newShown.length < newEntities.length && (
            <SvgText x={NAME_X} y={960 + newShown.length * 62} fontFamily={FONTS.body} fontSize={46} fill="#FFFFFF" fillOpacity={0.7}>
              {t('screens.wrapped.dxcc.andMore', 'and {{fmtCount}} more', { count: newEntities.length - newShown.length, fmtCount: fmtNumber(newEntities.length - newShown.length) })}
            </SvgText>
          )}
        </Reveal>
      )}

      <Reveal active={active} delay={1900}>
        <SvgText x={90} y={topY} fontFamily={FONTS.body} fontSize={44} fill="#FFFFFF" fillOpacity={0.8}>
          {t('screens.wrapped.dxcc.mostWorked', 'Most worked')}
        </SvgText>
        {topShown.map((entity, i) => (
          <React.Fragment key={entity.key}>
            <Flag prefix={entity.key} y={topY + 72 + i * 66} fontSize={50} />
            <SvgText x={NAME_X} y={topY + 72 + i * 66} fontFamily={FONTS.bold} fontSize={50} fill="#FFFFFF">
              {entityName(entity.key)}
            </SvgText>
            <SvgText x={990} y={topY + 72 + i * 66} textAnchor="end" fontFamily={FONTS.body} fontSize={46} fill="#FFFFFF" fillOpacity={0.85}>
              {fmtInteger(entity.count)}
            </SvgText>
          </React.Fragment>
        ))}
      </Reveal>
    </SlideCanvas>
  )
})

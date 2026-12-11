// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { forwardRef } from 'react'
import { Circle, ClipPath, Defs, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg'
import { fmtNumber } from '@ham2k/lib-format-tools'

import { bottomBlockBaseline, FONTS, NumberWithUnit, Reveal, SLIDE_WIDTH, SlideCanvas } from '../components/SlideCanvas'
import { LAND_PATH } from '../components/worldLand'

const COLORS = ['#14213D', '#000814']

// An equirectangular world, slide-wide, from 80°N to 60°S, where nearly everyone on the air
// is: faint coastlines under the Maidenhead fields (20° by 10°) every ham knows their way
// around. LAND_PATH is drawn for exactly this projection.
const MAP = { top: 400, north: 80, south: -60, scale: SLIDE_WIDTH / 360 }
const FIELD = { lon: 20, lat: 10 }

const mapX = (lon) => (lon + 180) * MAP.scale
const mapY = (lat) => MAP.top + (MAP.north - Math.max(MAP.south, Math.min(MAP.north, lat))) * MAP.scale
const MAP_BOTTOM = mapY(MAP.south)

// Where a field like FN sits on the map, or nothing for the fields beyond its top and bottom
function placeField (name) {
  const col = name.charCodeAt(0) - 65
  const row = name.charCodeAt(1) - 65
  const south = row * FIELD.lat - 90
  if (south < MAP.south || south + FIELD.lat > MAP.north) return undefined
  return { name, x: mapX(col * FIELD.lon - 180), y: mapY(south + FIELD.lat) }
}

export const MapSlide = forwardRef(function MapSlide ({ stats, call, active, t }, ref) {
  const fields = stats.fields.map(placeField).filter(Boolean)

  const oursY = bottomBlockBaseline(1240, 50)

  return (
    <SlideCanvas ref={ref} colors={COLORS} call={call} year={stats.year}>
      <Reveal active={active}>
        <SvgText x={90} y={300} fontFamily={FONTS.body} fontSize={58} fill="#FFFFFF">
          {t('screens.wrapped.map.kicker', 'Where your QSOs landed')}
        </SvgText>
      </Reveal>

      <Defs>
        <ClipPath id="map">
          <Rect x={0} y={MAP.top} width={SLIDE_WIDTH} height={MAP_BOTTOM - MAP.top} />
        </ClipPath>
      </Defs>
      <G clipPath="url(#map)">
        <G transform={`translate(0 ${MAP.top})`}>
          <Path d={LAND_PATH} fill="#FFFFFF" fillOpacity={0.08} stroke="#FFFFFF" strokeOpacity={0.3} strokeWidth={2} strokeLinejoin="round" />
        </G>
      </G>

      <G>
        {Array.from({ length: 360 / FIELD.lon + 1 }, (_, i) => (
          <Line key={`v${i}`} x1={i * FIELD.lon * MAP.scale} y1={MAP.top} x2={i * FIELD.lon * MAP.scale} y2={MAP_BOTTOM} stroke="#FFFFFF" strokeOpacity={0.1} strokeWidth={2} />
        ))}
        {Array.from({ length: (MAP.north - MAP.south) / FIELD.lat + 1 }, (_, i) => (
          <Line key={`h${i}`} x1={0} y1={MAP.top + i * FIELD.lat * MAP.scale} x2={SLIDE_WIDTH} y2={MAP.top + i * FIELD.lat * MAP.scale} stroke="#FFFFFF" strokeOpacity={0.1} strokeWidth={2} />
        ))}
      </G>

      <Reveal active={active} delay={400}>
        {fields.map(field => (
          <Rect key={field.name} x={field.x} y={field.y} width={FIELD.lon * MAP.scale} height={FIELD.lat * MAP.scale} fill="#5BC0EB" fillOpacity={0.18} />
        ))}
      </Reveal>

      {/* One circle a dot, its glow drawn as a wide faint stroke: a busy log has hundreds */}
      <Reveal active={active} delay={900}>
        {stats.mapPoints.map(point => {
          const r = Math.min(11, 3 + 1.5 * Math.sqrt(point.count))
          return (
            <Circle
              key={`${point.lat},${point.lon}`} cx={mapX(point.lon)} cy={mapY(point.lat)} r={r * 1.2}
              fill="#5BC0EB" fillOpacity={0.9} stroke="#5BC0EB" strokeOpacity={0.15} strokeWidth={r}
            />
          )
        })}
      </Reveal>
      {/* Field names go over the dots, so they stay readable */}
      <Reveal active={active} delay={1100}>
        {fields.map(field => (
          <SvgText key={field.name} x={field.x + 5} y={field.y + 20} fontFamily={FONTS.mono} fontSize={17} fill="#FFFFFF" fillOpacity={0.7}>{field.name}</SvgText>
        ))}
      </Reveal>
      <Reveal active={active} delay={1400}>
        {stats.ourPoints.map(point => (
          <Circle key={`${point.lat},${point.lon}`} cx={mapX(point.lon)} cy={mapY(point.lat)} r={10} fill="#FFD23F" stroke="#000814" strokeWidth={4} />
        ))}
      </Reveal>

      <NumberWithUnit
        value={stats.gridSquareCount} unit={t('screens.wrapped.map.gridSquares', 'grid squares', { count: stats.gridSquareCount })} active={active} countDelay={1200} unitDelay={1400}
        y={1060} fontSize={200} color="#5BC0EB" unitY={1150} unitFontSize={64}
      />
      <Reveal active={active} delay={1800}>
        <SvgText x={90} y={1240} fontFamily={FONTS.body} fontSize={50} fill="#FFFFFF" fillOpacity={0.85}>
          {t('screens.wrapped.map.fields', 'in {{fmtCount}} Maidenhead fields', { count: stats.fields.length, fmtCount: fmtNumber(stats.fields.length) })}
        </SvgText>
      </Reveal>
      {stats.ourGridSquareCount > 0 && <Reveal active={active} delay={2200}>
        <SvgText x={90} y={oursY} fontFamily={FONTS.bold} fontSize={50} fill="#FFD23F">
          {t('screens.wrapped.map.ours', 'and you operated from {{fmtCount}} grid squares', { count: stats.ourGridSquareCount, fmtCount: fmtNumber(stats.ourGridSquareCount) })}
        </SvgText>
      </Reveal>}
    </SlideCanvas>
  )
})

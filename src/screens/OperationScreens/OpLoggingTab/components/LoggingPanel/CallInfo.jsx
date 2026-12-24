// Copyright ©️ 2024-2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Icon, Text } from 'react-native-paper'
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTranslation } from 'react-i18next'
import { useSelector } from 'react-redux'

import { DXCC_BY_PREFIX } from '@ham2k/lib-dxcc-data'
import { bearingForQSON, distanceForQSON, fmtDistance } from '@ham2k/lib-geo-tools'
import { fmtNumber, sanitizeForMarkdown } from '@ham2k/lib-format-tools'

import { scoringHandlersForOperation } from '../../../../../extensions/scoring'
import { startOfDayInMillis, yesterdayInMillis } from '../../../../../tools/timeTools'
import { selectOperationCallInfo } from '../../../../../store/operations'
import { selectRuntimeOnline } from '../../../../../store/runtime'
import { H2kMarkdown, H2kPressable } from '../../../../../ui'
import { parseStackedCalls } from '../../../../../tools/callsignTools'

import { useCallLookup } from './useCallLookup'

export const MESSAGES_FOR_SCORING = {
  duplicate: 'Dupe!',
  invalidBand: 'Invalid Band',
  invalidMode: 'Invalid Mode',
  ourGrid: 'Missing our location',
  theirGrid: 'Missing their grid',
  shortGrid: 'Grid too short',
  newBand: 'New Band',
  newMode: 'New Mode',
  newRef: 'New Reference',
  newMult: 'New Mult',
  newDay: 'New Day',
  newGrid: 'New Grid',
  newLocation: 'New Location',
  maybeDupe: 'Dupe?',
  partialDupe: 'Dupe',
  'potaActivation-newDay': 'New POTA Day',
  'potaActivation-newRef': 'New Park',
  'sotaActivation-newDay': 'New SOTA Day',
  'sotaActivation-newRef': 'New Summit',
  'sotaActivation-duplicate': 'SOTA Dupe!',
  'wwffActivation-duplicate': 'WWFF Dupe!',
  'wwbotaActivation-newDay': 'New WWBOTA Day',
  'wwbotaActivation-newRef': 'New Bunker',
  'motaActivation-newRef': 'New Mill'
}

const DEBUG = false

export function CallInfo ({ qso, qsos, activeQSOs, sections, operation, vfo, style, styles, themeColor, setQSO, settings }) {
  const { t } = useTranslation()

  const navigation = useNavigation()
  const online = useSelector(selectRuntimeOnline)

  const ourInfoSelector = useCallback((state) => selectOperationCallInfo(state, operation?.uuid), [operation?.uuid])
  const ourInfo = useSelector(ourInfoSelector)

  styles = prepareStyles(styles, { style })

  const { call, guess, lookup, refs, status, when } = useCallLookup({ qso, operation, qsos: activeQSOs })

  const { call: theirCall, allCalls } = useMemo(() => parseStackedCalls(qso?.their?.call ?? ''), [qso?.their?.call])

  useEffect(() => { // Merge all data sources and update guesses and QSO
    // console.log('CallInfo effect', { qsoCall: theirCall, qsoName: qso?.their?.guess?.name, qsoStatus: qso?.their?.lookup?.status, lookupCall: call, lookupName: guess?.name, lookupStatus: status })
    if (theirCall?.length > 2 && theirCall === call && status && qso?.their?.lookup?.status !== status) {
      const updates = { their: { guess, lookup: { ...lookup, status } } }

      if (guess?.refs?.length > 0) {
        updates.refs = qso?.refs || []
        for (const ref of guess.refs) { // guess refs should already be filtered, but this prevents infinite updates in any case
          if (!updates.refs.find(r => r.type === ref.type)) {
            updates.refs.push(ref)
          }
        }
      }

      // We need to do explicit merging, instead of relying on the deepMerge in updateQSO
      // because refs, their.guess and their.lookup should be replaced, not merged
      setQSO && setQSO({ ...qso, ...updates, their: { ...qso.their, ...updates.their } })
    }
  }, [guess, lookup, call, theirCall, qso.their?.lookup?.status, status, qso.their?.guess?.state, qso.their?.guess?.name, when, qso.refs, qso, setQSO])

  const [locationInfo, flag] = useMemo(() => {
    let isOnTheGo = (lookup?.dxccCode && lookup?.dxccCode !== guess.dxccCode)

    let leftParts = []
    let rightParts = []

    const entity = DXCC_BY_PREFIX[guess?.entityPrefix]

    if (guess?.postindicators?.find(ind => ['P', 'M', 'AM', 'MM', 'PM'].indexOf(ind) >= 0)) {
      isOnTheGo = true
      if (guess.postindicators.indexOf('P') >= 0) leftParts.push('[Portable]')
      else if (guess.postindicators.indexOf('M') >= 0) leftParts.push('[Mobile]')
      else if (guess.postindicators.indexOf('MM') >= 0) leftParts.push('[ 🚢 ]')
      else if (guess.postindicators.indexOf('AM') >= 0) leftParts.push('[ ✈️ ]')
      else if (guess.postindicators.indexOf('PM') >= 0) leftParts.push('[ 🪂 ]')
    }

    let distanceIndex = -1
    if (operation?.grid && (qso?.their?.grid || guess?.grid)) {
      const dist = distanceForQSON({ our: { ...ourInfo, grid: operation.grid }, their: { grid: qso?.their?.grid, guess } }, { units: settings.distanceUnits })
      let bearing, reverseBearing
      if (settings.showBearing) {
        bearing = bearingForQSON({ our: { ...ourInfo, grid: operation.grid }, their: { grid: qso?.their?.grid, guess } })
        if (settings.showReverseBearing) {
          // The great-circle bearing back to us, which is not simply bearing + 180 on long paths
          reverseBearing = bearingForQSON({ our: { grid: qso?.their?.grid ?? guess?.grid }, their: { grid: operation.grid } })
        }
      }
      const str = [
        dist && fmtDistance(dist, { units: settings.distanceUnits }),
        bearing && (reverseBearing ? `(${Math.round(bearing)}° / ${Math.round(reverseBearing)}°)` : `(${Math.round(bearing)}°)`)
      ].filter(x => x).join(' ')
      if (str) {
        distanceIndex = leftParts.length
        leftParts.push(str)
      }
    }

    if (entity && entity.entityPrefix !== ourInfo.entityPrefix) {
      leftParts.push(entity.shortName)
    }

    for (const ref of (refs ?? [])) {
      if (ref.grid) isOnTheGo = true
      if (refs.error) {
        leftParts.push(`${ref.reference} ${ref.error}`)
      }
    }

    if (qso?.their?.city || qso?.their?.state) {
      rightParts.push([qso?.their?.city, qso?.their?.state].filter(x => x).join(', '))
    } else if (guess?.locationLabel) {
      rightParts.push(guess.locationLabel)
    } else if (!isOnTheGo && (guess?.city || guess?.state)) {
      rightParts.push([guess.city, guess.state].filter(x => x).join(', '))
    }
    if (entity?.entityPrefix === ourInfo.entityPrefix) {
      leftParts = [...leftParts, ...rightParts]
      rightParts = []
    }
    // "12 km to Canada", but just "12 km" when there is nothing to point at
    if (distanceIndex >= 0 && (leftParts.slice(distanceIndex + 1).some(x => x) || rightParts.some(x => x))) {
      leftParts[distanceIndex] = `${leftParts[distanceIndex]} to`
    }

    const locationText = [leftParts.filter(x => x).join(' '), rightParts.filter(x => x).join(' ')].filter(x => x).join(' – ')

    // if (isOnTheGo) {
    //   if (lookup?.city || lookup?.state || lookup?.country) {
    //     parts.push(
    //       'From ' + [
    //         [lookup.city, lookup.state].filter(x => x).join(', '),
    //         lookup.dxccCode !== guess.dxccCode ? lookup.country : ''
    //       ].filter(x => x).join(' ')
    //     )
    //   }
    // }

    return [locationText, entity?.flag ? entity.flag : '']
  }, [lookup?.dxccCode, guess, operation.grid, ourInfo, qso?.their?.city, qso?.their?.state, qso?.their?.grid, settings.distanceUnits, settings.showBearing, settings.showReverseBearing, refs])

  const stationInfo = useMemo(() => {
    const parts = []
    if (guess?.note) {
      parts.push(guess.note)
    } else {
      if (lookup?.error && call?.length > 2) parts.push(lookup.error)
      const name = sanitizeForMarkdown(qso?.their?.name ?? guess?.name ?? '')

      parts.push(name)
    }

    let info = parts.filter(x => x).join(' • ')

    // if (callStack || allCalls.length > 1) {
    if ((call !== theirCall || allCalls.length > 1) && theirCall.length > 2) {
      info = `**${theirCall}**: ${info}`
    }

    return info
  }, [guess?.note, guess?.name, call, theirCall, allCalls?.length, lookup?.error, qso?.their?.name])

  const scoreInfo = useMemo(() => {
    if (!(theirCall?.length > 2)) return []
    const scoringHandlers = scoringHandlersForOperation({ operation, settings })

    const lastSection = sections && sections[sections.length - 1]
    const scores = scoringHandlers.map(({ handler, ref }) => handler.scoringForQSO({ qso, qsos, score: lastSection?.scores?.[ref.type || ref.key], operation, vfo, ref, ourInfo })).filter(x => x)

    return scores
  }, [operation, qso, qsos, sections, settings, ourInfo, theirCall])

  const messages = useMemo(() => {
    const newMessages = []
    if (scoreInfo?.length > 0) {
      // const hasValue = scoreInfo.find(score => score.value > 0)

      // Order by value, as those that provide points/QSOs/etc. more important
      // console.log('scoreInfo', scoreInfo)

      const allScoringMessages = scoreInfo.sort((a, b) => (b.value ?? 0) - (a.value ?? 0)).map(score => {
        const alerts = (score?.alerts || []).map(alert => ({ msg: alert, level: 'alert', key: `${score.type}-${alert}` }))
        const notices = (score?.notices || []).map(notice => ({ msg: notice, level: 'notice', key: `${score.type}-${notice}` }))
        const infos = (score?.infos || []).map(info => ({ msg: info, level: 'info', key: `${score.type}-${info}` }))

        // if (hasValue && alerts.find(alert => alert.msg === 'duplicate')) {
        //   alerts = alerts.filter(alert => alert.msg !== 'duplicate')
        //   notices.push({ msg: 'maybeDupe', level: 'notice', key: `${score.type}.duplicate` })
        // }
        // console.log('-- allScoringMessages', alerts, notices, infos)
        return [...notices, ...alerts, ...infos].map(oneInfo => ({
          ...oneInfo,
          msg: t([`screens.callInfo.messages.${oneInfo.key}`, `screens.callInfo.messages.${oneInfo.msg}`], '') || MESSAGES_FOR_SCORING[oneInfo.key] || MESSAGES_FOR_SCORING[oneInfo.msg] || oneInfo.msg
        }))
      }).flat()

      // Remove messages with the same message
      allScoringMessages.forEach(msg => {
        if (msg.msg && !newMessages.find(x => x.msg === msg.msg && x.level === msg.level)) {
          newMessages.push(msg)
        }
      })
    }

    if (lookup?.history?.length > 0 && !newMessages.find(x => x.key.indexOf('.duplicate') >= 0)) {
      const historyMinusThis = lookup?.history.filter(x => x.startAtMillis !== qso?.startAtMillis)

      const parts = []
      const today = startOfDayInMillis()
      const yesterday = yesterdayInMillis()
      const lastWeek = startOfDayInMillis() - 6 * 24 * 60 * 60 * 1000
      let count = historyMinusThis.length
      const countToday = historyMinusThis.filter(x => x.startAtMillis >= today).length
      const countYesterday = historyMinusThis.filter(x => x.startAtMillis >= yesterday).length - countToday
      const countLastWeek = historyMinusThis.filter(x => x.startAtMillis >= lastWeek).length - countToday

      if (countLastWeek > countToday || countLastWeek > countYesterday) {
        parts.push(t('screens.callInfo.history.last7days', '{{count}} in last 7 days', { count: countLastWeek }))
        count -= countLastWeek
      } else if (countToday) {
        parts.push(t('screens.callInfo.history.today', '{{count}} today', { count: countToday }))
        count -= countToday
      } else if (countYesterday) {
        parts.push(t('screens.callInfo.history.yesterday', '{{count}} yesterday', { count: countYesterday }))
        count -= countYesterday
      }
      if (count) {
        parts.push(t('screens.callInfo.history.qsos', '{{count}} QSOs', { count, fmtCount: fmtNumber(count) }))
      }

      if (parts.length > 0 && qso?.startAtMillis) {
        parts.unshift('') // add an empty element to force a join that includes a "+"
      }

      if (parts.length > 0) {
        newMessages.push({ msg: parts.join(' + '), level: 'info', key: 'history' })
      }
    }

    return newMessages
  }, [scoreInfo, lookup?.history, t, qso?.startAtMillis])

  const [infoContainerWidth, setInfoContainerWidth] = useState(0)
  const [infoTextWidth, setInfoTextWidth] = useState(0)
  const [messagesWidth, setMessagesWidth] = useState(0)
  const handleInfoContainerLayout = useCallback((e) => setInfoContainerWidth(e.nativeEvent.layout.width), [])
  const handleInfoTextLayout = useCallback((e) => setInfoTextWidth(e.nativeEvent.layout.width), [])
  const handleMessagesLayout = useCallback((e) => setMessagesWidth(e.nativeEvent.layout.width), [])

  const infoContainerStyle = useMemo(() => {
    if (infoTextWidth + messagesWidth > infoContainerWidth + styles.oneSpace) {
      return [styles.callInfoPanel.secondRow, { flexDirection: 'column', gap: styles.halfSpace, justifyContent: 'space-between', alignItems: 'flex-start' }]
    } else {
      return [styles.callInfoPanel.secondRow, { flexDirection: 'row', gap: styles.oneSpace, justifyContent: 'space-between', alignItems: 'flex-start' }]
    }
  }, [infoContainerWidth, infoTextWidth, messagesWidth, styles.oneSpace, styles.callInfoPanel.secondRow, styles.halfSpace])

  if (DEBUG) console.log('CallInfo render with', { call, locationInfo, stationInfo })

  return (
    <H2kPressable
      onPress={theirCall?.length > 2 ? () => navigation.navigate('CallInfo', { operation, qso, uuid: operation.uuid, call, qsoUUID: qso?.uuid, qsoKey: qso?.key }) : undefined}
      style={styles.callInfoPanel.root}
    >

      <View style={styles.callInfoPanel.innerContainer}>
        <View style={styles.callInfoPanel.iconContainer}>
          {online ? (
            <Icon
              source={'account-outline'}
              size={styles.oneSpace * 3}
              color={styles.theme.colors[`${themeColor}ContainerVariant`]}
            />
          ) : (
            <Icon
              source={'cloud-off-outline'}
              size={styles.oneSpace * 3}
              color={styles.theme.colors[`${themeColor}ContainerVariant`]}
            />
          )}
        </View>
        <View style={styles.callInfoPanel.rowsContainer}>
          <View style={styles.callInfoPanel.firstRow}>
            {flag && (
              <Text style={{ flex: 0, fontFamily: styles.normalFontFamily, lineHeight: styles.normalFontSize * 1.3 }} numberOfLines={1} ellipsizeMode={'tail'}>
                {flag}{' '}
              </Text>

            )}
            {locationInfo && (
              <Text style={{ flex: 1, fontFamily: locationInfo.length > 40 ? styles.maybeCondensedFontFamily : styles.normalFontFamily, lineHeight: styles.normalFontSize * 1.3 }} numberOfLines={1} ellipsizeMode={'tail'}>
                {locationInfo}
              </Text>
            )}
          </View>
          <View onLayout={handleInfoContainerLayout} style={infoContainerStyle}>
            <View onLayout={handleInfoTextLayout} style={styles.callInfoPanel.infoText}>
              <H2kMarkdown
                numberOfLines={1}
                style={{ lineHeight: styles.normalFontSize * 1.3, fontWeight: 'bold', fontFamily: stationInfo.length > 40 ? styles.maybeCondensedFontFamily : styles.normalFontFamily }} styles={styles}
              >
                {stationInfo ?? ''}
              </H2kMarkdown>
            </View>
            <View onLayout={handleMessagesLayout} style={styles.callInfoPanel.messages}>
              {messages.map((msg) => (
                <View key={msg.key} style={[styles.history.pill, msg.level && styles.history[msg.level]]}>
                  <Text numberOfLines={1} style={[styles.history.text, msg.level && styles.history[msg.level]]}>{msg.msg}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      </View>
    </H2kPressable>
  )
}

function prepareStyles (themeStyles, { style }) {
  return {
    ...themeStyles,

    callInfoPanel: {
      root: {
        ...style
      },
      innerContainer: {
        flexDirection: 'row',
        justifyContent: 'flex-start',
        alignContent: 'flex-start',
        alignItems: 'stretch',
        gap: themeStyles.halfSpace
      },
      iconContainer: {
        flex: 0,
        alignSelf: 'flex-start'
      },
      rowsContainer: {
        flex: 1,
        flexDirection: 'column',
        justifyContent: 'flex-start',
        alignItems: 'stretch',
        paddingTop: themeStyles.oneSpace * 0.3
      },
      firstRow: {
        flexDirection: 'row',
        alignItems: 'flex-start'
      },
      secondRow: {
        flexDirection: 'row',
        alignItems: 'flex-start'
      },
      infoText: {
        alignSelf: 'flex-start'
      },
      messages: {
        alignSelf: 'flex-end',
        flexDirection: 'row',
        justifyContent: 'flex-end',
        alignItems: 'flex-end',
        flexWrap: 'wrap',
        gap: themeStyles.halfSpace
      }
    },

    history: {
      pill: {
        height: themeStyles.oneSpace * 3,
        borderRadius: 3,
        paddingHorizontal: themeStyles.oneSpace * 0.5,
        backgroundColor: themeStyles.theme.colors[`${themeStyles.upcasedThemeColor}Light`]
      },
      text: {
        fontSize: themeStyles.smallFontSize,
        lineHeight: themeStyles.normalFontSize * 1.3,
        marginTop: themeStyles.oneSpace * 0.3,
        fontWeight: 'normal',
        color: themeStyles.theme.colors[`on${themeStyles.upcasedThemeColor}Container`]
      },
      alert: {
        backgroundColor: 'red',
        color: 'white'
      },
      notice: {
        backgroundColor: 'green',
        color: 'white'
      },
      info: {
        backgroundColor: '#666',
        color: 'white'
      }
    },
    textLine: {
      lineHeight: themeStyles.normalFontSize * 1.3,
      marginBottom: themeStyles.oneSpace * 0.5
    },
    markdown: {
      ...themeStyles.markdown,
      paragraph: {
        margin: 0,
        marginTop: themeStyles.halfSpace,
        marginBottom: 0,
        lineHeight: themeStyles.normalFontSize * 1.3
      }
    }
  }
}

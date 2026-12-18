// Copyright ©️ 2024-2025 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useDispatch, useSelector } from 'react-redux'

import { parseCallsign } from '@ham2k/lib-callsigns'
import { fmtFreq, fmtDateTimeRelative } from '@ham2k/lib-format-tools'
import { findRef } from '@ham2k/lib-qson-tools'

import GLOBAL from '../../../../../../GLOBAL'

import { selectSecondsTick, selectThirtySecondsTick } from '../../../../../../store/time'
import { selectRuntimeOnline } from '../../../../../../store/runtime'
import { setOperationLocalData } from '../../../../../../store/operations'
import { findHooks } from '../../../../../../extensions/registry'
import { H2kButton, H2kIcon, H2kEnhancedTextInput } from '../../../../../../ui'
import LoggerChip from '../../../../components/LoggerChip'

const SECONDS_UNTIL_RESPOT = 30

const MINUTES_FOR_AUTO_RESPOT = 10

export function SpotterControlInputs(props) {
  const { t } = useTranslation()
  const navigation = useNavigation()

  const { qso, operation, vfo, styles, style, settings, setCurrentSecondaryControl, focusedRef } = props

  const online = useSelector(selectRuntimeOnline)

  const dispatch = useDispatch()

  const ref = useRef()
  useEffect(() => { setTimeout(() => ref?.current?.focus(), 200) }, [])

  const [inProgress, setInProgress] = useState(false)
  const [spotStatus, setSpotStatus] = useState({})
  const [comments, setComments] = useState()
  const [suggested, setSuggested] = useState()

  const now = useSelector(selectSecondsTick)

  const isSelfSpotting = useMemo(() => !qso || !parseCallsign(qso.their?.call)?.baseCall, [qso])

  const hooksWithSpotting = useMemo(() => retrieveHooksWithSpotting({ isSelfSpotting, qso, operation, settings, navigation }), [isSelfSpotting, qso, operation, settings, navigation])

  const { spotterMessage, spotterDisabled, autoRespotting } = useMemo(() => {
    const freq = qso?.freq || vfo?.freq

    if (inProgress) {
      if (isSelfSpotting) {
        return {
          spotterMessage: t('screens.opLoggingTab.spotting.selfSpottingAt', 'Self-spotting at {{freq}}', { freq: fmtFreq(freq) }),
          spotterDisabled: true
        }
      } else {
        return {
          spotterMessage: t('screens.opLoggingTab.spotting.spottingAt', 'Spotting {{call}} at {{freq}}', { call: qso?.their?.call, freq: fmtFreq(freq) }),
          spotterDisabled: true
        }
      }
    } else if (hooksWithSpotting.length > 0) {
      if (isSelfSpotting) {
        if (!vfo?.freq) {
          return {
            spotterMessage: t('screens.opLoggingTab.spotting.setFrequencyFirst', 'First set a frequency to spot.'),
            spotterDisabled: true
          }
        } else if (operation?.local?.autoRespotting) {
          return {
            spotterMessage: t('screens.opLoggingTab.spotting.stopAutoRespotting', 'Stop auto-respotting'),
            spotterDisabled: false,
            autoRespotting: false
          }
        } else if (vfo.freq !== operation?.local?.spottedFreq) {
          return {
            spotterMessage: t('screens.opLoggingTab.spotting.selfSpotAt', 'Self-spot at {{freq}}', { freq: fmtFreq(vfo.freq) }),
            spotterDisabled: false
          }
        } else if ((now - (operation?.local?.spottedAt || 0)) < (10 * 1000)) {
          return {
            spotterMessage: t('screens.opLoggingTab.spotting.reSpotEvery', 'Re-spot every {{minutes}} min', { minutes: MINUTES_FOR_AUTO_RESPOT }),
            spotterDisabled: false,
            autoRespotting: true
          }
        } else if (now - (operation?.local?.spottedAt || 0) > (1000 * SECONDS_UNTIL_RESPOT)) {
          return {
            spotterMessage: t('screens.opLoggingTab.spotting.reSpotAt', 'Re-spot at {{freq}}', { freq: fmtFreq(vfo.freq) }),
            spotterDisabled: false
          }
        } else if (comments?.length > 0 && (now - (operation?.local?.spottedAt || 0) < (1000 * 15))) {
          setComments(undefined)
          return {
            spotterMessage: t('screens.opLoggingTab.spotting.selfSpottedAt', 'Self-spotted at {{time}}', { time: fmtDateTimeRelative(operation?.local?.spottedAt) }),
            spotterDisabled: false
          }
        } else if (comments?.length > 0) {
          return {
            spotterMessage: t('screens.opLoggingTab.spotting.reSpotAt', 'Re-spot at {{freq}}', { freq: fmtFreq(vfo.freq) }),
            spotterDisabled: false
          }
        } else {
          return {
            spotterMessage: t('screens.opLoggingTab.spotting.selfSpottedAt', 'Self-spotted at {{time}}', { time: fmtDateTimeRelative(operation?.local?.spottedAt) }),
            spotterDisabled: false
          }
        }
      } else {
        if (!qso?.startAtMillis || (now - qso?.startAtMillis) < (1000 * 60 * 10)) {
          return {
            spotterMessage: t('screens.opLoggingTab.spotting.spotAt', 'Spot {{call}} at {{freq}}', { call: qso?.their?.call, freq: fmtFreq(freq) }),
            spotterDisabled: false
          }
        } else {
          return {
            spotterMessage: t('screens.opLoggingTab.spotting.tooLateToSpot', 'Too late to spot {{call}}', { call: qso?.their?.call }),
            spotterDisabled: true
          }
        }
      }
    } else {
      return {
        spotterMessage: t('screens.opLoggingTab.spotting.nothingToSpot', 'Nothing to spot'),
        spotterDisabled: true
      }
    }
  }, [t, now, comments, inProgress, isSelfSpotting, hooksWithSpotting.length, qso?.freq, qso?.their?.call, qso?.startAtMillis, vfo.freq, operation?.local?.spottedFreq, operation?.local?.spottedAt, operation?.local?.autoRespotting])

  useEffect(() => {
    if (vfo.freq !== operation?.local?.spottedFreq) {
      if (comments === undefined || comments === 'QRV ') {
        let _suggested = operation?.local?.spottedFreq ? 'QSY ' : 'QRV '
        if (operation?.stationCallPlusArray?.length > 0) _suggested += `(${operation?.stationCallPlusArray?.length + 1} ops) `
        setSuggested(_suggested)
      }
    } else if (comments?.length > 0 && (now - (operation?.local?.spottedAt || 0) < (1000 * 15))) {
      setSuggested('')
    }
  }, [vfo.freq, operation?.local?.spottedFreq, operation?.stationCallPlusArray?.length, comments, setSuggested, operation?.local?.spottedAt, now])

  const handleSpotting = useCallback(async () => {
    if (autoRespotting === true) {
      dispatch(setOperationLocalData({ uuid: operation.uuid, autoRespotting: true }))
    } else if (autoRespotting === false) {
      dispatch(setOperationLocalData({ uuid: operation.uuid, autoRespotting: false }))
    } else {
      postSpots({ t, isSelfSpotting, qso, operation, vfo, comments, hooksWithSpotting, dispatch, setInProgress, setSpotStatus, setComments, setCurrentSecondaryControl, settings })
    }
  }, [
    isSelfSpotting, autoRespotting, qso, hooksWithSpotting, dispatch, operation, vfo, comments,
    setCurrentSecondaryControl, settings, t
  ])

  return (
    <View style={[style, { marginTop: styles.oneSpace * 1.1, flexDirection: 'row', flexWrap: 'wrap', gap: styles.oneSpace, alignItems: 'flex-end', width: '100%', maxWidth: styles.oneSpace * 120 }]}>
      {!spotterDisabled && (
        <H2kEnhancedTextInput
          innerRef={ref}
          focusedRef={focusedRef}
          style={{ marginLeft: styles.oneSpace, marginRight: styles.oneSpace, flex: 1 }}
          label={t('screens.opLoggingTab.spotting.commentsLabel', 'Comments')}
          value={comments ?? suggested ?? ''}
          onChangeText={setComments}
          disabled={!online || spotterDisabled}
        />
      )}

      <H2kButton
        themeColor="tertiaryLighter"
        mode="contained"
        icon={online ? 'hand-wave' : 'cloud-off-outline'}
        onPress={handleSpotting}
        disabled={!online || spotterDisabled}
      // minWidth={styles.oneSpace * 18}
      >
        {spotterMessage}
      </H2kButton>
      <View style={{ flex: 0, flexDirection: 'row', position: 'absolute', top: styles.oneSpace * -2, right: 0 }}>
        {hooksWithSpotting.map((x, n) => (
          <H2kIcon
            key={x.key}
            name={x.icon}
            size={styles.normalFontSize * 1.2}
            color={styles.colors[colorForStatus(spotStatus[x.key])]}
          />
        ))}
      </View>
    </View>
  )
}

export function retrieveHooksWithSpotting({ isSelfSpotting, qso, operation, settings, navigation }) {
  const spotMethodKey = isSelfSpotting ? 'postSelfSpot' : 'postOtherSpot'
  const spotEnabledKey = isSelfSpotting ? 'isSelfSpotEnabled' : 'isOtherSpotEnabled'

  const activityHooks = findHooks('activity').filter((x) => (
    findRef(
      (isSelfSpotting ? operation : qso)?.refs,
      isSelfSpotting ? x.activationType : x.huntingType
    ) && x[spotMethodKey] &&
    (!x[spotEnabledKey] || (x[spotEnabledKey] && x[spotEnabledKey]({ operation, settings, navigation })))
  ))

  const spottingHooks = findHooks('spots').filter((x) => x[spotMethodKey])

  return [...activityHooks, ...spottingHooks]
}

export async function postSpots({ t, isSelfSpotting, qso, operation, vfo, comments, hooksWithSpotting, dispatch, setSpotterUI, setInProgress, setSpotStatus, setComments, setCurrentSecondaryControl, settings }) {
  hooksWithSpotting = hooksWithSpotting || []
  comments = comments || ''

  const status = {}
  let ok = true
  setSpotStatus && setSpotStatus(status)
  setInProgress && setInProgress(true)

  let [qCode, qRest] = comments?.split(' ', 2)
  if (!qCode?.match(/^Q[A-Z]{2}$/)) {
    qCode = undefined
    qRest = comments
  }
  let limitToThisHook
  if (comments.match(/ !(\w+)/)) {
    limitToThisHook = comments.match(/ !(\w+)/)[1].toLowerCase()
    comments = comments.replace(/ !(\w+)/, '')
  }

  for (const hook of hooksWithSpotting) {
    if (limitToThisHook) {
      if (hook.key.toLowerCase() !== limitToThisHook && hook.key.toLowerCase() !== `spot-${limitToThisHook}`) {
        continue
      }
    }

    setSpotterUI && setSpotterUI({
      message: t('screens.opLoggingTab.spotting.spotting', 'Spotting {{name}}…', { name: hook.shortName ?? hook.name }),
      disabled: true
    })
    status[hook.key] = await dispatch(isSelfSpotting ? hook.postSelfSpot({ t, operation, vfo, settings, comments, qCode, qRest }) : hook.postOtherSpot({ t, qso, comments, spotterCall: operation.stationCall || settings.operatorCall }))
    ok = ok && status[hook.key]
    setSpotStatus && setSpotStatus(status)
  }
  setInProgress && setInProgress(false)
  setComments && setComments(undefined)
  if (ok) {
    if (isSelfSpotting) dispatch(setOperationLocalData({ uuid: operation.uuid, spottedAt: new Date().getTime(), spottedFreq: vfo.freq, spottedComments: comments }))
    setTimeout(() => {
      setCurrentSecondaryControl && setCurrentSecondaryControl(undefined)
    }, 5000)
  }
}

export function useAutoRespotting({ t, operation, vfo, dispatch, settings, navigation }) {
  const hooksWithSpotting = useMemo(() => retrieveHooksWithSpotting({ isSelfSpotting: true, operation, settings, navigation }), [operation, settings, navigation])

  const thirtySecondsTick = useSelector(selectThirtySecondsTick)

  useEffect(() => {
    dispatch(setOperationLocalData({ uuid: operation.uuid, autoRespotting: false }))
    // Disable autoRespotting on start
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (operation?.local?.autoRespotting) {
      if (vfo?.freq !== operation?.local?.spottedFreq) {
        dispatch(setOperationLocalData({ uuid: operation.uuid, autoRespotting: false }))
      } else if (thirtySecondsTick - Math.max(operation?.local?.spottedAt, operation?.local?.respotTriedAt ?? 0) > MINUTES_FOR_AUTO_RESPOT * 60 * 1000) {
        // A spot that fails leaves `spottedAt` as it was, so timed from that alone the next tick would
        // post again: every 30 seconds, to every network, alert and all. Timed from the last try too,
        // a failing respot is retried on the same schedule as a working one.
        dispatch(setOperationLocalData({ uuid: operation.uuid, respotTriedAt: new Date().getTime() }))
        postSpots({ t, isSelfSpotting: true, operation, vfo, comments: operation?.local?.spottedComments ?? '', hooksWithSpotting, dispatch, settings })
      }
    }
    // We want to be more selective with our deps.
    // No need to include all `operation` or `vfo` or `settings`, even if they are passed to some functions
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [operation?.local?.autoRespotting, vfo?.freq, operation?.local?.spottedFreq, thirtySecondsTick])
}

const colorForStatus = (status) => {
  if (status === true) return 'importantLight'
  if (status === false) return 'errorLight'
  return 'onTertiaryLight'
}

export const spotterControl = {
  key: 'spotter',
  order: 50,
  icon: 'hand-wave',
  LabelComponent: ({ t, qso, operation, control, ...props }) => {
    let label = props.label || t('screens.opLoggingTab.spotting.selfSpottingLabel', 'Self-Spotting')
    let a11yLabel = t('screens.opLoggingTab.spotting.selfSpottingControls-a11y', 'Self-Spotting Controls')

    if (control.labelAsGeneralSpotting) {
      label = t('screens.opLoggingTab.spotting.spottingLabel', 'Spotting')
      a11yLabel = t('screens.opLoggingTab.spotting.spottingControls-a11y', 'Spotting Controls')
    } else if (qso?.their?.guess?.call && qso?.their?.guess?.baseCall) {
      label = t('screens.opLoggingTab.spotting.spottingLabel', 'Spotting')
      a11yLabel = t('screens.opLoggingTab.spotting.spottingControls-a11y', 'Spotting Controls')
    } else if (operation?.local?.autoRespotting) {
      label = t('screens.opLoggingTab.spotting.autoRespottingLabel', 'Auto-respotting')
      a11yLabel = t('screens.opLoggingTab.spotting.autoRespottingControls-a11y', 'Auto-respotting Controls')
    }

    if (operation?.local?.autoRespotting) {
      return (
        <LoggerChip {...props} icon={'recycle'} iconColor={'red'} accessibilityLabel={a11yLabel}>{label}</LoggerChip>
      )
    } else {
      return (
        <LoggerChip {...props} accessibilityLabel={a11yLabel}>{label}</LoggerChip>
      )
    }
  },

  accessibilityLabel: GLOBAL?.t?.('screens.opLoggingTab.spottingControls-a11y', 'Self-Spotting Controls') || 'Self-Spotting Controls',
  InputComponent: SpotterControlInputs,
  inputWidthMultiplier: 40,
  optionType: 'mandatory',
  onlyNewQSOs: false
}

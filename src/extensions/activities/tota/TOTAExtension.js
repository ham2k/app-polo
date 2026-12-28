// Copyright ©️ 2024-2025 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { bandForFrequency } from '@ham2k/lib-operation-data'
import { gridToLocation, distanceOnEarth } from '@ham2k/lib-geo-tools'
import { filterRefs, findRef, refsToString } from '@ham2k/lib-qson-tools'

import GLOBAL from '../../../GLOBAL'

import { loadDataFile, removeDataFile } from '../../../store/dataFiles/actions/dataFileFS'
import { LOCATION_ACCURACY } from '../../constants'

import { generateActivityOperationAccumulator, generateActivityScorer, generateActivitySumarizer } from '../../shared/activityScoring'

import { apiTOTA } from '../../../store/apis/apiTOTA'
import { Info } from './TOTAInfo'
import { totaFindAllByLocation, totaFindOneByReference, registerTOTADataFile } from './TOTADataFile'
import { TOTAActivityOptions } from './TOTAActivityOptions'
import { TOTALoggingControl } from './TOTALoggingControl'
import { TOTAPostSelfSpot } from './TOTAPostSelfSpot'
import { TOTAPostOtherSpot } from './TOTAPostOtherSpot'
import { dataFromSpotsQuery } from '../../shared/spotSources'

const Extension = {
  ...Info,
  category: 'locationBased',
  onActivationDispatch: ({ registerHook }) => async (dispatch) => {
    registerHook('activity', { hook: ActivityHook })
    registerHook('spots', { hook: SpotsHook })
    registerHook(`ref:${Info.huntingType}`, { hook: ReferenceHandler })
    registerHook(`ref:${Info.activationType}`, { hook: ReferenceHandler })

    registerTOTADataFile()
    await dispatch(loadDataFile('tota-all-towers', { noticesInsteadOfFetch: true }))
  },
  onDeactivationDispatch: () => async (dispatch) => {
    await dispatch(removeDataFile('tota-all-towers'))
  }
}
export default Extension

const ActivityHook = {
  ...Info,
  loggingControls: ({ operation, settings }) => {
    if (findRef(operation, Info.activationType)?.ref) {
      return [ActivatorLoggingControl]
    } else {
      return [HunterLoggingControl]
    }
  },
  postSelfSpot: TOTAPostSelfSpot,
  postOtherSpot: TOTAPostOtherSpot,
  Options: TOTAActivityOptions,
  generalHuntingType: ({ operation, settings }) => Info.huntingType,
  sampleOperations: ({ t, settings, callInfo }) => {
    return [
      // Regular Activation
      { refs: [{ type: Info.activationType, ref: 'OKR-0123', program: Info.shortName, name: t('extensions.tota.exampleRefName', 'Example Tower'), shortName: t('extensions.tota.activityOptions.exampleRefName', 'Example Tower'), label: `${Info.shortName} OKR-0123: ${t('extensions.tota.exampleRefName', 'Example Tower')}`, shortLabel: `${Info.shortName} OKR-0123` }] }
    ]
  }
}

const SpotsHook = {
  ...Info,
  sourceName: 'TOTA Cluster',
  fetchSpots: async ({ online, settings, dispatch, t }) => {
    if (GLOBAL?.flags?.services?.tota === false) return []

    let spots = []
    if (online) {
      const apiPromise = await dispatch(apiTOTA.endpoints.spots.initiate({}, { forceRefetch: true }))
      await Promise.all(dispatch(apiTOTA.util.getRunningQueriesThunk()))
      const apiResults = await dispatch((_dispatch, getState) => apiTOTA.endpoints.spots.select({})(getState()))

      apiPromise.unsubscribe && apiPromise.unsubscribe()
      spots = dataFromSpotsQuery(apiResults)?.spots || []
    }

    const today = new Date()
    const qsos = []
    for (const spot of spots) {
      if (!spot) continue
      const spotTime = Date.parse(spot.time_utc)
      if ((today - spotTime) > 1000 * 60 * 60) {
        continue // Some spots can be several hours old: cut off at 1 hour
      }
      const refDetails = await totaFindOneByReference(spot.tower_ref)
      const qso = {
        their: { call: spot.callsign?.toUpperCase() },
        freq: spot.frequency,
        band: spot.frequency ? bandForFrequency(spot.frequency) : 'other',
        mode: spot.mode?.toUpperCase(),
        refs: [{
          ref: spot.tower_ref,
          type: Info.huntingType
        }],
        spot: {
          timeInMillis: spotTime,
          source: Info.key,
          icon: Info.icon,
          label: `${spot.tower_ref}: ${refDetails?.name ?? t('extensions.tota.unknownRefName', 'Unknown Tower')}`,
          type: spot.comment?.match?.(/QRT/i) ? 'QRT' : undefined,
          sourceInfo: {
            comments: spot.comment,
            spotter: spot.spotter?.toUpperCase()
          }
        }
      }
      qsos.push(qso)
    }
    const dedupedQSOs = []
    const includedCalls = {}
    for (const qso of qsos) {
      if (!includedCalls[qso.their.call]) {
        includedCalls[qso.their.call] = true
        if (qso.spot.type !== 'QRT') dedupedQSOs.push(qso)
      }
    }
    return dedupedQSOs
  }
}

const HunterLoggingControl = {
  key: `${Info.key}/hunter`,
  order: 10,
  icon: Info.icon,
  label: ({ operation, qso }) => {
    const parts = [Info.shortName]
    const refCount = filterRefs(qso, Info.huntingType).length
    if (refCount === 1) parts.unshift('✓')
    else if (refCount > 1) parts.unshift(`×${refCount}`)
    return parts.join(' ')
  },
  InputComponent: TOTALoggingControl,
  optionType: 'optional'
}

const ActivatorLoggingControl = {
  key: `${Info.key}/activator`,
  order: 10,
  icon: Info.icon,
  label: ({ operation, qso }) => {
    const parts = [Info.shortNameDoubleContact]
    const refCount = filterRefs(qso, Info.huntingType).length
    if (refCount === 1) parts.unshift('✓')
    else if (refCount > 1) parts.unshift(`×${refCount}`)
    return parts.join(' ')
  },
  InputComponent: TOTALoggingControl,
  optionType: 'mandatory'
}

const ReferenceHandler = {
  ...Info,

  shortDescription: (operation) => refsToString(operation, Info.activationType),

  description: (operation) => {
    const refs = filterRefs(operation, Info.activationType)
    return [
      refs.map(r => r.ref).filter(x => x).join(', '),
      refs.map(r => r.name).filter(x => x).join(', ')
    ].filter(x => x).join(' • ')
  },

  iconForQSO: Info.icon,

  decorateRefWithDispatch: (ref) => async () => {
    if (ref.ref) {
      const reference = await totaFindOneByReference(ref.ref)
      if (reference) {
        return {
          ...ref,
          name: reference.name,
          grid: reference.grid,
          accuracy: LOCATION_ACCURACY.REASONABLE,
          label: `${Info.shortName} ${ref.ref}: ${reference.name}`,
          shortLabel: `${Info.shortName} ${ref.ref}`,
          program: Info.shortName
        }
      } else {
        return { ...ref, name: GLOBAL?.t?.('extensions.tota.unknownRefName', Info.unknownReferenceName) ?? Info.unknownReferenceName, program: Info.shortName }
      }
    }
  },

  extractTemplate: ({ ref, operation }) => {
    return { type: ref.type }
  },

  updateFromTemplateWithDispatch: ({ ref, operation }) => async (dispatch) => {
    if (operation?.grid) {
      const [lat, lon] = gridToLocation(operation.grid)

      let nearby = await totaFindAllByLocation(lat, lon, 0.25)
      nearby = nearby.map(result => ({
        ...result,
        distance: distanceOnEarth(result, { lat, lon })
      })).sort((a, b) => (a.distance ?? 9999999999) - (b.distance ?? 9999999999))

      if (nearby.length > 0) return { type: ref.type, ref: nearby[0]?.ref }
      else return { type: ref.type, name: GLOBAL?.t?.('extensions.tota.noRefsNearby', 'No towers nearby!') ?? 'No towers nearby!' }
    } else {
      return { type: ref.type }
    }
  },

  suggestOperationTitle: ({ ref }) => {
    if (ref.type === Info.activationType && ref.ref) {
      return { at: ref.ref, subtitle: ref.name }
    } else {
      return null
    }
  },

  suggestExportOptions: ({ operation, ref, settings }) => {
    if (ref?.type === Info.activationType && ref?.ref) {
      return [{
        format: 'adif',
        exportData: { refs: [ref] }, // exports only see this one ref
        nameTemplate: '{{>RefActivityName}}',
        titleTemplate: '{{>RefActivityTitle}}'
      }]
    }
  },

  adifFieldsForOneQSO: ({ qso, operation }) => {
    const huntingRefs = filterRefs(qso, Info.huntingType)
    const activationRefs = filterRefs(operation, Info.activationType).filter(ref => ref?.ref)
    const fields = []
    if (activationRefs[0]) fields.push({ MY_SIG: 'TOTA' }, { MY_SIG_INFO: activationRefs[0].ref })
    if (huntingRefs[0]) fields.push({ SIG: 'TOTA' }, { SIG_INFO: huntingRefs[0].ref })

    return fields
  },

  adifFieldCombinationsForOneQSO: ({ qso, operation }) => {
    const huntingRefs = filterRefs(qso, Info.huntingType)
    const rawActivationRef = findRef(operation, Info.activationType)
    const activationRef = rawActivationRef?.ref ? rawActivationRef : undefined
    let activationFields = []
    if (activationRef) {
      activationFields = [{ MY_SIG: 'TOTA' }, { MY_SIG_INFO: activationRef.ref }]
    }

    if (huntingRefs.length > 0) {
      return huntingRefs.map(huntingRef => [
        ...activationFields,
        { SIG: 'TOTA' }, { SIG_INFO: huntingRef.ref }
      ])
    } else {
      return [activationFields]
    }
  },

  scoringForQSO: generateActivityScorer({ info: Info }),
  accumulateScoreForOperation: generateActivityOperationAccumulator({ info: Info }),
  summarizeScore: generateActivitySumarizer({ info: Info })
}

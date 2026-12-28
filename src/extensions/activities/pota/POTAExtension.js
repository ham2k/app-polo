// Copyright ©️ 2024-2025 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { bandForFrequency } from '@ham2k/lib-operation-data'
import { parseCallsign } from '@ham2k/lib-callsigns'
import { gridToLocation, distanceOnEarth } from '@ham2k/lib-geo-tools'
import { annotateFromCountryFile } from '@ham2k/lib-country-files'
import { filterNearDupes, filterQSOsWithSectionRefs, filterRefs, findRef, mergeRefs, refsToString } from '@ham2k/lib-qson-tools'

import { loadDataFile, removeDataFile } from '../../../store/dataFiles/actions/dataFileFS'

import { Info } from './POTAInfo'
import { POTAActivityOptions } from './POTAActivityOptions'
import { potaFindParkByReference, potaFindParksByLocation, registerPOTAAllParksData } from './POTAAllParksData'
import { POTALoggingControl } from './POTALoggingControl'

import { POTAPostOtherSpot } from './POTAPostOtherSpot'
import { POTAPostSelfSpot } from './POTAPostSelfSpot'
import { apiPOTA, directLookupPark } from '../../../store/apis/apiPOTA'
import { LOCATION_ACCURACY } from '../../constants'
import { ConfirmFromSpotsHook } from './POTAConfirmFromSpots'
import GLOBAL from '../../../GLOBAL'
import { generateActivityDailyAccumulator, generateActivityScorer, generateActivitySumarizer } from '../../shared/activityScoring'
import { dataFromSpotsQuery } from '../../shared/spotSources'

const Extension = {
  ...Info,
  category: 'locationBased',
  onActivationDispatch: ({ registerHook }) => async (dispatch) => {
    registerHook('activity', { hook: ActivityHook })
    registerHook('spots', { hook: SpotsHook })
    registerHook('confirmation', { hook: ConfirmFromSpotsHook })
    registerHook(`ref:${Info.huntingType}`, { hook: ReferenceHandler })
    registerHook(`ref:${Info.activationType}`, { hook: ReferenceHandler })

    registerPOTAAllParksData()

    await dispatch(loadDataFile('pota-all-parks', { noticesInsteadOfFetch: true }))
  },
  onDeactivationDispatch: () => async (dispatch) => {
    await dispatch(removeDataFile('pota-all-parks'))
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
  postOtherSpot: POTAPostOtherSpot,
  postSelfSpot: POTAPostSelfSpot,
  Options: POTAActivityOptions,

  generalHuntingType: ({ operation }) => Info.huntingType,

  sampleOperations: ({ settings, callInfo, t }) => {
    return [
      // Regular Activation
      { refs: [{ type: Info.activationType, ref: 'XX-1234', name: t('extensions.pota.exampleRefName', 'Example National Park'), shortName: t('extensions.pota.activityOptions.exampleNP', 'Example NP'), program: Info.shortName, label: `${Info.shortName} XX-1234: Example National Park`, shortLabel: `${Info.shortName} XX-1234` }] }
    ]
  }
}

const SpotsHook = {
  ...Info,
  sourceName: 'POTA.app',
  fetchSpots: async ({ online, settings, dispatch }) => {
    if (GLOBAL?.flags?.services?.pota === false) return []

    let spots = []
    if (online) {
      const apiPromise = await dispatch(apiPOTA.endpoints.spots.initiate({}, { forceRefetch: true }))
      await Promise.all(dispatch(apiPOTA.util.getRunningQueriesThunk()))
      const apiResults = await dispatch((_dispatch, getState) => apiPOTA.endpoints.spots.select({})(getState()))

      apiPromise.unsubscribe && apiPromise.unsubscribe()
      spots = dataFromSpotsQuery(apiResults) || []
    }
    return spots.filter(spot => !spot.comments?.match(/QRT/i)).map(spot => {
      // An n-fer's other parks come in `otherReferences`, a comma-separated string, all in the
      // spot's `locationDesc`. One spot carries every park, so a hunter who picks it logs them all.
      // A malformed entry is skipped, not trusted: one throw here empties the whole spot list.
      const listed = Array.isArray(spot.otherReferences) ? spot.otherReferences : typeof spot.otherReferences === 'string' ? spot.otherReferences.split(',') : []
      const others = listed.filter(r => typeof r === 'string').map(r => r.trim()).filter(r => r)
      const references = [...new Set([spot.reference, ...others])]
      const qso = {
        their: { call: spot.activator },
        freq: spot.frequency,
        band: spot.frequency ? bandForFrequency(spot.frequency) : spot.band,
        mode: spot.mode,
        refs: references.map(ref => ({
          ref,
          type: Info.huntingType,
          ...(spot.locationDesc ? { location: spot.locationDesc } : {})
        })),
        spot: {
          timeInMillis: Date.parse(spot.spotTime + 'Z'),
          source: Info.key,
          icon: Info.icon,
          label: `${references.join(' ')}: ${[_simplifyPOTAStates(spot.locationDesc), spot.name].filter(x => x).join(' • ')}`,
          sourceInfo: {
            source: spot.source,
            id: spot.spotId,
            comments: spot.comments,
            spotter: spot.spotter,
            count: spot.count
          }
        }
      }

      return qso
    })
  },
  extraSpotInfo: async ({ online, settings, dispatch, spot }) => {
    if (GLOBAL?.flags?.services?.pota === false) return

    if (online) {
      const spotRef = findRef(spot, Info.huntingType)
      if (spotRef) {
        const args = { call: spot.their.call, park: spotRef.ref }
        const spotCommentPromise = await dispatch(apiPOTA.endpoints.spotComments.initiate(args))
        await Promise.all(dispatch(apiPOTA.util.getRunningQueriesThunk()))
        const spotCommentResults = await dispatch((_dispatch, getState) => apiPOTA.endpoints.spotComments.select(args)(getState()))
        spotCommentPromise.unsubscribe && spotCommentPromise.unsubscribe()
        const spotComments = spotCommentResults.data || []

        const filteredSpotComment = spotComments.find(x =>
          x.source.startsWith('Ham2K Portable Logger') &&
          x.comments.match(/\b[0-9]+-fer:(?: [A-Z0-9]+-(?:[0-9]{4,5}|TEST)){2,}$/)
        )
        if (filteredSpotComment) {
          const newRefs = filteredSpotComment.comments
            .match(/\b[0-9]+-fer: (.+)$/)[1]
            .split(' ')
            .map(ref => ({ ref, type: Info.huntingType }))
          spot.refs = mergeRefs(spot.refs, newRefs)
        }
      }
    }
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
  InputComponent: POTALoggingControl,
  inputWidthMultiplier: 30,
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
  InputComponent: POTALoggingControl,
  inputWidthMultiplier: 30,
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

  decorateRefWithDispatch: (ref) => async (dispatch) => {
    if (!ref?.ref || !ref.ref.match(Info.referenceRegex)) return { ...ref, ref: '', name: '', shortName: '', location: '' }
    let result

    const data = await potaFindParkByReference(ref.ref)
    if (data?.name) {
      result = {
        ...ref,
        name: data.name,
        location: data.location,
        label: `${Info.shortName} ${ref.ref}: ${data.name}`,
        shortLabel: `${Info.shortName} ${ref.ref}`,
        program: Info.shortName
      }
      // console.log('pota db lookup', data)
      if (data?.location?.indexOf(',') < 0) {
        result.accuracy = LOCATION_ACCURACY.REASONABLE
        result.grid = data.grid

        if (data.ref?.startsWith('US-') || data.ref?.startsWith('CA-') || data.ref?.startsWith('AU-')) {
          // For US, Canada or Australia, use the state/province.
          result.state = (data.location || '').split('-')[1]?.trim()
        }
      } else {
        result.possibleStates = (data.location || '').split(',').map(x => x.split('-', 2)[1]?.trim())
      }
    } else {
      const lookup = await dispatch(directLookupPark(ref.ref))

      if (lookup?.name) {
        result = {
          ...ref,
          name: lookup.name,
          location: lookup.locationDesc,
          label: `${Info.shortName} ${ref.ref}: ${lookup.name}`,
          shortLabel: `${Info.shortName} ${ref.ref}`,
          program: Info.shortName
        }
        if (lookup.locationDesc?.indexOf(',') < 0) {
          result.accuracy = LOCATION_ACCURACY.REASONABLE
          result.grid = lookup.grid6
        }

        console.log('pota lookup', lookup)
        if (lookup.locationDesc?.indexOf(',') >= 0) {
          result.possibleStates = (lookup.locationDesc || '').split(',').map(x => x.split('-', 2)[1]?.trim())
        } else {
          if (lookup.ref?.startsWith('US-') || lookup.ref?.startsWith('CA-') || lookup.ref?.startsWith('AU-')) {
            // For US, Canada or Australia, use the state/province.
            result.state = (lookup.locationDesc || '').split('-')[1]?.trim()
          }
        }
      } else {
        return { name: GLOBAL?.t?.('extensions.pota.unknownRefName', Info.unknownReferenceName ?? 'Unknown reference') ?? Info.unknownReferenceName, ...ref }
      }
    }
    return result
  },

  extractTemplate: ({ ref, operation }) => {
    return { type: ref.type }
  },

  updateFromTemplateWithDispatch: ({ t, ref, operation }) => async (dispatch) => {
    if (operation?.grid) {
      let info = parseCallsign(operation.stationCall || '')
      info = annotateFromCountryFile(info)
      const [lat, lon] = gridToLocation(operation.grid)

      let nearby = await potaFindParksByLocation(info.dxccCode, lat, lon, 0.25)
      nearby = nearby.map(result => ({
        ...result,
        distance: distanceOnEarth(result, { lat, lon })
      })).sort((a, b) => (a.distance ?? 9999999999) - (b.distance ?? 9999999999))

      if (nearby.length > 0) return { type: ref.type, ref: nearby[0]?.ref }
      else return { type: ref.type, name: t('extensions.pota.noRefsNearby', 'No parks nearby!') }
    } else {
      return { type: ref.type }
    }
  },

  suggestOperationTitle: ({ ref }) => {
    if (ref.type === Info.activationType && ref.ref) {
      return {
        at: ref.ref, subtitle: ref.name, shortSubtitle: ref.shortName, description: `${Info.shortName}: ${ref.ref}`
      }
    } else {
      return null
    }
  },

  // Every park the operation activates shares one option, and so one file,
  // unless the export uses old-style references (`refKey` below).
  keyForRef: () => Info.key,

  // POTA's uploader reads MY_POTA_REF and POTA_REF as comma-separated lists, so
  // one file covers every park of an n-fer, and every segment of a rove. With
  // old-style references, each park has a file of its own instead.
  suggestExportOptions: ({ operation, qsos, ref, settings }) => {
    if (ref?.type === Info.activationType && ref?.ref && settings?.exports?.[EXPORT_SETTINGS_KEY]?.oldStyleRefs) {
      // A file per park, holding the contacts of the segments at that park;
      // none for a park with no contacts.
      if (!activatedParks({ operation, qsos }).some(park => park.ref === ref.ref)) return []
      return [{
        format: 'adif',
        exportType: `${Info.key}-activator`,
        exportName: 'POTA Activation',
        refKey: `${Info.activationType}-${ref.ref}`,
        // The file claims this park alone, in every segment.
        exportData: { refs: [ref] },
        nameTemplate: '{{>RefActivityName}}',
        titleTemplate: '{{>RefActivityTitle}}'
      }]
    } else if (ref?.type === Info.activationType && ref?.ref) {
      const parks = activatedParks({ operation, qsos })
      const names = parks.map(park => park.name).filter(x => x).join(', ')
      return [{
        format: 'adif',
        exportType: `${Info.key}-activator`,
        exportName: 'POTA Activation',
        // A ref with no park: one naming a park would narrow the file to that
        // park's segments (`generateExportsForOptions`).
        exportRef: { type: Info.activationType },
        // Each QSO names the parks of its own segment.
        combineSegmentRefs: true,
        templateData: { ref: parks.map(park => park.ref).join(','), refName: names, refLabel: names, refShortName: names, refShortLabel: names },
        nameTemplate: '{{>RefActivityName}}',
        titleTemplate: '{{>RefActivityTitle}}'
      }]
    }
  },

  adifFieldsForOneQSO: ({ qso, operation }) => {
    // A blank hunted park, one not filled in yet, names no park: as the first,
    // it would leave SIG_INFO empty, and a reader of SIG_INFO miss the contact.
    const huntingRefs = filterRefs(qso, Info.huntingType).filter(ref => ref?.ref)
    const activationRefs = filterRefs(operation, Info.activationType).filter(ref => ref?.ref)

    const fields = []
    if (huntingRefs && huntingRefs[0]) {
      fields.push({ SIG: 'POTA' }, { SIG_INFO: huntingRefs[0]?.ref }, { POTA_REF: huntingRefs.map(ref => ref?.ref).filter(x => x).join(',') })
    }
    if (activationRefs && activationRefs[0]) {
      fields.push({ MY_SIG: 'POTA' }, { MY_SIG_INFO: activationRefs[0]?.ref }, { MY_POTA_REF: activationRefs.map(ref => ref?.ref).filter(x => x).join(',') })
    }
    return fields
  },

  adifFieldCombinationsForOneQSO: (params) => potaADIFFieldCombinations({ ...params, mainHandler: params.mainHandler && !params.templates?.exportSettings?.oldStyleRefs }),

  exportSettingsSwitches: ({ t }) => [{
    key: 'oldStyleRefs',
    label: t('extensions.pota.exportSettings.oldStyleRefs', 'Old-style ADIF references'),
    descriptionOn: t('extensions.pota.exportSettings.oldStyleRefsOn', 'A file for each park, and a record for each park in a park-to-park contact'),
    descriptionOff: t('extensions.pota.exportSettings.oldStyleRefsOff', 'One file for every park, and one record for each contact')
  }],

  scoringForQSO: generateActivityScorer({ info: Info }),
  accumulateScoreForDay: generateActivityDailyAccumulator({ info: Info }),
  summarizeScore: generateActivitySumarizer({ info: Info }),

  originalScoringForQSO: ({ qso, qsos, operation, ref: scoredRef }) => {
    const { band, mode } = qso
    const TWENTY_FOUR_HOURS_IN_MILLIS = 1000 * 60 * 60 * 24

    const refs = filterRefs(qso, Info.huntingType).filter(x => x.ref)
    const refCount = refs.length
    let value
    let type
    if (scoredRef?.ref) {
      type = Info.activationType
      value = refCount || 1
    } else {
      type = Info.huntingType
      value = refCount
    }

    if (value === 0) return { value: 0 } // If not activating, only counts if other QSO has a POTA ref
    // console.log('pota scoring', qso.their.call, scoredRef.type ?? '?', scoredRef.ref ?? '?')

    const nearDupes = filterNearDupes({ qso, qsos, operation, withSectionRefs: [scoredRef] })

    if (nearDupes.length === 0) {
      return { value, refCount, type }
    } else {
      const thisQSOTime = qso.startAtMillis ?? Date.now()
      const day = thisQSOTime - (thisQSOTime % TWENTY_FOUR_HOURS_IN_MILLIS)

      const sameDayDupes = nearDupes.filter(q => (q.startAtMillis - (q.startAtMillis % TWENTY_FOUR_HOURS_IN_MILLIS)) === day)

      const sameDay = sameDayDupes.length !== 0
      const sameBand = sameDayDupes.filter(q => q.band === band).length !== 0
      const sameMode = sameDayDupes.filter(q => q.mode === mode).length !== 0
      const sameBandMode = sameDayDupes.filter(q => q.band === band && q.mode === mode).length !== 0
      const sameRefs = sameDayDupes.filter(q => filterRefs(q, Info.huntingType).filter(r => refs.find(qr => qr.ref === r.ref)).length > 0).length !== 0
      const dupesHadRefs = sameDayDupes.filter(q => filterRefs(q, Info.huntingType).length !== 0).length !== 0

      if (sameBandMode && sameDay && (sameRefs || refs.length === 0)) {
        if (refs.length === 0 && dupesHadRefs && !qso.uuid) return { value: 0, refCount, notices: ['maybeDupe'], type }
        return { value: 0, refCount, alerts: ['duplicate'], type }
      } else {
        const notices = []
        if (refs.length > 0 && !sameRefs) notices.push('newRef') // only if at new ref
        if (!sameDay) notices.push('newDay')
        if (!sameMode) notices.push('newMode')
        if (!sameBand) notices.push('newBand')

        return { value, refCount, notices, type }
      }
    }
  },

  originalAccumulateScoreForDay: ({ qsoScore, score, operation, ref }) => {
    if (!ref?.ref) return score // No scoring if not activating
    if (!score?.key) score = undefined // Reset if score doesn't have the right shape
    score = score ?? {
      key: ref?.type,
      icon: Info.icon,
      label: Info.shortName,
      value: 0,
      refCount: 0,
      extraRefs: 0,
      refs: {},
      primaryRef: undefined,
      for: 'day'
    }

    if (!score.refs[ref.ref]) { // Track how many parks we're activating
      score.refs[ref.ref] = 1
      score.primaryRef = score.primaryRef || ref.ref
    } else {
      score.refs[ref.ref] += 1
    }

    if (score.primaryRef === ref.ref) { // Only do scoring for the primary ref
      score.value = score.value + qsoScore.value
      score.refCount = score.refCount + qsoScore.refCount
      if (qsoScore.refCount > 1) score.extraRefs = score.extraRefs + qsoScore.refCount - 1
    }

    return score
  },

  originalSummarizeScore: ({ score, operation, ref, section }) => {
    score.activated = score.value >= 10

    if (score.activated) {
      score.summary = '✓'
    } else {
      score.summary = `${score.value}/10`
    }

    if (score.refCount > 0) {
      const label = score.primaryRef ? 'P2P' : 'P'
      if (score.extraRefs > 0) {
        score.summary = [score.summary, `${score.refCount - score.extraRefs}+${score.extraRefs} ${label}`].filter(x => x).join(' • ')
      } else {
        score.summary = [score.summary, `${score.refCount} ${label}`].filter(x => x).join(' • ')
      }
    }
    score.longSummary = [score.summary, `${score.value} Contacts`].filter(x => x).join(' • ')

    return score
  }
}

// The export settings of POTA's own file. Their `oldStyleRefs` names one park
// per record, the way POTA's uploader read files before it took lists of parks:
// a file per park, and a record per hunted park.
const EXPORT_SETTINGS_KEY = `${Info.key}-adif-${Info.key}-activator`

// POTA's own file (`mainHandler`) is one record per contact, listing every
// park. A file that builds its records from POTA's — the state-park events',
// or POTA's own with old-style references — has one record per hunted park,
// each naming its park in SIG_INFO: those sponsors read SIG_INFO, and count a
// record per park. A contact from a segment that activated no park is in neither.
export function potaADIFFieldCombinations ({ qso, operation, mainHandler }) {
  if (!filterRefs(operation, Info.activationType).some(ref => ref?.ref)) return false

  const fields = ReferenceHandler.adifFieldsForOneQSO({ qso, operation })
  const huntingRefs = filterRefs(qso, Info.huntingType).filter(ref => ref?.ref)
  if (mainHandler || huntingRefs.length < 2) return [fields]

  const activationFields = fields.filter(field => Object.keys(field)[0].startsWith('MY_'))
  return huntingRefs.map(huntingRef => [
    ...activationFields,
    { SIG: 'POTA' }, { SIG_INFO: huntingRef.ref }, { POTA_REF: huntingRef.ref }
  ])
}

// The parks of the segments with contacts, once each, in the order the
// segments come; only segments that include every one of `withSectionRefs`.
// An operation with no contacts yet has the parks it starts with.
export function activatedParks ({ operation, qsos, withSectionRefs }) {
  const parks = []
  const add = (refs) => filterRefs(refs ?? [], Info.activationType).forEach(ref => {
    if (ref?.ref && !parks.find(park => park.ref === ref.ref)) parks.push(ref)
  })
  filterQSOsWithSectionRefs({ qsos: qsos ?? [], operation, withSectionRefs, filter: ({ sectionRefs }) => add(sectionRefs) })
  if (!(qsos ?? []).some(qso => !qso.event && !qso.deleted)) add(operation?.refs)
  return parks
}

function _simplifyPOTAStates (locationDesc) {
  if (!locationDesc) return ''
  const states = locationDesc.split(',')
  const oneState = states[0].split('-', 2)[1]?.trim()
  if (states.length > 1) {
    return `${oneState}+${states.length - 1}`
  } else {
    return oneState
  }
}

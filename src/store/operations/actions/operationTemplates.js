// Copyright ©️ 2025 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import Geolocation from '@react-native-community/geolocation'

import { locationToGrid6, locationToGrid8 } from '@ham2k/lib-geo-tools'

import { selectSettings } from '../../settings'
import { findBestHook } from '../../../extensions/registry'
import { setOperationData } from './setOperationData'
import GLOBAL from '../../../GLOBAL'
import { stationCallFields } from '../../../tools/stationCallFields'

export const getOperationTemplate = ({ operation, settings }) => {
  const template = {
    ...stationCallFields({ ...operation, stationCall: operation?.stationCall ?? settings.operatorCall }),
    operatorCall: operation?.operatorCall
  }

  if (operation.grid) {
    template.grid = true
  }

  const includedRefTypes = {}
  template.refs = []
  for (const ref of (operation?.refs ?? [])) {
    if (includedRefTypes[ref?.type] || !ref?.type) continue

    includedRefTypes[ref.type] = true

    const hook = findBestHook(`ref:${ref.type}`)
    if (hook?.extractTemplate) {
      try {
        // Let the hook decide how to clone the ref
        template.refs.push(hook.extractTemplate({ ref, operation }))
      } catch (error) {
        console.error('Error cloning ref', error)
      }
    } else if (ref.ref) {
      // Activities that use `ref` tend to also store more information that should not be cloned
      // so we default to just cloning the type
      template.refs.push({ type: ref.type })
    } else {
      // Other activities we probably want to default to copying all the data
      template.refs.push({ ...ref, ref: undefined })
    }
  }

  return template
}

export const getAllOperationTemplates = ({ settings, operations }) => {
  const templateKeys = {}
  const templates = []
  let firstKey = null

  // the first one is the new operation for which we want to provide templates, so we should ignore it
  operations = operations.slice(1)

  for (const operation of operations) {
    if (operation.deleted) continue

    const template = getOperationTemplate({ operation, settings })

    const keyParts = [template.allStationCalls ?? template.stationCall]
    if (template.operatorCall) keyParts.push(template.operatorCall)

    template.callsDescription = template.allStationCalls ?? template.stationCall
    if (template.operatorCall && template.operatorCall !== template.allStationCalls) template.callsDescription += ` (op ${template.operatorCall})`

    if (template.refs.length > 0) {
      keyParts.push(...template.refs.map(r => r.type).sort())
      template.refsDescription = template.refs.map(r => {
        const hook = findBestHook(`ref:${r.type}`)
        return hook?.shortName ?? r.type.toUpperCase()
      }).sort().join(', ')
    }

    if (template.grid) {
      keyParts.push('grid')
      template.refsDescription += ' (nearest)'
    }

    const key = keyParts.join('|')

    if (!firstKey) firstKey = key

    template.key = key

    if (templateKeys[key]) {
      templateKeys[key] += 1
    } else {
      templateKeys[key] = 1
      templates.push(template)
    }
  }
  const sortedTemplates = templates.map(t => ({ ...t, count: templateKeys[t.key] })).sort((a, b) => b.count - a.count)
  const mostRecentOpTemplate = sortedTemplates.find(t => t.key === firstKey)
  const sortedWithoutMostRecent = sortedTemplates.filter(t => t.key !== mostRecentOpTemplate.key)

  return [mostRecentOpTemplate, ...sortedWithoutMostRecent]
}

export const fillOperationFromTemplate = (operation, template) => async (dispatch, getState) => {
  const uuid = operation.uuid

  operation.refs = operation.refs ?? []

  const settings = selectSettings(getState())
  const updates = {}

  // All four call keys, absent ones included: a key the template leaves out would keep the call this
  // operation had before, beside the template's.
  Object.assign(updates, stationCallFields({ ...template, stationCall: template.stationCall ?? settings.operatorCall }))
  updates.operatorCall = template.operatorCall
  // Each write awaited: setOperationData stores the whole operation as it read it when dispatched, so
  // a later write that starts before this one lands would put the old station call back beside the
  // template's list.
  await dispatch(setOperationData({ uuid, ...updates }))
  operation = { ...operation, ...updates }

  if (template.grid) {
    operation.grid = await new Promise((resolve, reject) => {
      Geolocation.getCurrentPosition(
        info => {
          const { latitude, longitude } = info.coords
          if (settings?.useGrid8) resolve(locationToGrid8(latitude, longitude))
          else resolve(locationToGrid6(latitude, longitude))
        },
        error => {
          console.info('Geolocation error', error)
          resolve()
        }, {
          enableHighAccuracy: true,
          timeout: 1000 * 15 /* 15 seconds */,
          maximumAge: 1000 * 60 /* 1 minute */
        }
      )
    })
    await dispatch(setOperationData({ uuid, grid: operation.grid }))
  }

  const includedRefTypes = {}
  for (const ref of (template.refs ?? [])) {
    if (includedRefTypes[ref.type] || !ref.type) continue

    includedRefTypes[ref.type] = true

    const hook = findBestHook(`ref:${ref.type}`)
    let newRef
    if (hook?.updateFromTemplateWithDispatch) {
      try {
        // Let the hook decide how to clone the ref
        newRef = await dispatch(hook.updateFromTemplateWithDispatch({ t: GLOBAL.t, ref, operation }))
      } catch (error) {
        console.error('Error cloning ref', error)
      }
    } else if (hook?.updateFromTemplate) {
      try {
        // Let the hook decide how to clone the ref
        newRef = hook.updateFromTemplate({ t: GLOBAL.t, ref, operation })
      } catch (error) {
        console.error('Error cloning ref', error)
      }
    } else if (ref.ref) {
      // Activities that use `ref` tend to also store more information
      // so we default to just cloning the type
      newRef = { type: ref.type }
    } else {
      // Other activities we probably want to default to copying all the data
      newRef = { ...ref }
    }
    operation.refs.push(newRef)
    await dispatch(setOperationData({ uuid, refs: operation.refs }))
  }
}

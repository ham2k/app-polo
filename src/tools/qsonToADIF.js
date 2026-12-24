// Copyright ©️ 2024 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { escapeToUnicodeEntities, fmtADIFDate, fmtADIFTime, fmtISODateTime } from '@ham2k/lib-format-tools'
import { adifModeAndSubmodeForMode, frequencyForBand, modeForFrequency } from '@ham2k/lib-operation-data'

import packageJson from '../../package.json'
import { findBestHook } from '../extensions/registry'
import { basePartialTemplates, compileTemplateForOperation, extraDataForTemplates, templateContextForOneExport } from '../store/operations'
import { selectExportSettings } from '../store/settings'
import { refsForSegment } from './segmentRefs'

const DEBUG = false

export function qsonToADIF ({ operation, settings, qsos, handler, format, title, exportType, includeOtherRefs, combineSegmentRefs, ADIFNotesTemplate, ADIFCommentTemplate, ADIFQslMsgTemplate, onlyADIFFields }) {
  if (DEBUG) console.log('qsonToADIF operation', { ...operation })
  const templates = {
    key: `${handler.key}-${format}-${exportType ?? 'export'}`
  }

  const defaultSettings = selectExportSettings({ settings }, 'default')
  const handlerSettings = selectExportSettings({ settings }, templates.key, (handler?.defaultExportSettings && handler?.defaultExportSettings()))

  templates.exportSettings = { ...defaultSettings, ...handlerSettings }
  const privateData = (templates.exportSettings.privateData ?? handlerSettings.privateDataDefault)
  const ignoreLookupData = (templates.exportSettings.ignoreLookupData ?? handlerSettings.ignoreLookupDataDefault)

  // A program that reads only some fields, such as WWFF, names them in its export option's
  // `onlyADIFFields`: every other field is left out of the records and the header, and so are the
  // operation's events and the handler's own header fields, which only a full log carries.
  const allowedFields = onlyADIFFields ? new Set(onlyADIFFields) : undefined
  const allows = (name) => !allowedFields || allowedFields.has(name)

  templates.context = templateContextForOneExport({ settings, operation, handler })
  templates.partials = basePartialTemplates({ settings })
  templates.data = extraDataForTemplates({ settings })

  templates.notesTemplate = compileTemplateForOperation(templates.exportSettings?.ADIFNotesTemplate || ADIFNotesTemplate || '{{>ADIFNotes}}', templates)
  templates.commentsTemplate = compileTemplateForOperation(templates.exportSettings?.ADIFCommentTemplate || ADIFCommentTemplate || '{{>ADIFComment}}', templates)
  templates.qslmsgTemplate = compileTemplateForOperation(templates.exportSettings?.ADIFQslMsgTemplate || ADIFQslMsgTemplate || '{{>ADIFQslMsg}}', templates)

  let common = {
    refs: operation.refs,
    grid: operation.grid,
    state: operation.state,
    county: operation.county,
    stationCall: operation.stationCall ?? settings.operatorCall,
    templates
  }

  if (operation.local?.operatorCall || operation.operatorCall) {
    common.operatorCall = operation.local?.operatorCall || operation.operatorCall
  }

  // const eventQSOs = qsos.filter(qso => qso.event && !qso.deleted)

  let str = ''
  str += `ADIF for ${title || ([common.stationCall, operation?.title, operation.subTitle].filter(x => x).join(' ')) || 'Operation'} \n`
  str += adifField('ADIF_VER', '3.1.5', { newLine: true })
  str += adifField('PROGRAMID', 'Ham2K Portable Logger', { newLine: true })
  str += adifField('PROGRAMVERSION', packageJson.version, { newLine: true })
  if (operation.userTitle && privateData && allows('APP_HAM2K_OP_TITLE')) str += adifField('APP_HAM2K_OP_TITLE', escapeForHeader(operation.userTitle), { newLine: true })
  if (operation.notes && privateData && allows('APP_HAM2K_OP_NOTES')) str += adifField('APP_HAM2K_OP_NOTES', escapeForHeader(operation.notes), { newLine: true })

  if (handler.adifFieldsForHeader && !allowedFields) {
    str += escapeForHeader(handler.adifFieldsForHeader({ qsos, operation, common, mainHandler: true, privateData, templates }) ?? []).join('\n')
  }
  if (handler?.adifHeaderComment) str += escapeForHeader(handler.adifHeaderComment({ qsos, operation, common, mainHandler: true, privateData, templates })) + '\n'

  str += '<EOH>\n'

  qsos.forEach(qso => {
    if (qso.deleted) return
    if (qso.event) {
      if (privateData && !allowedFields) {
        if (qso.event.event === 'break' || qso.event.event === 'start') str += '\n'

        const eventRecord = `${fmtISODateTime(qso.startAtMillis)}: ${qso.event.note ?? qso.event.message ?? qso.event.description?.replaceAll(/ • /g, ' * ') ?? qso.event.event ?? ''}`
        str += adifField(`APP_HAM2K_${qso.event.event?.toUpperCase() || 'EVENT'}`, eventRecord, { newLine: true })

        if (qso.event.data) {
          str += adifField(`APP_HAM2K_${qso.event.event?.toUpperCase() || 'EVENT'}_DATA`, JSON.stringify(qso.event.data), { newLine: true })
        } else {
          const dataField = Object.keys(qso.event).find(key => key.endsWith('Data'))
          if (dataField) {
            str += adifField(`APP_HAM2K_${qso.event.event?.toUpperCase() || 'EVENT'}_DATA`, JSON.stringify(qso.event[dataField]), { newLine: true })
          }
        }

        if (qso.event.event === 'break' || qso.event.event === 'start') str += '\n'
      }

      if (qso.event.event === 'break' || qso.event.event === 'start') {
        const refs = refsForSegment({ refs: common.refs, segmentRefs: qso.event.operation?.refs, combineSegmentRefs })
        operation = { ...operation, ...qso.event.operation, refs }
        common = { ...common, ...qso.event.operation, refs }
        templates.context = templateContextForOneExport({ settings, operation, handler })
      }
      return
    }

    if (ignoreLookupData) {
      // We can't just delete all of `guess` because it also contains callsign parsing info like `entityPrefix`, `entityName`, etc.
      if (qso.their?.guess) {
        qso = {
          ...qso,
          their: {
            ...qso.their,
            guess: {
              ...qso.their.guess,
              name: undefined,
              city: undefined,
              state: undefined,
              county: undefined,
              country: undefined,
              grid: undefined,
              lat: undefined,
              lon: undefined
            }
          }
        }
      }
    }

    // Get the base handler's field combinations for this QSO
    // it might return an array of arrays,
    // meaning this QSO has to be represented by multiple ADIF rows (think POTA P2P, or QSO Party county line operations)
    let handlerFieldCombinations
    if (handler?.adifFieldCombinationsForOneQSO) {
      handlerFieldCombinations = handler.adifFieldCombinationsForOneQSO({ qso, operation, common, exportType, mainHandler: true, privateData, templates })
    } else if (handler?.adifFieldsForOneQSO) {
      handlerFieldCombinations = [handler.adifFieldsForOneQSO({ qso, operation, common, exportType, mainHandler: true, templates, privateData })]
    } else {
      handlerFieldCombinations = [[]]
    }

    if (handlerFieldCombinations === false || handlerFieldCombinations[0] === false) return

    // Now, for each field combination, we will generate an ADIF row
    handlerFieldCombinations.forEach((combinationFields, n) => {
      // We start with the general ADIF fields
      let fields = adifFieldsForOneQSO({ qso, operation, common, privateData, templates, timeOffset: n * 1000 })
      // Then we append the fields from the main handler's combinations
      fields = fields.concat(combinationFields)

      if (includeOtherRefs) {
        // And finally, we look at any handlers for other refs in the operation, or refs in the QSO itself
        // and ask them for more fields to add to this QSO.
        const refs = [...qso.refs || [], ...operation.refs || []]
        refs.filter(ref => ref.type).forEach(ref => {
          const secondaryRefHandler = findBestHook(`ref:${ref.type}`)

          if (secondaryRefHandler?.key === handler.key) return // Skip if it happens to be the same as the main handler

          if (secondaryRefHandler && secondaryRefHandler.key !== handler.key && secondaryRefHandler.adifFieldsForOneQSO) {
            const refFields = secondaryRefHandler.adifFieldsForOneQSO({ qso, operation, common, exportType, ref, privateData, templates }) || []
            refFields.forEach(refField => {
              const existingField = fields.find(field => Object.keys(field)[0] === Object.keys(refField)[0])
              if (existingField) {
                // If another field with the same name already exists. Keep the first one defined and ignore this one
                // unless it is `false`, in which case the field should be removed.
                if (refField[1] === false) {
                  existingField[1] = false
                }
              } else {
                fields = fields.concat([refField])
              }
            })
          }
        })
      }

      str += adifRow(fields, allows)
    })
  })

  return str
}

function escapeForHeader (str) {
  if (!str) return ''
  return str.replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function modeToADIF (mode, freq, qsoInfo) {
  const modeAndSubmode = adifModeAndSubmodeForMode(mode)
  if (modeAndSubmode.length > 1) {
    return [{ MODE: modeAndSubmode[0] }, { SUBMODE: modeAndSubmode[1] }]
  } else if (mode) {
    return [{ MODE: mode }]
  } else if (freq) {
    return [{ MODE: modeForFrequency(freq, qsoInfo) ?? 'SSB' }]
  } else {
    return [{ MODE: 'SSB' }]
  }
}

function adifFieldsForOneQSO ({ qso, operation, common, privateData, templates, timeOffset }) {
  timeOffset = timeOffset ?? 0
  const fields = [
    { CALL: qso.their.call },
    ...modeToADIF(qso.mode, qso.freq, qso?.our),
    { BAND: qso.band && qso.band !== 'other' ? qso.band : undefined },
    { FREQ: ((Number(qso.freq ?? frequencyForBand(qso.band, qso.mode)) / 1000).toFixed(6)) }, // Round to six decimals (Hz)
    { TX_PWR: qso.power },
    { RX_PWR: qso?.their?.power ?? qso?.guess?.power ?? qso?.their?.guess?.indicators?.includes('QRP') ? 5 : undefined },
    { QSO_DATE: fmtADIFDate(qso.startAtMillis + timeOffset) },
    { TIME_ON: fmtADIFTime(qso.startAtMillis + timeOffset) },
    { RST_RCVD: qso.their.sent },
    { RST_SENT: qso.our.sent },
    { SRX_STRING: qso.their.exchange },
    { STX_STRING: qso.our.exchange },
    { STATION_CALLSIGN: qso.our.call || common.stationCall },
    { OPERATOR: qso.our.operatorCall || common.operatorCall },
    { GRIDSQUARE: privateData && (qso.their?.grid ?? qso.their?.guess?.grid) },
    { MY_GRIDSQUARE: privateData && (qso?.our?.grid ?? common.grid) },
    { MY_STATE: qso?.our?.state ?? common.state },
    { MY_CNTY: privateData && _cleanCounty(qso?.our?.county ?? common.county, qso?.our?.state ?? common.state) },
    { NAME: privateData && (qso.their?.name ?? qso.their?.guess?.name) },
    { DXCC: qso.their?.dxccCode ?? qso.their?.guess?.dxccCode },
    { QTH: privateData && (qso.their?.city ?? qso.their?.guess?.city) },
    { COUNTRY: qso.their?.country ?? qso.their?.guess?.country },
    { STATE: qso.their?.state ?? qso.their?.guess?.state },
    { CNTY: privateData && _cleanCounty(qso.their?.county ?? qso.their?.guess?.county, qso.their?.state ?? qso.their?.guess?.state) },
    { CQZ: qso.their?.cqZone ?? qso.their?.guess?.cqZone },
    { ITUZ: qso.their?.ituZone ?? qso.their?.guess?.ituZone }
  ]
  // Only when there is one: an empty field here would keep out the section received in a Field Day contact
  if (qso.their.arrlSection) fields.push({ ARRL_SECT: qso.their.arrlSection })

  const templateContext = { ...templates.context, qso: { ...qso, notes: privateData ? qso.notes : '' } }
  let val
  if (templates.notesTemplate) {
    try {
      val = templates.notesTemplate(templateContext, { data: templates.data, partials: templates.partials })
      val = val.replaceAll(/\s+/g, ' ').trim()
    } catch (e) {
      console.error('Error compiling notes template', e)
      val = `ERROR: ${e.message}`
    }
    if (val) fields.push({ NOTES: val })
  }
  if (templates.commentsTemplate) {
    try {
      val = templates.commentsTemplate(templateContext, { data: templates.data, partials: templates.partials })
      val = val.replaceAll(/\s+/g, ' ').trim()
    } catch (e) {
      console.error('Error compiling comments template', e)
      val = `ERROR: ${e.message}`
    }
    if (val) fields.push({ COMMENT: val })
  }
  if (templates.qslmsgTemplate) {
    try {
      val = templates.qslmsgTemplate(templateContext, { data: templates.data, partials: templates.partials })
      val = val.replaceAll(/\s+/g, ' ').trim()
    } catch (e) {
      console.error('Error compiling qslmsg template', e)
      val = `ERROR: ${e.message}`
    }
    if (val) fields.push({ QSLMSG: val })
  }

  return fields
}

function adifRow (fields, allows = () => true) {
  return fields
    .filter(field => field[1] !== false)
    .filter(field => allows(Object.keys(field)[0]))
    .map(field => adifField(Object.keys(field)[0], Object.values(field)[0]))
    .join('') + '<EOR>\n'
}

function adifField (name, value, options = {}) {
  if (!value && !options.force) return ''
  if (typeof value !== 'string') value = value.toString()

  if (name === 'NAME' || name === 'MY_NAME') {
    // PoLo uses "smart" quotes and apostrophes in the NAME field,
    // when a lookup returns a nickname.
    value = value.replaceAll(/[“”]/g, '"')
    value = value.replaceAll(/[‘’]/g, "'")
  }

  value = escapeToUnicodeEntities(value)

  return `<${name}:${value?.length ?? 0}>${value}${options.newLine ? '\n' : ' '}`
}

function _cleanCounty (county, state) {
  if (!county) return undefined

  const parts = county.split(',')
  if (parts.length > 1) {
    return county
  } else {
    return [state, parts[0].trim()].filter(x => x).join(',')
  }
}

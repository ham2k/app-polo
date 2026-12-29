// Copyright ©️ 2025-2026 Sebastian Delmont <sd@ham2k.com>, 2025 Phillip Kessels <dl9pk@darc.de>
// SPDX-License-Identifier: MPL-2.0

import base64 from 'react-native-quick-base64'

import { gridToLocation, latitudeInMinutes, longitudeInMinutes } from '@ham2k/lib-geo-tools'
import { bandForFrequency, modeForFrequency } from '@ham2k/lib-operation-data'
import { fmtFreq, parseFreq } from '@ham2k/lib-format-tools'
import { findRef } from '@ham2k/lib-qson-tools'

import GLOBAL from '../../../GLOBAL'
import packageJson from '../../../../package.json'
import { fetchWithTimeout } from '../../../tools/fetchWithTimeout'
import { SpotsUnavailableError } from '../../shared/spotSources'

import { qpData, qpParseLocations, qpShortForQP } from './QSOPartiesExtension'
import { Info } from './QSOPartiesInfo'

const DEBUG = false

const APRS_SERVER = 'https://ametx.com:8888'
const MOBILE_TRACKER_SERVER = 'https://mobiletracker.stateqso.com'

// The Hub serves plain http only; this is the services Worker's https route to it, the same one HaLo uses.
const PARTY_HUB_SERVER = 'https://services.ham2k.net/qsopartyhub.com'

// The QSO Party Hub names a party's pages after its short unless the party says otherwise
// (`qsoPartyHubName`), and does not always name both pages alike: California's spots are
// posted to `cqp-spots.php` and listed on `caqp-table.php` (`qsoPartyHubTableName`).
export function qpHubPages (qp) {
  const spots = (qp?.qsoPartyHubName ?? qpShortForQP(qp)).toLowerCase()
  const table = (qp?.qsoPartyHubTableName ?? spots).toLowerCase()
  return { spots, table }
}

export const QSOPartiesPostSelfSpot = ({ operation, vfo, settings, comments }) => async (_dispatch, getState) => {
  const opRef = findRef(operation, Info.key)
  const qp = qpData({ ref: opRef })
  const counties = qpParseLocations({ qp, location: opRef?.location, qso: {} })

  // console.log('QP Self Spotting', { opRef, operation })

  if (opRef?.spotToQPHub) {
    let call = operation.stationCall

    if (operation.local?.isMultiStation) {
      call = `${call}/OP${operation.local.multiIdentifier ?? '0'}`
    }

    // console.log('-- spot to QP Hub')

    const url = `${PARTY_HUB_SERVER}/${qpHubPages(qp).spots}-spots.php`

    const form = new FormData()
    form.append('station', call ?? '?')
    form.append('frequency', fmtFreq(vfo.freq) || '00')
    form.append('county', counties?.[0]?.location || '')
    form.append('comment', [
      counties?.length > 1 ? counties?.map(county => county.location)?.join('/') : '',
      comments,
      '[via Ham2K]'
    ].filter(x => x).join(' '))
    form.append('poster', operation?.local?.operatorCall || settings?.operatorCall || '')

    try {
      const response = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          'User-Agent': `Ham2K Portable Logger/${packageJson.version}`
        },
        body: form
      })

      if (response.ok) {
        await response.text()
      } else {
        console.log('Error reporting data:', response)
        await response.text()
      }
    } catch (error) {
      console.log('Error reporting data:', error)
    }
  }

  if (opRef?.spotToAPRS && operation?.grid) {
    let call = operation.stationCall

    if (operation.local?.isMultiStation) {
      call = `${call}-${operation.local.multiIdentifier ?? '0'}`
    }

    console.log('-- spot to APRS')

    // See https://www.aprs-is.net/SendOnlyPorts.aspx and https://ham.packet-radio.net/packet/aprs-wb2osz/Understanding-APRS-Packets.pdf

    const header = `user ${call} pass ${_aprsPasscodeForCall(call)} vers Ham2K-PoLo ${packageJson?.version}`
    const message = `${qp.aprsShort ?? qp.short} ${fmtFreq(vfo.freq)} ${counties?.map(county => county.location)?.join('/')}`

    let command
    if (operation?.grid) {
      const [latitude, longitude] = gridToLocation(operation.grid)
      const latInfo = latitudeInMinutes(latitude)
      const lonInfo = longitudeInMinutes(longitude)
      command = [
        '!',
        latInfo.degrees.toString().padStart(2, '0'),
        latInfo.fractionalMinutes.toFixed(2).toString().padStart(5, '0'),
        latInfo.direction,
        '/',
        lonInfo.degrees.toString().padStart(3, '0'),
        lonInfo.fractionalMinutes.toFixed(2).toString().padStart(5, '0'),
        lonInfo.direction,
        '(', // Symbol for car with antenna
        message
      ].join('')
    } else {
      command = `:${message}`
    }

    // console.log('-- command', command)

    try {
      await fetchWithTimeout(APRS_SERVER, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'Accept-Type': 'text/plain',
          'User-Agent': `Ham2K Portable Logger/${packageJson.version}`,
          Authorization: `APRS-IS ${base64.encode(header)}`
        },
        body: `${call}>APRS,TCPIP*:${command}`
      })
    } catch (error) {
      console.log('Error reporting data:', error)
      return false
    }
  }
  return true
}

// The tracker keeps one feed per party, under the name its APRS messages carry: the state for most.
// It answers any other name with an error, so parties it lacks must not be asked for.
export function qpTrackerCode (qp) {
  if (!qp?.key || qp.key === 'NV' || qp.options?.entity === 'VE') return undefined
  return qp.aprsShort ?? qp.key
}

// Two services, two sources: either can be down while the other still has spots to show.
export const HubSpotsHook = {
  ...Info,
  sourceName: 'QSO Parties',

  sourceNameForRef: ({ ref, operation }) => {
    const qp = qpData({ ref })

    return qp.short ?? qp.name ?? 'QSO Party'
  },

  fetchSpots: async ({ online, operation }) => {
    const qp = qpData({ ref: findRef(operation, Info.activationType) })
    if (!online || !qp.key || GLOBAL?.flags?.services?.qphub === false) return []

    const body = await _fetchFromService(`${PARTY_HUB_SERVER}/${qpHubPages(qp).table}-table.php`)
    const table = body.match(/<table id=spots>(.*?)<\/table>/s)?.[1]
    if (table === undefined) throw new SpotsUnavailableError('No table of spots') // It has one even with no spots
    const rows = table.match(/<tr[^>]*>.*?<\/tr>/gs) || []
    rows.shift() // Remove header row
    if (DEBUG) console.log('-- Rows', rows)

    const calls = {}
    for (const row of rows) {
      const cells = (row.match(/<td>(.*?)<\/td>/gs) || []).map(cell => cell.replace(/<[^>]*>?/g, ''))

      const freq = parseFreq(cells[2])

      const spot = ({
        their: { call: cells[1] },
        freq,
        band: bandForFrequency(freq),
        mode: modeForFrequency(freq, { ituRegion: 2 }),
        refs: [{ type: Info.activationType, location: cells[3] }],
        spot: {
          timeInMillis: Date.parse(cells[0] + 'Z'),
          source: Info.key,
          icon: Info.icon,
          label: `${qpShortForQP(qp)}: ${[cells[3], cells[4]].filter(x => x).join(' • ')}`,
          sourceInfo: {
            source: 'QP Hub',
            comments: cells[4],
            spotter: cells[5]
          }
        }
      })
      if (!spot.their.call) continue
      if (!spot.freq) continue
      if (!spot.spot.timeInMillis) continue
      if (!calls[spot.their.call] || spot.spot.timeInMillis > calls[spot.their.call].spot.timeInMillis) {
        calls[spot.their.call] = spot
      }
    }
    if (DEBUG) console.log('-- Calls', calls)
    return Object.values(calls)
  }
}

export const MobileTrackerSpotsHook = {
  ...Info,
  key: `${Info.key}/mobiletracker`,
  sourceName: 'QSO Parties Mobile Tracker',

  sourceNameForRef: ({ ref }) => {
    const qp = qpData({ ref })

    return `${qp.key ? qpShortForQP(qp) : 'QSO Party'} Mobile Tracker`
  },

  fetchSpots: async ({ online, operation }) => {
    const qp = qpData({ ref: findRef(operation, Info.activationType) })
    const trackerCode = qpTrackerCode(qp)
    if (!online || !trackerCode || GLOBAL?.flags?.services?.qpmobiletracker === false) return []

    const body = await _fetchFromService(`${MOBILE_TRACKER_SERVER}/${trackerCode}/stations.geojson`)
    let features
    try {
      features = JSON.parse(body).features
    } catch (error) {
      throw new SpotsUnavailableError(error.message)
    }
    if (!Array.isArray(features)) throw new SpotsUnavailableError('Not a list of stations')
    if (DEBUG) console.log('-- Stations', features)

    const now = Date.now()
    const calls = {}
    for (const { properties } of features) {
      const { frequencies, text, countyCode } = properties ?? {}
      const call = properties?.call?.replace(/-\w+$/, '') // APRS numbers a call's devices: N0CALL-9
      const freq = parseFreq(frequencies?.find(x => x) ?? '')
      if (!call || !freq || calls[call]) continue

      // Stations beacon "NYQP 14.250 and a comment"
      const comment = (text ?? '').replace(new RegExp(`^${qp.aprsShort ?? qpShortForQP(qp)}\\s*[\\d.]*\\s*`, 'i'), '')
      calls[call] = {
        their: { call },
        freq,
        band: bandForFrequency(freq),
        mode: modeForFrequency(freq, { ituRegion: 2 }),
        refs: countyCode ? [{ type: Info.activationType, location: countyCode }] : [],
        spot: {
          timeInMillis: now, // The feed gives no time for these: they are where stations are now
          source: `${Info.key}/mobiletracker`,
          icon: Info.icon,
          label: `${qpShortForQP(qp)}: ${[countyCode, comment].filter(x => x).join(' • ')}`,
          sourceInfo: {
            source: 'Mobile Tracker',
            comments: text,
            spotter: call
          }
        }
      }
    }
    return Object.values(calls)
  }
}

async function _fetchFromService (url) {
  let response, body
  try {
    response = await fetchWithTimeout(url, {
      headers: { 'User-Agent': `Ham2K Portable Logger/${packageJson.version}` }
    })
    body = await response.text()
  } catch (error) {
    throw new SpotsUnavailableError(error.message)
  }
  if (!response.ok) throw new SpotsUnavailableError(`HTTP ${response.status}`)
  return body
}

function _aprsPasscodeForCall (call) {
  call = call.toUpperCase()
  call = call.split('-')[0]
  let passcode = 29666
  for (let index = 0; index < call.length; index += 2) {
    passcode = passcode ^ call.charCodeAt(index) * 256
    passcode = passcode ^ call.charCodeAt(index + 1)
  }
  passcode = passcode & 32767
  return passcode
}

// Copyright ©️ 2024-2025 Sebastian Delmont <sd@ham2k.com>
// Copyright ©️ 2025 Phillip Kessels <dl9pk@darc.de>
// SPDX-License-Identifier: MPL-2.0

import { Alert } from 'react-native'

import packageJson from '../../../../package.json'
import GLOBAL from '../../../GLOBAL'
import { reportError } from '../../../distro'

// The `{country}-{state}` areas a park can be spotted in: every one its park spans, or none when
// its location is unknown.
function spottableAreas (ref) {
  return (typeof ref.location === 'string' ? ref.location : '').split(',').map((area) => area.trim()).filter((area) => area)
}

// The parks one spot can carry, with the one area they share. POTA refuses an n-fer whose parks
// lie in different areas, so the first park leads and a park not confirmed to share an area with
// those before it (another area, or a location unknown on either side) is `leftOut`.
// `locationDesc` is named only when exactly one area remains.
export function spotParks (refs) {
  const group = []
  const leftOut = []
  let shared = []
  for (const ref of refs) {
    const areas = spottableAreas(ref)
    const narrowed = group.length === 0 ? areas : shared.filter((area) => areas.includes(area))
    if (group.length > 0 && narrowed.length === 0) {
      leftOut.push(ref)
      continue
    }
    shared = narrowed
    group.push(ref)
  }
  return { refs: group, leftOut, locationDesc: shared.length === 1 ? shared[0] : undefined }
}

// An n-fer whose parks share one known area names the others in `otherReferences`, with that
// area. Any other spot carries only the first park, in the shape a server without n-fers takes,
// since an n-fer of unconfirmed area risks POTA refusing it and posting nothing. Whenever the spot
// carries fewer parks than it was given, its comments list them all as `N-fer: …`, so a hunter
// still learns of every one.
//
// `otherReferences` is posted as an array, as pota.app's own spot form posts it; it is listed back
// as a comma-separated string, which is the shape POTAExtension reads.
export const POTAPostSpotAPI = async ({ t, calls, comments, freq, mode, refs, spotterCall }) => {
  if (GLOBAL?.flags?.services?.pota === false) return false

  if (refs.length > 0 && refs[0]?.ref) {
    const parks = spotParks(refs)
    const nfer = parks.refs.length > 1 && parks.locationDesc !== undefined
    const carried = nfer ? parks.refs : refs.slice(0, 1)
    const refComment = carried.length < refs.length ? `${refs.length}-fer: ${refs.map((x) => (x.ref)).join(' ')}` : ''

    for (const call of calls) {
      try {
        const response = await fetch('https://api.pota.app/spot', {
          method: 'POST',
          headers: { 'User-Agent': `Ham2K Portable Logger/${packageJson.version}` },
          body: JSON.stringify({
            activator: call,
            spotter: spotterCall,
            frequency: freq,
            reference: carried[0].ref,
            ...(nfer ? { otherReferences: carried.slice(1).map((x) => x.ref), locationDesc: parks.locationDesc } : {}),
            mode: mode ?? 'SSB',
            source: 'Ham2K Portable Logger',
            comments: [comments, refComment].filter((x) => (x)).join(' ')
          })
        })
        if (response.status !== 200) {
          const body = await response.text()
          Alert.alert(t('extensions.activities.pota.postSpotAPI.error', 'Error posting POTA spot'),
            t('extensions.activities.pota.postSpotAPI.serverResponse', 'Server responded with error {{status}}: {{body}}', { status: response.status, body }))
          // reportError('POTA Spotter http error', response, body)
          return false
        }
      } catch (error) {
        Alert.alert(t('extensions.activities.pota.postSpotAPI.error', 'Error posting POTA spot'), error.message)
        if (error.message !== 'Network request failed') {
          reportError('POTA Spotter error', error)
        }
        return false
      }
    }
    return true
  }
}

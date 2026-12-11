// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { distanceForQSON, locationForQSONInfo } from '@ham2k/lib-geo-tools'
import { parseCallsign } from '@ham2k/lib-callsigns'
import { DXCC_BY_PREFIX } from '@ham2k/lib-dxcc-data'
import { superModeForMode } from '@ham2k/lib-operation-data'

export const WRAPPED_MIN_QSOS = 50

// Gaps longer than this between two QSOs count as time off the air
const ON_AIR_GAP_MILLIS = 30 * 60 * 1000
const HOUR_MILLIS = 60 * 60 * 1000

// What makes an activation complete, as each program's extension scores it: how many
// QSOs, not counting dupes on the same band and mode, and whether they must all fall on
// one UTC day (POTA and SOTA, however many operations that day took) or in one operation. SOTA wants different stations.
// Programs not listed, or whose threshold depends on reference data PoLo looks up
// elsewhere (ZLOTA), count any activation with a QSO in it.
const ACTIVATION_RULES = {
  pota: { qsos: 10, perDay: true },
  sota: { qsos: 4, perDay: true, distinctCalls: true },
  wwff: { qsos: 44 },
  blha: { qsos: 25 },
  ela: { qsos: 25 },
  bca: { qsos: 50 },
  eca: { qsos: 50 },
  wwbota: { qsos: ref => ['S5', 'Z3'].includes(ref.split(/[/-]/)[1]) ? 10 : 25 }
}

// The reference programs whose hunting counts: the location-based activity extensions, by
// the ref type each logs for a hunted reference. A QSO's other refs, like the satellite it
// went through or a custom reference, aren't hunting.
const HUNTED_TYPES = ['bca', 'blha', 'eca', 'ela', 'gma', 'llota', 'mota', 'pga', 'pota', 'siota', 'sota', 'tota', 'wca', 'wwbota', 'wwff', 'zlota']

// Wrapped covers a UTC calendar year, the way hams date their logs
export function wrappedYearRange (year) {
  return { startMillis: Date.UTC(year, 0, 1), endMillis: Date.UTC(year + 1, 0, 1) }
}

/*
 * `qsos` are parsed QSO records, `operations` a map of operation uuid to operation,
 * `qsos` can include an operation's start and break events, even from before the year: they
 * say where each stretch of a roving operation was, and which references it activated.
 * `priorEntities` the entity prefixes worked before this year.
 *
 * Hour-of-day habits use the operator's local clock (a "night owl" is about their night,
 * not UTC's), so pass `utcOffsetMinutes` to fix it, or leave it out to use the device's.
 */
export function computeWrappedStats (options) {
  const steps = wrappedStatsSteps(options)
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

// The same, a few hundred QSOs at a time, letting the app draw and respond in between.
// `onProgress` hears how far along it is, from 0 to 1. Once `isCancelled` says so, it stops
// and resolves to nothing.
export async function computeWrappedStatsGradually (options, { onProgress, isCancelled } = {}) {
  const steps = wrappedStatsSteps(options)
  let step = steps.next()
  while (!step.done) {
    onProgress && onProgress(step.value)
    await new Promise(resolve => setTimeout(resolve, 0))
    if (isCancelled && isCancelled()) return undefined
    step = steps.next()
  }
  return step.value
}

const QSOS_PER_STEP = 250

// Yields the fraction of QSOs counted so far every QSOS_PER_STEP, and returns the stats
function * wrappedStatsSteps ({ qsos, operations = {}, priorEntities = [], year, utcOffsetMinutes }) {
  const { startMillis, endMillis } = wrappedYearRange(year)

  const yearQSOs = qsos
    .filter(qso => !qso.deleted && !qso.event && qso.startAtMillis >= startMillis && qso.startAtMillis < endMillis)
    .sort((a, b) => a.startAtMillis - b.startAtMillis)

  const stats = {
    year,
    qsoCount: yearQSOs.length,
    eligible: yearQSOs.length >= WRAPPED_MIN_QSOS
  }
  if (yearQSOs.length === 0) return stats

  const segments = operationSegments(qsos)

  const ourCalls = {}
  const theirCalls = {}
  const bands = {}
  const bandFrequencies = {}
  const modes = {}
  const days = {}
  const operationUUIDs = new Set()
  const entities = {}
  const hourOfWeek = Array.from({ length: 7 }, () => Array(24).fill(0))
  const hunted = {}
  const huntedQSOs = {}
  const activationContacts = {}
  const mapPoints = {}
  const ourPoints = {}
  const gridSquares = new Set()
  const fields = new Set()
  const ourGridSquares = new Set()
  let totalKm = 0
  let longest
  let longestCall
  let onAirMillis = 0

  for (let i = 0; i < yearQSOs.length; i++) {
    if (i > 0 && i % QSOS_PER_STEP === 0) yield i / yearQSOs.length
    const qso = yearQSOs[i]
    const theirCall = qso.their?.call
    const ourCall = qso.our?.call
    const operation = operations[qso.operation]
    // A rover's operation only keeps its latest stop; the segment says where this QSO was made
    const segment = segmentAt(segments[qso.operation], qso.startAtMillis)
    const ourRefs = segment?.refs ?? operation?.refs

    operationUUIDs.add(qso.operation)
    if (ourCall) increment(ourCalls, ourCall)
    if (theirCall) {
      increment(theirCalls, theirCall)
      if (!longestCall || theirCall.length > longestCall.length) longestCall = theirCall
    }
    if (qso.band) increment(bands, qso.band)
    if (qso.band && qso.freq) {
      bandFrequencies[qso.band] = bandFrequencies[qso.band] || {}
      increment(bandFrequencies[qso.band], Math.round(qso.freq))
    }
    if (qso.mode) increment(modes, qso.mode)
    const day = new Date(qso.startAtMillis).toISOString().substring(0, 10)
    increment(days, day)

    const entity = qso.their?.entityPrefix ?? qso.their?.guess?.entityPrefix
    if (entity) increment(entities, entity)

    const { weekday, hour } = localTimeParts(qso.startAtMillis, utcOffsetMinutes)
    hourOfWeek[weekday][hour]++

    const huntedTypes = new Set()
    for (const ref of qso.refs || []) {
      if (!ref.ref || !HUNTED_TYPES.includes(ref.type)) continue
      hunted[ref.type] = hunted[ref.type] || {}
      increment(hunted[ref.type], ref.ref)
      huntedTypes.add(ref.type)
    }
    // A 3-fer is one QSO, not three
    huntedTypes.forEach(type => increment(huntedQSOs, type))

    for (const ref of ourRefs || []) {
      if (!theirCall || !ref.ref || !ref.type?.endsWith('Activation') || ref.type === 'customActivation') continue
      const program = ref.type.replace(/Activation$/, '')
      const rule = ACTIVATION_RULES[program] ?? {}
      const key = [program, ref.ref, rule.perDay ? day : qso.operation].join('\u0001')
      activationContacts[key] = activationContacts[key] || new Set()
      activationContacts[key].add(rule.distinctCalls ? theirCall : [theirCall, qso.band, qso.mode].join(' '))
    }

    const ourGrid = qso.our?.grid || segment?.grid || operation?.grid
    const km = ourGrid && distanceForQSON({ our: { grid: ourGrid }, their: qso.their }, { units: 'km' })
    if (km) {
      totalKm += km
      if (!longest || km > longest.km) longest = { km, call: theirCall, startAtMillis: qso.startAtMillis }
    }

    const location = locationForQSONInfo(qso.their)
    if (location) {
      increment(mapPoints, `${Math.round(location.latitude)},${Math.round(location.longitude)}`)
      // From the exact location: the rounded dot can land in the next field over
      fields.add(maidenheadField(location))
    }
    // Looked-up grids count too, as everywhere else in PoLo
    const theirGrid = qso.their?.grid ?? qso.their?.guess?.grid
    if (theirGrid?.length >= 4) gridSquares.add(theirGrid.substring(0, 4).toUpperCase())
    if (ourGrid?.length >= 4) ourGridSquares.add(ourGrid.substring(0, 4).toUpperCase())
    const ourLocation = ourGrid && locationForQSONInfo({ grid: ourGrid })
    if (ourLocation) increment(ourPoints, `${Math.round(ourLocation.latitude)},${Math.round(ourLocation.longitude)}`)

    const next = yearQSOs[i + 1]
    if (next && next.startAtMillis - qso.startAtMillis <= ON_AIR_GAP_MILLIS) {
      onAirMillis += next.startAtMillis - qso.startAtMillis
    }
  }

  // An activation is a reference in one operation, or on one UTC day, and only counts
  // once it reaches its program's QSO threshold
  const activations = {}
  for (const [key, contacts] of Object.entries(activationContacts)) {
    const [program, ref] = key.split('\u0001')
    const needed = ACTIVATION_RULES[program]?.qsos ?? 1
    if (contacts.size < (typeof needed === 'function' ? needed(ref) : needed)) continue
    activations[program] = activations[program] || {}
    increment(activations[program], ref)
  }

  const busiestDay = ranked(days)[0]
  const entityKeys = Object.keys(entities)

  return {
    ...stats,
    first: { call: yearQSOs[0].their?.call, startAtMillis: yearQSOs[0].startAtMillis },
    last: { call: yearQSOs[yearQSOs.length - 1].their?.call, startAtMillis: yearQSOs[yearQSOs.length - 1].startAtMillis },
    operationCount: operationUUIDs.size,
    ourCalls: ranked(ourCalls),
    activeDays: Object.keys(days).length,
    busiestDay: { date: busiestDay.key, count: busiestDay.count },
    onAirMinutes: Math.round(onAirMillis / 60000),
    bestHour: bestHourRate(yearQSOs),
    bands: ranked(bands),
    // For each band, how many QSOs were made on each kHz of it
    bandFrequencies,
    modes: ranked(modes),
    // PHONE, CW or DATA, as PoLo groups modes elsewhere: USB and LSB are both phone
    modeFamilies: ranked(Object.entries(modes).reduce((families, [mode, count]) => {
      const family = superModeForMode(mode) ?? mode
      families[family] = (families[family] || 0) + count
      return families
    }, {})),
    hourOfWeek,
    uniqueCalls: Object.keys(theirCalls).length,
    topCalls: ranked(theirCalls).slice(0, 5),
    onceCalls: Object.values(theirCalls).filter(count => count === 1).length,
    entityCount: entityKeys.length,
    newEntities: entityKeys.filter(key => !priorEntities.includes(key)).sort(),
    topEntities: ranked(entities).slice(0, 5),
    continents: [...new Set(entityKeys.map(key => DXCC_BY_PREFIX[key]?.continents?.[0]).filter(Boolean))].sort(),
    distance: { totalKm: Math.round(totalKm), longest },
    mapPoints: pointList(mapPoints),
    ourPoints: pointList(ourPoints),
    gridSquareCount: gridSquares.size,
    // The Maidenhead fields (AA to RR) worked into
    fields: [...fields].sort(),
    ourGridSquareCount: ourGridSquares.size,
    activations: summarizeRefs(activations),
    hunted: summarizeRefs(hunted).map(summary => ({ ...summary, count: huntedQSOs[summary.program] })),
    longestCall,
    endings: callEndings(theirCalls)
  }
}

// For each operation, the stretches its start and break events began, in order, with the
// operation data each one changed: its refs, its grid
function operationSegments (qsos) {
  const segments = {}
  for (const qso of qsos) {
    if (qso.deleted || !['start', 'break'].includes(qso.event?.event) || !qso.event.operation) continue
    segments[qso.operation] = segments[qso.operation] || []
    segments[qso.operation].push({ at: qso.startAtMillis, refs: qso.event.operation.refs, grid: qso.event.operation.grid })
  }
  Object.values(segments).forEach(list => list.sort((a, b) => a.at - b.at))
  return segments
}

// The stretch a moment falls in, if its operation had any
function segmentAt (list, millis) {
  if (!list) return undefined
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].at <= millis) return list[i]
  }
  return undefined
}

// The 20° by 10° Maidenhead field a location is in, like FN
function maidenheadField ({ latitude, longitude }) {
  const col = Math.min(17, Math.max(0, Math.floor((longitude + 180) / 20)))
  const row = Math.min(17, Math.max(0, Math.floor((latitude + 90) / 10)))
  return String.fromCharCode(65 + col, 65 + row)
}

// The most QSOs logged within any 60 minutes, and when that hour started
function bestHourRate (sortedQSOs) {
  let best = { count: 0 }
  let start = 0
  sortedQSOs.forEach((qso, end) => {
    while (qso.startAtMillis - sortedQSOs[start].startAtMillis >= HOUR_MILLIS) start++
    const count = end - start + 1
    if (count > best.count) best = { count, startAtMillis: sortedQSOs[start].startAtMillis }
  })
  return best
}

// For each program (POTA, SOTA…), how many distinct references, the one visited most,
// and the few visited most after it
function summarizeRefs (byProgram) {
  return Object.entries(byProgram).map(([program, refs]) => {
    const top = ranked(refs)
    return { program, refCount: Object.keys(refs).length, count: sum(refs), topRef: top[0].key, topRefCount: top[0].count, topRefs: top.slice(0, 9) }
  }).sort((a, b) => b.refCount - a.refCount)
}

// For each letter a worked station's own call ends in, the call worked most. A portable
// prefix or suffix isn't theirs: VE3/K1ABC/P ends in C.
function callEndings (theirCalls) {
  const endings = {}
  for (const { key: call } of ranked(theirCalls)) {
    const letter = (parseCallsign(call).baseCall || call).slice(-1)
    if (/[A-Z]/.test(letter) && !endings[letter]) endings[letter] = call
  }
  return endings
}

function pointList (counts) {
  return Object.entries(counts).map(([key, count]) => {
    const [lat, lon] = key.split(',').map(Number)
    return { lat, lon, count }
  })
}

function localTimeParts (millis, utcOffsetMinutes) {
  if (utcOffsetMinutes === undefined) {
    const date = new Date(millis)
    return { weekday: date.getDay(), hour: date.getHours() }
  }
  const date = new Date(millis + utcOffsetMinutes * 60000)
  return { weekday: date.getUTCDay(), hour: date.getUTCHours() }
}

function increment (counts, key) {
  counts[key] = (counts[key] || 0) + 1
}

function sum (counts) {
  return Object.values(counts).reduce((total, count) => total + count, 0)
}

// Most first, ties in plain character order. Not localeCompare: on Android, Hermes builds a
// new collator in Java for every call, and sorting a year of calls ran the app out of memory.
// These keys are calls, references and bands, which plain order sorts fine.
function ranked (counts) {
  return Object.entries(counts)
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
}

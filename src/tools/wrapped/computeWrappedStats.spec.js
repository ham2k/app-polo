// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { computeWrappedStats, computeWrappedStatsGradually, WRAPPED_MIN_QSOS } from './computeWrappedStats'

const at = (iso) => Date.parse(iso)

function qso (iso, theirCall, extra = {}) {
  return {
    operation: 'op1',
    startAtMillis: at(iso),
    band: '20m',
    mode: 'SSB',
    our: { call: 'N0CALL' },
    their: { call: theirCall },
    ...extra
  }
}

function manyQSOs (count, extra = {}) {
  return Array.from({ length: count }, (_, i) => qso(`2026-03-01T${String(10 + Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00Z`, `K${i}AA`, extra))
}

const compute = (qsos, options = {}) => computeWrappedStats({ qsos, year: 2026, utcOffsetMinutes: 0, ...options })

describe('computeWrappedStats', () => {
  it('counts a UTC calendar year, so a New Year\'s Eve QSO in the Americas belongs to the next year', () => {
    const stats = compute([
      qso('2025-12-31T23:59:59Z', 'K1OLD'),
      qso('2026-01-01T00:00:00Z', 'K1FIRST'), // Still Dec 31st evening on the US east coast
      qso('2026-12-31T23:59:59Z', 'K1LAST'),
      qso('2027-01-01T00:00:00Z', 'K1NEXT')
    ])
    expect(stats.qsoCount).toBe(2)
    expect(stats.first.call).toBe('K1FIRST')
    expect(stats.last.call).toBe('K1LAST')
  })

  it('combines every call the operator used into one Wrapped', () => {
    const stats = compute([
      qso('2026-02-01T10:00:00Z', 'K1A'),
      qso('2026-02-01T10:01:00Z', 'K1B', { our: { call: 'N0CALL/P' } }),
      qso('2026-02-01T10:02:00Z', 'K1C', { our: { call: 'N0CALL/P' } })
    ])
    expect(stats.qsoCount).toBe(3)
    expect(stats.ourCalls).toEqual([{ key: 'N0CALL/P', count: 2 }, { key: 'N0CALL', count: 1 }])
  })

  it('leaves deleted QSOs out, since the operator removed them from their log', () => {
    const stats = compute([qso('2026-02-01T10:00:00Z', 'K1A'), qso('2026-02-01T10:01:00Z', 'K1B', { deleted: true })])
    expect(stats.qsoCount).toBe(1)
  })

  it('leaves out event entries like operation starts and breaks, which mark the log but aren\'t contacts', () => {
    const stats = compute([
      qso('2026-05-01T10:00:00Z', 'K1A'),
      { ...qso('2026-05-01T10:05:00Z', undefined), event: { event: 'break' } }
    ])
    expect(stats.qsoCount).toBe(1)
  })

  it(`is only offered from ${WRAPPED_MIN_QSOS} QSOs up, so a handful of contacts doesn't make a thin, sad deck`, () => {
    expect(compute(manyQSOs(WRAPPED_MIN_QSOS - 1)).eligible).toBe(false)
    expect(compute(manyQSOs(WRAPPED_MIN_QSOS)).eligible).toBe(true)
  })

  it('finds the best 60-minute rate across hour boundaries, not per clock hour', () => {
    const stats = compute([
      qso('2026-05-01T10:40:00Z', 'K1A'),
      qso('2026-05-01T10:50:00Z', 'K1B'),
      qso('2026-05-01T11:10:00Z', 'K1C'),
      qso('2026-05-01T11:39:00Z', 'K1D'),
      qso('2026-05-01T11:45:00Z', 'K1E')
    ])
    expect(stats.bestHour).toEqual({ count: 4, startAtMillis: at('2026-05-01T10:40:00Z') })
  })

  it('counts time on the air only between QSOs close together, not the days between operations', () => {
    const stats = compute([
      qso('2026-05-01T10:00:00Z', 'K1A'),
      qso('2026-05-01T10:20:00Z', 'K1B'),
      qso('2026-05-03T10:00:00Z', 'K1C')
    ])
    expect(stats.onAirMinutes).toBe(20)
  })

  it('places habits on the operator\'s own clock: 02:00Z is a 10pm session on the US east coast', () => {
    const stats = compute([qso('2026-05-06T02:00:00Z', 'K1A')], { utcOffsetMinutes: -4 * 60 })
    expect(stats.hourOfWeek[2][22]).toBe(1) // Tuesday, 22:00 local
  })

  it('measures distance from the operation\'s grid when the QSO has none of its own', () => {
    const stats = compute(
      [qso('2026-05-01T10:00:00Z', 'G4ABC', { their: { call: 'G4ABC', grid: 'IO91' } })],
      { operations: { op1: { grid: 'FN31' } } }
    )
    expect(stats.distance.longest.call).toBe('G4ABC')
    expect(stats.distance.totalKm).toBeGreaterThan(5000)
    expect(stats.distance.totalKm).toBeLessThan(6000)
  })

  it('calls an entity new only if it was never worked before this year', () => {
    const stats = compute([
      qso('2026-05-01T10:00:00Z', 'G4ABC', { their: { call: 'G4ABC', guess: { entityPrefix: 'G' } } }),
      qso('2026-05-01T10:01:00Z', 'JA1ABC', { their: { call: 'JA1ABC', guess: { entityPrefix: 'JA' } } })
    ], { priorEntities: ['G'] })
    expect(stats.entityCount).toBe(2)
    expect(stats.newEntities).toEqual(['JA'])
    // Continents come from each entity, whether new or not: G is in Europe, JA in Asia
    expect(stats.continents).toEqual(['AS', 'EU'])
  })

  it('counts hunts per program from the QSOs, each reference once however often it was worked', () => {
    const stats = compute([
      qso('2026-05-01T10:00:00Z', 'K1A', { refs: [{ type: 'pota', ref: 'US-0001' }] }),
      qso('2026-05-02T10:00:00Z', 'K1B', { refs: [{ type: 'pota', ref: 'US-0001' }] }),
      qso('2026-05-03T10:00:00Z', 'K1C', { refs: [{ type: 'pota', ref: 'US-0002' }, { type: 'sota', ref: 'W7W/LC-001' }] })
    ])
    expect(stats.hunted).toMatchObject([
      { program: 'pota', refCount: 2, count: 3, topRef: 'US-0001', topRefCount: 2 },
      { program: 'sota', refCount: 1, count: 1, topRef: 'W7W/LC-001', topRefCount: 1 }
    ])
    // Most hunted first, for the slide's stamps
    expect(stats.hunted[0].topRefs).toEqual([{ key: 'US-0001', count: 2 }, { key: 'US-0002', count: 1 }])
  })

  it('counts an N-fer as one hunted QSO, so a 2-fer doesn\'t double the slide\'s "in N QSOs"', () => {
    const twoFer = { refs: [{ type: 'pota', ref: 'US-0001' }, { type: 'pota', ref: 'US-0002' }] }
    const stats = compute([
      qso('2026-05-01T10:00:00Z', 'K1A', twoFer),
      qso('2026-05-01T10:05:00Z', 'K1B', twoFer)
    ])
    expect(stats.hunted).toMatchObject([{ program: 'pota', refCount: 2, count: 2 }])
    // Each park still got both QSOs
    expect(stats.hunted[0].topRefs).toEqual([{ key: 'US-0001', count: 2 }, { key: 'US-0002', count: 2 }])
  })

  it('doesn\'t call a satellite or a custom reference a hunt, so working SO-50 isn\'t "hunting"', () => {
    const stats = compute([
      qso('2026-05-01T10:00:00Z', 'K1A', { refs: [{ type: 'satellite', ref: 'SO-50' }] }),
      qso('2026-05-02T10:00:00Z', 'K1B', { refs: [{ type: 'custom', ref: 'MY-SPOT' }] })
    ])
    expect(stats.hunted).toEqual([])
  })

  describe('activations', () => {
    const park = (operation, ref = 'US-1234') => ({ [operation]: { refs: [{ type: 'potaActivation', ref }] } })
    const contacts = (count, iso, extra = {}) => Array.from({ length: count }, (_, i) => qso(iso.replace('00:00', `${String(i).padStart(2, '0')}:00`), `K${i}AA`, extra))

    it('only counts an activation once it reaches the program\'s threshold, so an attempt isn\'t claimed as a success', () => {
      const stats = compute([
        ...contacts(10, '2026-05-01T10:00:00Z', { operation: 'op1' }),
        ...contacts(9, '2026-06-01T10:00:00Z', { operation: 'op2' })
      ], { operations: { ...park('op1'), ...park('op2', 'US-5678') } })
      expect(stats.activations).toMatchObject([{ program: 'pota', refCount: 1, count: 1, topRef: 'US-1234', topRefCount: 1 }])
    })

    it('needs a POTA activation\'s QSOs on one UTC day, as POTA scores it, even when one operation runs past midnight', () => {
      const stats = compute([
        ...contacts(6, '2026-05-01T23:00:00Z'),
        ...contacts(6, '2026-05-02T00:00:00Z')
      ], { operations: park('op1') })
      expect(stats.activations).toEqual([])
    })

    it('adds up a day\'s QSOs at one park across operations, since restarting the log doesn\'t restart the activation', () => {
      const stats = compute([
        ...contacts(5, '2026-05-01T10:00:00Z', { operation: 'op1' }),
        ...contacts(5, '2026-05-01T14:00:00Z', { operation: 'op2' }).map(q => ({ ...q, their: { call: `${q.their.call}X` } }))
      ], { operations: { ...park('op1'), ...park('op2') } })
      expect(stats.activations[0]).toMatchObject({ program: 'pota', count: 1 })
    })

    it('doesn\'t count dupes toward the threshold, but does count the same station on another band', () => {
      const dupes = contacts(10, '2026-05-01T10:00:00Z').map(q => ({ ...q, their: { call: 'K1DUP' } }))
      expect(compute(dupes, { operations: park('op1') }).activations).toEqual([])
      dupes.forEach((q, i) => { q.band = ['20m', '40m', '15m', '10m', '17m', '30m', '12m', '6m', '80m', '60m'][i] })
      expect(compute(dupes, { operations: park('op1') }).activations).toHaveLength(1)
    })

    it('needs four different stations for SOTA, which counts stations rather than band contacts', () => {
      const operations = { op1: { refs: [{ type: 'sotaActivation', ref: 'W7W/LC-001' }] } }
      const sameStation = contacts(4, '2026-05-01T10:00:00Z').map((q, i) => ({ ...q, band: ['20m', '40m', '15m', '10m'][i], their: { call: 'K1DUP' } }))
      expect(compute(sameStation, { operations }).activations).toEqual([])
      expect(compute(contacts(4, '2026-05-01T10:00:00Z'), { operations }).activations).toHaveLength(1)
    })

    it('credits each stop of a rover to the park it was at, not the park the operation ended at', () => {
      // The operation itself only keeps its latest stop
      const operations = { op1: { grid: 'FN20', refs: [{ type: 'potaActivation', ref: 'US-0002' }] } }
      const event = (iso, ref, grid) => ({ operation: 'op1', startAtMillis: at(iso), event: { event: 'break', operation: { grid, refs: [{ type: 'potaActivation', ref }] } } })
      const stats = compute([
        // The first stop began the evening before, out of the year: it still says where these were
        event('2025-12-31T22:00:00Z', 'US-0001', 'FN31'),
        ...contacts(10, '2026-01-01T10:00:00Z'),
        event('2026-01-01T13:00:00Z', 'US-0002', 'FN20'),
        ...contacts(10, '2026-01-01T14:00:00Z')
      ], { operations })
      expect(stats.activations).toMatchObject([{ program: 'pota', refCount: 2 }])
      expect(stats.ourGridSquareCount).toBe(2)
    })

    it('leaves out custom activations, which have no rules of their own to complete', () => {
      const stats = compute(contacts(20, '2026-05-01T10:00:00Z'), { operations: { op1: { refs: [{ type: 'customActivation', ref: 'MY-SPOT' }] } } })
      expect(stats.activations).toEqual([])
    })
  })

  it('finds the letters worked stations\' own calls end in, ignoring portable prefixes and suffixes', () => {
    const stats = compute([
      qso('2026-05-01T10:00:00Z', 'VE3/K1ABC'),
      qso('2026-05-01T10:01:00Z', 'W1AW/P'),
      qso('2026-05-01T10:02:00Z', 'N1XYW'),
      qso('2026-05-01T10:03:00Z', 'N1XYW')
    ])
    // N1XYW was worked more than W1AW/P, so it's the one shown for W
    expect(stats.endings).toEqual({ C: 'VE3/K1ABC', W: 'N1XYW' })
  })

  it('adds modes up by family, so a phone operator\'s USB and LSB QSOs count together', () => {
    const stats = compute([
      qso('2026-05-01T10:00:00Z', 'K1A', { mode: 'USB' }),
      qso('2026-05-01T10:01:00Z', 'K1B', { mode: 'LSB' }),
      qso('2026-05-01T10:02:00Z', 'K1C', { mode: 'SSB' }),
      qso('2026-05-01T10:03:00Z', 'K1D', { mode: 'FT8' }),
      qso('2026-05-01T10:04:00Z', 'K1E', { mode: 'FT4' })
    ])
    // FT8 and FT4 together outnumber any one phone mode, but not phone as a whole
    expect(stats.modeFamilies).toEqual([{ key: 'PHONE', count: 3 }, { key: 'DATA', count: 2 }])
  })

  it('maps where on each band QSOs were made, to the kHz, for the bands slide\'s dial', () => {
    const stats = compute([
      qso('2026-05-01T10:00:00Z', 'K1A', { freq: 14074.2 }),
      qso('2026-05-01T10:01:00Z', 'K1B', { freq: 14073.9 }), // Same kHz once rounded
      qso('2026-05-01T10:02:00Z', 'K1C', { freq: 14250 }),
      qso('2026-05-01T10:03:00Z', 'K1D', { band: '40m', freq: 7030 }),
      qso('2026-05-01T10:04:00Z', 'K1E') // No frequency logged: counts for the band, but has no spot on it
    ])
    expect(stats.bandFrequencies).toEqual({ '20m': { 14074: 2, 14250: 1 }, '40m': { 7030: 1 } })
    expect(stats.bands).toEqual([{ key: '20m', count: 4 }, { key: '40m', count: 1 }])
  })

  it('counts stations worked only once, and four-character grid squares on both ends', () => {
    const stats = compute([
      qso('2026-05-01T10:00:00Z', 'K1A', { their: { call: 'K1A', grid: 'FN42ab' }, our: { call: 'N0CALL', grid: 'FN31pr' } }),
      qso('2026-05-01T10:01:00Z', 'K1A', { their: { call: 'K1A', grid: 'FN42' } }),
      qso('2026-05-01T10:02:00Z', 'K1B', { their: { call: 'K1B', grid: 'FN31' } })
    ], { operations: { op1: { grid: 'FN20' } } })
    expect(stats.onceCalls).toBe(1)
    expect(stats.gridSquareCount).toBe(2)
    // Our own grid comes from the QSO, or the operation when the QSO has none
    expect(stats.ourGridSquareCount).toBe(2)
  })

  it('counts grid squares found by a callsign lookup, since most operators never type one in', () => {
    const stats = compute([qso('2026-05-01T10:00:00Z', 'K1A', { their: { call: 'K1A', guess: { grid: 'EM73' } } })])
    expect(stats.gridSquareCount).toBe(1)
  })

  it('names the field a square is in from where it is, not from its rounded map dot', () => {
    // FM19's center is at 39.5°N, which rounds to 40°N, in FN's row
    const stats = compute([qso('2026-05-01T10:00:00Z', 'K1A', { their: { call: 'K1A', grid: 'FM19' } })])
    expect(stats.fields).toEqual(['FM'])
  })

  it('counts the same a few hundred QSOs at a time, reporting progress as it goes, so the screen can stay responsive', async () => {
    const qsos = manyQSOs(600)
    const progress = []
    const gradual = await computeWrappedStatsGradually({ qsos, year: 2026, utcOffsetMinutes: 0 }, { onProgress: p => progress.push(p) })
    expect(gradual).toEqual(compute(qsos))
    expect(progress.length).toBeGreaterThan(1)
    expect(progress).toEqual([...progress].sort((a, b) => a - b))
    expect(progress.every(p => p > 0 && p < 1)).toBe(true)
  })
})

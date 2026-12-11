// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

// A made-up year of QSOs, so every Wrapped slide can be seen without a real log

const STATIONS = [
  ['K1ABC', 'FN42', 'K'], ['W5XYZ', 'EM12', 'K'], ['VE3AAA', 'FN03', 'VE'], ['G4ABC', 'IO91', 'G'],
  ['DL1XX', 'JO62', 'DL'], ['JA1ZZZ', 'PM95', 'JA'], ['VK2DEF', 'QF56', 'VK'], ['LU1AA', 'GF05', 'LU'],
  ['EA8ZZ', 'IL18', 'EA8'], ['ZL1BB', 'RF72', 'ZL'], ['KH6CC', 'BL11', 'KH6'], ['PY2XX', 'GG66', 'PY'],
  ['N0QQ', 'EN34', 'K'], ['KX4YZ', 'EL96', 'K'], ['W7MTN', 'DN31', 'K'], ['XE1AB', 'EK09', 'XE']
]
const BANDS = ['20m', '20m', '20m', '40m', '40m', '15m', '10m', '17m']
const MODES = ['SSB', 'CW', 'CW', 'FT8']
// Where on each band the demo's CW, FT8 and SSB QSOs happen, in kHz
const DEMO_FREQS = {
  '20m': { CW: 14020, FT8: 14074, SSB: 14240 },
  '40m': { CW: 7025, FT8: 7074, SSB: 7180 },
  '17m': { CW: 18075, FT8: 18100, SSB: 18130 },
  '15m': { CW: 21025, FT8: 21074, SSB: 21280 },
  '10m': { CW: 28030, FT8: 28074, SSB: 28400 }
}
const PARKS = ['US-1234', 'US-1234', 'US-0890', 'US-4567']
const SUMMITS = ['W7W/LC-001', 'W7W/KG-042']
// One-off stations from all over, so the map fills in and calls end in most letters
const FARAWAY = [
  ['W', 'EM', 'K'], ['K', 'DM', 'K'], ['N', 'EN', 'K'], ['VE', 'FN', 'VE'], ['F', 'JN', 'F'], ['I', 'JN', 'I'],
  ['SP', 'KO', 'SP'], ['OH', 'KP', 'OH'], ['EA', 'IN', 'EA'], ['JA', 'QM', 'JA'], ['VK', 'QF', 'VK'], ['ZS', 'KG', 'ZS'],
  ['PY', 'GG', 'PY'], ['LU', 'GF', 'LU'], ['HL', 'PM', 'HL'], ['UA', 'KO', 'UA'], ['CE', 'FF', 'CE'], ['TI', 'EJ', 'TI']
]

export function demoWrappedData (year) {
  let seed = 7
  const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
  const pick = (list) => list[Math.floor(random() * list.length)]

  const operations = {}
  const qsos = []
  for (let op = 0; op < 40; op++) {
    const uuid = `demo-${op}`
    const refs = op % 3 === 0
      ? [{ type: 'potaActivation', ref: pick(PARKS) }]
      : op % 7 === 1 ? [{ type: 'sotaActivation', ref: pick(SUMMITS) }] : []
    operations[uuid] = { uuid, grid: refs[0]?.type === 'sotaActivation' ? 'CN87' : refs[0] ? 'FN32' : 'FN31', refs }
    let millis = Date.UTC(year, 0, 1) + Math.floor(random() * 360) * 86400000 + (12 + Math.floor(random() * 10)) * 3600000
    const count = 10 + Math.floor(random() * 40)
    for (let i = 0; i < count; i++) {
      const [call, grid, entityPrefix] = random() < 0.6 ? pick(STATIONS) : farawayStation(random, pick)
      millis += (1 + Math.floor(random() * 6)) * 60000
      const band = pick(BANDS)
      const mode = pick(MODES)
      qsos.push({
        uuid: `${uuid}-${i}`,
        operation: uuid,
        startAtMillis: millis,
        band,
        mode,
        // Spread around each mode's spot without drawing on `random`, so the rest of the demo stays put
        freq: DEMO_FREQS[band][mode] + ((i * 37 + op * 11) % 60) * (mode === 'FT8' ? 0.05 : mode === 'CW' ? 0.5 : 1),
        our: { call: op % 5 === 0 ? 'N0CALL/P' : 'N0CALL' },
        their: { call, grid, guess: { entityPrefix } },
        refs: random() < 0.15
          ? [{ type: 'pota', ref: random() < 0.3 ? 'US-0001' : `US-${String(Math.floor(random() * 9000) + 1000)}` }]
          : random() < 0.04 ? [{ type: 'sota', ref: pick(SUMMITS) }] : []
      })
    }
  }
  return { qsos, operations, priorEntities: ['K', 'VE', 'G', 'DL'] }
}

function farawayStation (random, pick) {
  const [prefix, field, entityPrefix] = pick(FARAWAY)
  const suffix = Array.from({ length: 1 + Math.floor(random() * 3) }, () => String.fromCharCode(65 + Math.floor(random() * 26))).join('')
  const square = `${Math.floor(random() * 10)}${Math.floor(random() * 10)}`
  return [`${prefix}${1 + Math.floor(random() * 9)}${suffix}`, `${field}${square}`, entityPrefix]
}

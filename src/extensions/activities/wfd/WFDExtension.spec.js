// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0
/* global Buffer */

// Winter Field Day's log and score against the 2027 rules: https://winterfieldday.org/sop.php

const mockHooks = {}
jest.mock('../../registry', () => ({
  findBestHook: (category) => mockHooks[category]?.[0],
  findHooks: (category) => mockHooks[category] ?? []
}))
jest.mock('../../../store/settings', () => ({ selectExportSettings: ({ settings }, key, defaults) => settings?.exports?.[key] ?? defaults ?? {} }))
jest.mock('../../../store/operations', () => jest.requireActual('../../../store/operations/actions/dataExchangeActions/dataExportOptions'))
jest.mock('react-native-blob-util', () => ({}))
jest.mock('react-native-quick-base64', () => ({ encode: (text) => Buffer.from(text, 'utf8').toString('base64') }))
jest.mock('../../../ui', () => ({}))
jest.mock('./WFDActivityOptions', () => ({}))

import WFDExtension from './WFDExtension'
import { dataExportOptions } from '../../../store/operations/actions/dataExchangeActions/dataExportOptions'
import { generateExportsForOptions } from '../../../store/operations/actions/dataExchangeActions/generateExports'

beforeAll(() => {
  WFDExtension.onActivation({
    registerHook: (category, { hook }) => { mockHooks[category] = [...(mockHooks[category] ?? []), hook] }
  })
})

const START = Date.UTC(2027, 0, 23, 16, 5)

const ourRef = { type: 'wfd', class: '3O', location: 'ENY', objectiveMultiplier: 4 }
const operation = { uuid: 'op', stationCall: 'KI2D', startAtMillisMin: START, startAtMillisMax: START, refs: [ourRef] }

let minute = 0
function contact (call, band, mode, { class: theirClass = '1H', location = 'NNJ', refs = [], ...rest } = {}) {
  minute += 1
  return {
    uuid: `q${minute}`,
    startAtMillis: START + minute * 60000,
    band,
    mode,
    their: { call },
    our: { call: 'KI2D' },
    refs: [{ type: 'wfd', class: theirClass, location }, ...refs],
    ...rest
  }
}

describe('the Winter Field Day ADIF', () => {
  function wfdOption ({ settings, qsos = [], call = 'KI2D' }) {
    return dataExportOptions({ operation, qsos, settings, ourInfo: { call } }).find(option => option.handler.key === 'wfd')
  }

  // The rules ask for CLASS and ARRL_SECT as each station sent them. Writing our own gives every
  // contact the same exchange, and the log no longer says what was copied.
  it('gives each contact the class and section that station sent', async () => {
    const qsos = [contact('KN2X', '40m', 'CW', { class: '2H', location: 'NNJ' }), contact('WC3W', '20m', 'SSB', { class: '1M', location: 'NFL' })]
    const settings = { operatorCall: 'KI2D', exports: {} }
    const state = { operations: { info: { op: operation } }, qsos: { qsos: { op: qsos } }, settings }
    const [result] = await generateExportsForOptions('op', [wfdOption({ settings, qsos })], { dataURI: true })(() => {}, () => state)
    const records = Buffer.from(result.uri.split(',')[1], 'base64').toString('utf8').split('<EOH>')[1].split('<EOR>').slice(0, -1)
      .map(record => [...record.matchAll(/<(CALL|CONTEST_ID|CLASS|ARRL_SECT):\d+>([^<]*)/g)].map(([, name, value]) => `${name}=${value.trim()}`))

    expect(records).toEqual([
      ['CALL=KN2X', 'CONTEST_ID=WFD', 'CLASS=2H', 'ARRL_SECT=NNJ'],
      ['CALL=WC3W', 'CONTEST_ID=WFD', 'CLASS=1M', 'ARRL_SECT=NFL']
    ])
  })

  it('is named after the event callsign alone, over the operator\'s own file names', () => {
    const settings = { operatorCall: 'KI2D', useCompactFileNames: true, exports: { 'wfd-adif-export': { customTemplates: true, nameTemplate: '{{op.date}} mine' } } }
    expect(wfdOption({ settings }).fileName).toEqual('KI2D.adi')
    expect(wfdOption({ settings, call: 'KI2D/P' }).fileName).toEqual('KI2D-P.adi')
    expect(wfdOption({ settings, call: undefined }).fileName).not.toEqual('.adi')
  })
})

describe('the Winter Field Day score', () => {
  function score (qsos) {
    const handler = mockHooks['ref:wfd'][0]
    let total
    const verdicts = qsos.map(qso => {
      const qsoScore = handler.scoringForQSO({ qso, qsos, operation, ref: ourRef, score: total })
      total = handler.accumulateScoreForOperation({ qsoScore, score: total, operation, ref: ourRef })
      return qsoScore
    })
    return { verdicts, total, values: verdicts.map(v => v.value) }
  }

  it('multiplies the points by the objectives, 1 for phone and 2 for CW and digital', () => {
    const { values, total } = score([contact('KN2X', '40m', 'SSB'), contact('KN2X', '40m', 'CW'), contact('KN2X', '40m', 'PSK31')])
    expect(values).toEqual([1, 2, 2])
    expect(total.total).toEqual(5 * 5)
  })

  it('gives nothing for the WARC bands and 60 meters', () => {
    const { verdicts, total } = score(['60m', '30m', '17m', '12m'].map(band => contact('KN2X', band, 'CW')))
    expect(verdicts.map(v => [v.value, v.alerts])).toEqual(Array(4).fill([0, ['invalidBand']]))
    expect(total).toBeUndefined()
  })

  it('gives nothing for the WSJT modes, nor for their submodes', () => {
    const modes = ['FT8', 'FT4', 'FT2', 'FST4', 'FST4W', 'JT4', 'JT4F', 'JT9', 'JT9H FAST', 'JT65', 'JT65B', 'Q65', 'Q65-30A', 'MSK144', 'WSPR', 'ECHO']
    const { verdicts } = score(modes.map(mode => contact('KN2X', '40m', mode)))
    expect(verdicts.map(v => [v.value, v.alerts])).toEqual(modes.map(() => [0, ['invalidMode']]))
  })

  // WSJT-X sends JTTY too, but the organizers allow it
  it('takes the other digital modes', () => {
    const modes = ['JTTY', 'JS8', 'RTTY', 'PSK31', 'SSTV', 'OLIVIA']
    expect(score(modes.map((mode, i) => contact(`K${i}AA`, '40m', mode))).values).toEqual(modes.map(() => 2))
  })

  // Comparing the logged mode rather than its group counts SSB and then FM, or RTTY and then PSK, twice
  it('counts a station once per band in each of phone, CW and digital', () => {
    for (const [first, second] of [['SSB', 'FM'], ['USB', 'LSB'], ['RTTY', 'PSK31'], ['CW', 'MCW']]) {
      const { verdicts } = score([contact('KN2X', '2m', first), contact('KN2X', '2m', second), contact('KN2X', '6m', second)])
      expect(verdicts[0].value).toBeGreaterThan(0)
      expect(verdicts[1]).toMatchObject({ value: 0, alerts: ['duplicate'] })
      expect(verdicts[2].value).toBeGreaterThan(0)
    }
  })

  it('counts MCW with CW, not with the digital modes', () => {
    expect(score([contact('KN2X', '2m', 'PSK31'), contact('KN2X', '2m', 'MCW')]).values).toEqual([2, 2])
  })

  it('gives nothing for a contact through a satellite', () => {
    expect(score([contact('KN2X', '2m', 'FM', { refs: [{ type: 'satellite', ref: 'SO-50' }] })]).values).toEqual([0])
  })

  // Otherwise the contact that does count is refused as a duplicate of one that didn't
  it('still counts a station first worked in a way that earns nothing', () => {
    expect(score([contact('KN2X', '40m', 'FT8'), contact('KN2X', '40m', 'RTTY')]).values).toEqual([0, 2])
    expect(score([contact('KN2X', '2m', 'FM', { refs: [{ type: 'satellite', ref: 'SO-50' }] }), contact('KN2X', '2m', 'FM')]).values).toEqual([0, 1])
  })
})

describe('the Winter Field Day exchange', () => {
  function fieldsFor (qso) {
    const fields = mockHooks.activity[0].mainExchangeForOperation({ qso, qsos: [], operation, updateQSO: () => {}, styles: { text: {} }, refStack: [] })
    return { theirClass: fields[0].props, location: fields[1].props }
  }

  it('takes stations of ten transmitters or more', () => {
    const errorFor = (theirClass) => !!fieldsFor({ refs: [{ type: 'wfd', class: theirClass }] }).theirClass.error
    expect(['1H', '9I', '10O', '20M'].map(errorFor)).toEqual([false, false, false, false])
    expect(['0H', '1A', 'H', '1'].map(errorFor)).toEqual([true, true, true, true])
  })

  // RAC split Yukon off in 2025; ARRL Field Day still counts it in the Territories
  it('fills in Yukon as its own section, and the rest of the north as Territories', () => {
    const locationFor = (prefix) => fieldsFor({ their: { guess: { prefix, entityPrefix: 'VE' } } }).location.value
    expect(['VY1', 'VE8', 'VY0'].map(locationFor)).toEqual(['YT', 'TER', 'TER'])
  })
})

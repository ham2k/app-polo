// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0
/* global Buffer */

// The Field Day log as exported. In ADIF, CLASS and ARRL_SECT describe the contacted station
// (https://adif.org/316/ADIF_316.htm#QSO_Field_CLASS): what they sent us, not what we sent them.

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
jest.mock('./FDActivityOptions', () => ({}))

import FDExtension from './FDExtension'
import ADIFExtension from '../../core/adif'
import { dataExportOptions } from '../../../store/operations/actions/dataExchangeActions/dataExportOptions'
import { generateExportsForOptions } from '../../../store/operations/actions/dataExchangeActions/generateExports'

beforeAll(async () => {
  const registerHook = (category, { hook }) => { mockHooks[category] = [...(mockHooks[category] ?? []), hook] }
  FDExtension.onActivation({ registerHook })
  await ADIFExtension.onActivationDispatch({ registerHook })(() => {})
})

const START = Date.UTC(2026, 5, 27, 18, 15)

const operation = {
  uuid: 'op',
  stationCall: 'KI2D',
  startAtMillisMin: START,
  startAtMillisMax: START + 60000,
  refs: [{ type: 'fd', class: '3A', location: 'ENY' }]
}
const qsos = [
  { uuid: 'q1', key: 'q1', startAtMillis: START, band: '40m', mode: 'CW', freq: 7030, their: { call: 'KN2X' }, our: { call: 'KI2D' }, refs: [{ type: 'fd', class: '1D', location: 'NNJ' }] },
  { uuid: 'q2', key: 'q2', startAtMillis: START + 60000, band: '20m', mode: 'SSB', freq: 14250, their: { call: 'WC3W' }, our: { call: 'KI2D' }, refs: [{ type: 'fd', class: '2F', location: 'NFL' }] }
]
const settings = { operatorCall: 'KI2D', exports: {} }

async function recordsFor (handlerKey) {
  const option = dataExportOptions({ operation, qsos, settings, ourInfo: { call: 'KI2D' } }).find(o => o.handler.key === handlerKey && o.format === 'adif')
  const state = { operations: { info: { op: operation } }, qsos: { qsos: { op: qsos } }, settings }
  const [result] = await generateExportsForOptions('op', [option], { dataURI: true })(() => {}, () => state)
  const adif = Buffer.from(result.uri.split(',')[1], 'base64').toString('utf8')
  return adif.split('<EOH>')[1].split('<EOR>').map(record => record.trim()).filter(Boolean)
    .map(record => [...record.matchAll(/<(\w+):\d+>([^<]*)/g)].map(([, name, value]) => `${name}=${value.trim()}`))
}

const contestFields = (record) => record.filter(field => /^(CALL|CONTEST_ID|CLASS|ARRL_SECT)=/.test(field))

describe('the Field Day ADIF', () => {
  // Writing our own class and section gives every contact the same exchange, and the log
  // no longer says what was copied.
  it('gives each contact the class and section that station sent', async () => {
    const records = await recordsFor('fd')
    expect(records.map(contestFields)).toEqual([
      ['CALL=KN2X', 'CONTEST_ID=ARRL-FIELD-DAY', 'CLASS=1D', 'ARRL_SECT=NNJ'],
      ['CALL=WC3W', 'CONTEST_ID=ARRL-FIELD-DAY', 'CLASS=2F', 'ARRL_SECT=NFL']
    ])
  })

  // The full export builds its own fields first and adds only the ones it doesn't have yet,
  // so an empty ARRL_SECT among them loses the section received.
  it('gives them in the full ADIF too', async () => {
    const records = await recordsFor(ADIFExtension.key)
    expect(records.map(contestFields)).toEqual([
      ['CALL=KN2X', 'CONTEST_ID=ARRL-FIELD-DAY', 'CLASS=1D', 'ARRL_SECT=NNJ'],
      ['CALL=WC3W', 'CONTEST_ID=ARRL-FIELD-DAY', 'CLASS=2F', 'ARRL_SECT=NFL']
    ])
  })
})

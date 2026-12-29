// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

jest.mock('../../../ui/index.js', () => ({}))
jest.mock('../../../store/operations', () => ({ setOperationData: jest.fn() }))
jest.mock('./QSOPartiesActivityOptions', () => ({ ActivityOptions: () => null }))
jest.mock('react-native-quick-base64', () => ({ encode: jest.fn() }))

import { QSO_PARTY_DATA } from './QSOPartiesExtension'
import { HubSpotsHook, MobileTrackerSpotsHook, qpHubPages, qpTrackerCode } from './QSOPartiesSpotting'

// The pages the QSO Party Hub's own index (qsopartyhub.com/qso-party-spotting.html)
// linked in October 2026: the form each party's spots are posted to, and the
// table that form's page shows them in.
const HUB_SPOT_PAGES = [
  'acqp', 'alqp', 'arqp', 'azqp', 'bcqp', 'collqp', 'coqp', 'cpqp', 'cqp', 'fqp', 'gaqp', 'hqp',
  'iaqp', 'idqp', 'ilqp', 'in7qpne_de', 'ksqp', 'kyqp', 'laqp', 'mdcqp', 'meqp', 'miqp', 'mnqp',
  'moqp', 'msqp', 'ncqp', 'ndqp', 'neqp', 'nhqp', 'njqp', 'nmqp', 'nsqp', 'nvqp', 'nyqp', 'ohqp',
  'okqp', 'onqp', 'paqp', 'qcqp', 'scqp', 'sdqp', 'tnqp', 'txqp', 'vaqp', 'vtqp', 'wasr', 'wiqp', 'wvqp'
]
const HUB_TABLE_PAGES = [
  'acqp', 'alqp', 'arqp', 'azqp', 'bcqp', 'caqp', 'collqp', 'coqp', 'cpqp', 'flqp', 'gaqp', 'hiqp',
  'iaqp', 'idqp', 'ilqp', 'in7qpne_de', 'ksqp', 'kyqp', 'laqp', 'mdcqp', 'meqp', 'miqp', 'mnqp',
  'moqp', 'msqp', 'ncqp', 'ndqp', 'neqp', 'nhqp', 'njqp', 'nmqp', 'nsqp', 'nvqp', 'nyqp', 'ohqp',
  'okqp', 'onqp', 'paqp', 'qcqp', 'scqp', 'sdqp', 'tnqp', 'txqp', 'vaqp', 'vtqp', 'waqp', 'wiqp', 'wvqp'
]

describe('QSO Party Hub pages', () => {
  it('posts and reads every party on pages the hub actually has', () => {
    for (const qp of Object.values(QSO_PARTY_DATA)) {
      const { spots, table } = qpHubPages(qp)
      expect([qp.key, spots, HUB_SPOT_PAGES.includes(spots)]).toEqual([qp.key, spots, true])
      expect([qp.key, table, HUB_TABLE_PAGES.includes(table)]).toEqual([qp.key, table, true])
    }
  })

  it('posts California to cqp and reads it from caqp', () => {
    expect(qpHubPages(QSO_PARTY_DATA.CA)).toEqual({ spots: 'cqp', table: 'caqp' })
  })

  it('names a party with no short after its key, rather than failing', () => {
    expect(QSO_PARTY_DATA.KY.short).toBeUndefined()
    expect(qpHubPages(QSO_PARTY_DATA.KY)).toEqual({ spots: 'kyqp', table: 'kyqp' })
  })

  it('shares one page between the parties on the same May weekend', () => {
    expect(qpHubPages(QSO_PARTY_DATA.DE)).toEqual({ spots: 'in7qpne_de', table: 'in7qpne_de' })
  })
})

// The parties the tracker answered for in December 2026. It answers any other with a 500.
const TRACKER_FEEDS = [
  '7QP', 'AL', 'AR', 'AZ', 'CA', 'CO', 'DE', 'FL', 'GA', 'HI', 'IA', 'ID', 'IL', 'IN', 'KS', 'KY', 'LA', 'MD', 'MI',
  'MN', 'MO', 'MS', 'NC', 'ND', 'NE', 'NEWE', 'NH', 'NJ', 'NM', 'NY', 'OH', 'OK', 'PA', 'SC', 'SD', 'TN', 'TX', 'VA',
  'VT', 'WA', 'WI', 'WV'
]

describe('QSO Party spots', () => {
  const operationIn = key => ({ refs: [{ type: 'qp', ref: key }] })
  const respond = (body, status = 200) => {
    global.fetch = jest.fn(async () => ({ ok: status === 200, status, text: async () => body }))
  }
  const hubPage = rows => `<html><table id=spots><tr><th>TIME (UTC)</th><th>SPOT</th></tr>${rows}</table></html>`
  const feed = (...stations) => JSON.stringify({ type: 'FeatureCollection', features: stations.map(properties => ({ type: 'Feature', properties })) })
  const fetchFrom = (hook, key = 'NY') => hook.fetchSpots({ online: true, operation: operationIn(key) })

  it('asks the tracker only for feeds it has', () => {
    // One it lacks fails on every refresh, for the whole party.
    const codes = Object.values(QSO_PARTY_DATA).map(qpTrackerCode).filter(x => x)
    expect(codes.sort()).toEqual(TRACKER_FEEDS)
    expect(qpTrackerCode(QSO_PARTY_DATA.NEQP)).toBe('NEWE')
    expect(qpTrackerCode(QSO_PARTY_DATA.NE)).toBe('NE')
  })

  it('reads the stations on the party\'s own tracker feed', async () => {
    respond(feed(
      { call: 'K1ABC-9', frequencies: ['14.250', '7.235'], text: 'NEWE 14.250 heading north', countyCode: 'MAWOR' },
      { call: 'N1DEF', frequencies: [], text: 'NEWE', countyCode: 'NHHIL' }
    ))
    const spots = await fetchFrom(MobileTrackerSpotsHook, 'NEQP')
    expect(global.fetch.mock.calls[0][0]).toBe('https://mobiletracker.stateqso.com/NEWE/stations.geojson')
    expect(spots.map(spot => [spot.their.call, spot.freq, spot.band])).toEqual([['K1ABC', 14250, '20m']])
    expect(spots[0].refs).toEqual([{ type: 'qp', location: 'MAWOR' }])
    expect(spots[0].spot.label).toBe('NEQP: MAWOR • heading north')
  })

  it('files tracker spots under the source the operator can turn off', async () => {
    respond(feed({ call: 'K2ABC', frequencies: ['14.250'] }))
    const [spot] = await fetchFrom(MobileTrackerSpotsHook)
    expect(spot.spot.source).toBe(MobileTrackerSpotsHook.key)
    expect(MobileTrackerSpotsHook.key).not.toBe(HubSpotsHook.key)
  })

  it('reads the latest spot of each station from the hub, skipping rows it can\'t use', async () => {
    respond(hubPage(`
<tr><td>2026-10-17 20:15:03</td><td>K2ABC/M</td><td>14.250</td><td>ULS</td><td>heading north</td><td>W2XYZ</td></tr>
<tr><td>2026-10-17 21:40:11</td><td>K2ABC/M</td><td>7.235</td><td>GRE</td><td></td><td>K2ABC</td></tr>
<tr><td>2026-10-17 21:41:00</td><td>N2DEF</td><td></td><td>GRE</td><td></td><td></td></tr>
<tr><td>2026-10-17 21:42:00</td><td></td><td>7.240</td><td>GRE</td><td></td><td></td></tr>
<tr><td colspan=6>Refreshed</td></tr>`))
    const spots = await fetchFrom(HubSpotsHook)
    expect(spots.map(spot => [spot.their.call, spot.freq, spot.spot.label])).toEqual([['K2ABC/M', 7235, 'NYQP: GRE']])
  })

  it('has no spots, and no failure, when nobody is spotted', async () => {
    // Most of the year: a failure here has the panel complaining outside every party.
    respond(hubPage(''))
    await expect(fetchFrom(HubSpotsHook)).resolves.toEqual([])
    respond(feed())
    await expect(fetchFrom(MobileTrackerSpotsHook)).resolves.toEqual([])
  })

  it.each([['the hub', HubSpotsHook], ['the tracker', MobileTrackerSpotsHook]])('says so when %s fails, instead of having no spots', async (_name, hook) => {
    const failure = { name: 'SpotsUnavailableError' }
    respond(hook === HubSpotsHook ? hubPage('') : feed(), 500)
    await expect(fetchFrom(hook)).rejects.toMatchObject(failure)
    respond('{"error":"Unknown party"}')
    await expect(fetchFrom(hook)).rejects.toMatchObject(failure)
    respond('<html>Sign in to the campground WiFi</html>')
    await expect(fetchFrom(hook)).rejects.toMatchObject(failure)
    global.fetch = jest.fn(async () => { throw new TypeError('Network request failed') })
    await expect(fetchFrom(hook)).rejects.toMatchObject(failure)
  })

  it('asks nobody before the operation has picked its party', async () => {
    respond('Not Found', 404)
    await expect(fetchFrom(HubSpotsHook, '')).resolves.toEqual([])
    await expect(fetchFrom(MobileTrackerSpotsHook, '')).resolves.toEqual([])
    expect(global.fetch).not.toHaveBeenCalled()
  })
})

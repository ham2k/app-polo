// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

jest.mock('../../../../distro', () => ({ reportError: jest.fn() }))

import { reportError } from '../../../../distro'
import { SpotsUnavailableError } from '../../../../extensions/shared/spotSources'
import { refreshSpotSources } from './refreshSpotSources'

beforeEach(() => reportError.mockClear())

describe('refreshSpotSources', () => {
  const sources = [{ key: 'pota' }, { key: 'sota' }, { key: 'wwff' }]

  it('finishes, refreshing the rest, when one source fails', async () => {
    // A rejection that escapes leaves the panel on "Loading Spots…" until the app is relaunched.
    const refreshed = []
    const failed = await refreshSpotSources({
      sources,
      refreshSource: async ({ key }) => {
        if (key === 'pota') throw new SpotsUnavailableError()
        refreshed.push(key)
      }
    })
    expect(failed).toEqual(['pota'])
    expect(refreshed).toEqual(['sota', 'wwff'])
  })

  it('reports a bug once, and an unreachable service never', async () => {
    const refreshSource = async ({ key }) => {
      if (key === 'pota') throw new SpotsUnavailableError()
      if (key === 'sota') throw new TypeError('spot.mode is null')
    }
    const alreadyFailing = await refreshSpotSources({ sources, refreshSource })
    expect(alreadyFailing).toEqual(['pota', 'sota'])
    expect(reportError.mock.calls.map(([message]) => message)).toEqual(['Error refreshing spots from sota'])

    await refreshSpotSources({ sources, refreshSource, alreadyFailing })
    expect(reportError).toHaveBeenCalledTimes(1)
  })
})

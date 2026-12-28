/**
 * React Native's environment resolves Redux to builds Jest can't parse
 * @jest-environment node
 */
// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { configureStore } from '@reduxjs/toolkit'
import { createApi } from '@reduxjs/toolkit/query'

import { dataFromSpotsQuery } from './spotSources'

describe('dataFromSpotsQuery', () => {
  it('refuses the old spots a failed refetch leaves in the cache', async () => {
    // Against the real RTK Query: that it keeps `data` next to `error` is the whole trap.
    const answers = [{ data: ['old spot'] }, { error: { status: 'TIMEOUT_ERROR' } }]
    const api = createApi({ baseQuery: async () => answers.shift(), endpoints: builder => ({ spots: builder.query({ query: () => '' }) }) })
    const store = configureStore({
      reducer: { [api.reducerPath]: api.reducer },
      middleware: defaults => defaults().concat(api.middleware),
      enhancers: defaults => defaults({ autoBatch: false }) // Its timer outlives the test
    })
    const refetch = async () => {
      await store.dispatch(api.endpoints.spots.initiate({}, { forceRefetch: true }))
      return api.endpoints.spots.select({})(store.getState())
    }

    expect(dataFromSpotsQuery(await refetch())).toEqual(['old spot'])
    const failed = await refetch()
    expect(failed.data).toEqual(['old spot'])
    expect(() => dataFromSpotsQuery(failed)).toThrow('TIMEOUT_ERROR')
  })
})

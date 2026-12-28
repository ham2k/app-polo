// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

// What a `fetchSpots` throws when its service can't be reached or answers with an error: expected
// in the field, so it is shown to the operator but not reported.
export class SpotsUnavailableError extends Error {
  constructor (message = 'Spots unavailable') {
    super(message)
    this.name = 'SpotsUnavailableError'
  }
}

// RTK Query keeps the last good `data` alongside the `error` of a failed refetch. Reading `data`
// alone passes old spots off as new ones.
export function dataFromSpotsQuery (apiResults) {
  if (apiResults.error) throw new SpotsUnavailableError(`${apiResults.error.status ?? apiResults.error.message}`)
  return apiResults.data
}

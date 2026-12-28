// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { reportError } from '../../../../distro'

// Refreshes every source on its own, so one that fails neither stops the others nor leaves the
// refresh unfinished. Resolves to the keys of the sources that failed.
export async function refreshSpotSources ({ sources, refreshSource, alreadyFailing = [] }) {
  const failures = await Promise.all(sources.map(async source => {
    try {
      await refreshSource(source)
      return undefined
    } catch (error) {
      // Refreshes repeat every minute: report a broken source once, not on each of them
      if (error?.name !== 'SpotsUnavailableError' && !alreadyFailing.includes(source.key)) {
        reportError(`Error refreshing spots from ${source.key}`, error)
      }
      return source.key
    }
  }))
  return failures.filter(key => key)
}

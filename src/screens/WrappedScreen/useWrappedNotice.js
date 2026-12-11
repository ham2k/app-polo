// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'

import { addNotice, selectDismissedNotices } from '../../store/system'
import { reportError } from '../../distro'
import { WRAPPED_MIN_QSOS } from '../../tools/wrapped/computeWrappedStats'
import { countWrappedQSOs, currentWrappedYear } from './loadWrappedStats'

// Wrapped season runs through December and January, looking back on the year ending
export function inWrappedSeason (now = new Date()) {
  return now.getUTCMonth() === 11 || now.getUTCMonth() === 0
}

// This season's Wrapped notice, and whether the operator has closed or opened it
export function useWrappedNoticeState () {
  const dismissedNotices = useSelector(selectDismissedNotices)
  const year = currentWrappedYear()
  const key = `wrapped-${year}`
  return { year, key, dismissed: !!dismissedNotices[key] }
}

// In Wrapped season, tells operators whose year has enough QSOs that it's ready, in the
// home screen's notice space. Once dismissed, or opened, it doesn't come back.
export function useWrappedNotice () {
  const dispatch = useDispatch()
  const { year, key, dismissed } = useWrappedNoticeState()

  useEffect(() => {
    if (dismissed || !inWrappedSeason()) return
    countWrappedQSOs(year).then(count => {
      if (count < WRAPPED_MIN_QSOS) return
      dispatch(addNotice({
        key,
        style: 'wrapped',
        year,
        eventVariation: key,
        // The season's end: a notice nobody saw by then has nothing left to open
        dateTo: new Date(Date.UTC(year + 1, 1, 1)).toISOString(),
        actions: [{ action: 'navigate', args: 'Wrapped' }]
      }))
    }).catch(error => reportError('Error checking for Wrapped', error))
  }, [dispatch, dismissed, key, year])
}

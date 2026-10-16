// Copyright ©️ 2025-2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSelector } from 'react-redux'
import { diff } from 'just-diff'

import GLOBAL from '../../GLOBAL'

import { findHooks } from '../../extensions/registry'
import { addNotice, clearMatchingNotices, selectFeatureFlag } from '../system'

import { clearAllOperationData, getSyncCounts, markOperationsAsSynced, mergeSyncOperations, queryOperations, resetSyncedStatus } from '../operations'
import { markQSOsAsSynced, mergeSyncQSOs, queryQSOs } from '../qsos'
import { selectFiveSecondsTick, startTickTock, stopTickTock } from '../time'
import { selectLocalData, selectLocalExtensionData, setLocalData, setLocalExtensionData } from '../local'
import { logTimer } from '../../tools/perfTools'
import { reportError, syncMetaForDistribution } from '../../distro'
import { selectSettings } from '../settings'

const SYNC_LOOP_DEBOUNCE_DELAY = 1000 * 0.5 // 500ms, minimum time to wait for more changes before starting a new sync loop
const SYNC_LOOP_DEBOUNCE_MAX = 1000 * 3 // 3 seconds, maximum time to wait for more changes before starting a new sync loop

const DEFAULT_SYNC_LOOP_DELAY = 1000 * 20 // 5 seconds, time between sending batches of changes inside a sync loop
const DEFAULT_SYNC_CHECK_PERIOD = 1000 * 10 // 1000 * 60 * 1 // 1 minutes, time between checking if a new sync loop is needed

const SMALL_BATCH_SIZE = 10 // QSOs or Operations to send on a quick `syncLatest...`
const DEFAULT_LARGE_BATCH_SIZE = 100 // QSOs or Operations to send on a regular sync loop

const VERBOSE = 0

let errorCount = 0

const MAX_STALLED_ROUNDS = 5 // Consecutive empty-but-not-done rounds before backing off
let stalledRounds = 0

/*
 * A "sync loop" is one or more "paginated" sync operations in quick succession
 * that continue until all QSOs and Operations have been synced.
 *
 * Every 5 seconds, the `useSyncLoop` hook will check to see
 * if it's been more than `SYNC_CHECK_PERIOD` since the last sync loop,
 * and if so, it will start a new one.
 *
 * Inside the sync loop, `_doOneRoundOfSyncing` is called until there are no more changes to sync,
 * with a `SYNC_LOOP_DELAY` before each call.
 *
 * Independently, the QSO and Operation stores, when there are updates,
 * will call `sendQSOsToSyncService` or `sendOperationsToSyncService`
 * to trigger a single round of syncing with a small batch size.
 */

export function useSyncLoop({ dispatch, settings, online, appState }) {
  const localData = useSelector(selectLocalData)
  const [lastSettings, setLastSettings] = useState()

  const syncHook = useMemo(() => {
    return findHooks('sync')[0]
  }, [])

  const [currentAccountUUID, setCurrentAccountUUID] = useState()
  useEffect(() => {
    if (online && syncHook) {
      setImmediate(async () => {
        const results = await dispatch(syncHook.getAccountData())
        if (results.ok) {
          const json = results.json
          if (json?.current_account?.uuid) {
            setCurrentAccountUUID(json?.current_account?.uuid)
          }
        }
      })
    }
  }, [dispatch, online, syncHook])

  const [goAheadWithSync, setGoAheadWithSync] = useState(false)
  useEffect(() => {
    if (VERBOSE > 1) console.log('goAheadWithSync', { currentAccountUUID, lastSyncAccountUUID: localData?.sync?.lastSyncAccountUUID })
    if (currentAccountUUID && (currentAccountUUID === localData?.sync?.lastSyncAccountUUID || !localData?.sync?.lastSyncAccountUUID)) {
      if (VERBOSE > 1) console.log(' -- go ahead with sync')
      setGoAheadWithSync(true)
      _scheduleNextSyncLoop({ dispatch, delay: 1000 })
    } else if (currentAccountUUID && localData?.sync?.lastSyncAccountUUID !== currentAccountUUID) {
      // Account changed!!! Disable sync until the user updates their settings
      if (VERBOSE > 1) console.log(' -- account changed, sync disabled')
      console.log('🚨 Account Changed!!!')
      console.log('-- currentAccountUUID', currentAccountUUID)
      console.log('-- localData', localData)

      setGoAheadWithSync(false)
      _addNoticeForAccountChanged({ dispatch, currentAccountUUID, lastSyncAccountUUID: localData?.sync?.lastSyncAccountUUID })
    } else {
      if (VERBOSE > 1) console.log(' -- no account, sync enabled')
      // No account, try to sync anyway
      setGoAheadWithSync(true)
      _scheduleNextSyncLoop({ dispatch, delay: 1000 })
    }
  }, [localData?.sync?.lastSyncAccountUUID, currentAccountUUID, localData, dispatch])

  useEffect(() => {
    if (appState === 'starting') return

    if (settings !== lastSettings) { // Have to check because we update `lastSettings` in this effect
      if (VERBOSE > 2) console.log('Settings Changed')
      if (lastSettings === undefined) {
        if (VERBOSE > 2) console.log('--- first settings')
      } else {
        if (VERBOSE > 2) console.log('-- diffs', diff(lastSettings, settings))
      }
      setLastSettings(settings)
      GLOBAL.settingsSynced = false
    }
  }, [settings, lastSettings, appState])

  const lofiDataSelector = useCallback((state) => selectLocalExtensionData(state, 'ham2k-lofi'), [])
  const lofiData = useSelector(lofiDataSelector)

  useEffect(() => {
    if (_isRetiredLoFiServer(lofiData?.server)) {
      _moveOffRetiredLoFiServer({ dispatch }).catch(error => reportError('Error moving off a retired LoFi server', error))
    }
  }, [lofiData?.server, dispatch])

  useEffect(() => { // Ensure the clock is ticking
    dispatch(startTickTock())
    return () => dispatch(stopTickTock())
  }, [dispatch])

  const tick = useSelector(selectFiveSecondsTick)
  useEffect(() => {
    if (appState === 'starting') return
    setImmediate(() => {
      const timeDiff = ((tick || 0) - (GLOBAL.lastSyncLoop || 0))
      const maxTime = (GLOBAL.syncCheckPeriod || DEFAULT_SYNC_CHECK_PERIOD)

      if (VERBOSE >= 1) console.log('⏱️ Sync tick', tick, { last: GLOBAL.lastSyncLoop, tick, timeDiff, max: maxTime, online })
      if (goAheadWithSync && GLOBAL.syncEnabled && online && !nextSyncLoopInterval && timeDiff > maxTime) {
        if (VERBOSE >= 1) console.log('📅 Sync due')
        _scheduleNextSyncLoop({ dispatch, delay: 1 })
      }
    })
  }, [appState, dispatch, online, goAheadWithSync, tick])
}

function _scheduleNextSyncLoop({ dispatch, delay }, loop) {
  if (delay === undefined) {
    delay = GLOBAL.syncLoopDelay || DEFAULT_SYNC_LOOP_DELAY
  }
  if (VERBOSE >= 1) console.log(' -- scheduling next sync loop', delay, nextSyncLoopInterval)

  if (!nextSyncLoopInterval) {
    nextSyncLoopInterval = setTimeout(() => {
      _clearFiredSyncLoopTimer()
      _doOneRoundOfSyncing({ dispatch })
    }, delay)
  }
}

export async function sendQSOsToSyncService({ dispatch, getState }) {
  _scheduleDebouncedFunctionForSyncLoop(async () => {
    await _doOneRoundOfSyncing({ dispatch, settings: selectSettings(getState()), oneSmallBatchOnly: true })
  })
}

export async function sendOperationsToSyncService({ dispatch, getState }) {
  _scheduleDebouncedFunctionForSyncLoop(async () => {
    await _doOneRoundOfSyncing({ dispatch, settings: selectSettings(getState()), oneSmallBatchOnly: true })
  })
}

/*
 * `_doOneRoundOfSyncing` is the core of the sync loop.
 * It is responsible for:
 * - Selecting the QSOs and Operations to sync
 * - Calling the sync hook
 * - Processing the response
 * - Scheduling the next sync loop
 * - Handling errors
 */
async function _doOneRoundOfSyncing({ dispatch, settings, oneSmallBatchOnly = false }) {
  if (!GLOBAL.syncEnabled) return

  _takeOverSyncLoop()

  if (VERBOSE > 0) console.log('🔄 Doing one round of syncing')
  if (VERBOSE >= 1) logTimer('sync', 'Start', { reset: true })

  let inboundSync = false
  dispatch((_dispatch, getState) => {
    const lofiData = selectLocalExtensionData(getState(), 'ham2k-lofi')

    inboundSync = selectFeatureFlag(getState(), 'inboundSync') ?? true
  })

  let qsoBatchSize, operationBatchSize
  if (oneSmallBatchOnly) {
    qsoBatchSize = SMALL_BATCH_SIZE
    operationBatchSize = SMALL_BATCH_SIZE
  } else {
    qsoBatchSize = GLOBAL.syncQSOBatchSize ?? GLOBAL.syncBatchSize ?? DEFAULT_LARGE_BATCH_SIZE
    operationBatchSize = GLOBAL.syncOperationBatchSize ?? GLOBAL.syncBatchSize ?? DEFAULT_LARGE_BATCH_SIZE
  }

  let scheduleAnotherLoop = true
  let syncFailed = false

  try {
    const localData = dispatch((_dispatch, getState) => selectLocalData(getState()))

    const syncHook = findHooks('sync')[0] // only one sync source
    if (!syncHook) {
      _releaseSyncLoop()
      return
    }

    if (VERBOSE > 0) console.log(' -- syncing', syncHook.key, `qsoBatchSize: ${qsoBatchSize}, operationBatchSize: ${operationBatchSize}`, oneSmallBatchOnly, localData?.sync)

    let syncPayload

    const counts = await getSyncCounts()

    // Prepare a batch of unsynced QSOs to send to the server
    const qsos = await queryQSOs("WHERE synced IS false AND operation != 'historical' ORDER BY startAtMillis DESC LIMIT ?", [qsoBatchSize])
    if (qsos.length > 0) {
      const opIds = qsos.map(q => `'${q.operation}'`).join(',')
      // Ensure the Operations referenced by the `qsos` are also included in the batch
      const operations = await queryOperations(`WHERE uuid IN (${opIds}) AND synced IS false LIMIT ?`, [operationBatchSize])
      syncPayload = { qsos, operations }
    } else {
      // If not QSOs are selected then look for a batch of unsynced Operations
      const operations = await queryOperations('WHERE synced IS false LIMIT ?', [operationBatchSize])
      syncPayload = { operations }
    }

    syncPayload.meta = {
      qsoCount: counts.qsos.total,
      unsyncedQSOCount: counts.qsos.pending,
      operationCount: counts.operations.total,
      unsyncedOperationCount: counts.operations.pending
    }

    if (!oneSmallBatchOnly) {
      syncPayload.meta = {
        ...syncMetaForDistribution({ settings }),
        ...syncPayload.meta
      }
    }

    // Remove operation local data from the syncParams
    if (syncPayload.operations) {
      syncPayload.operations = syncPayload.operations.map(op => {
        op = { ...op }
        delete op.local
        delete op.startAtMillisMin
        delete op.startAtMillisMax
        delete op.qsoCount
        return op
      })
    }

    // Decide if we should sync the settings too
    if (GLOBAL.settingsSynced === false) {
      syncPayload.settings = dispatch((_dispatch, getState) => getState().settings)
      if (VERBOSE > 2) console.log(' -- syncing settings')
    }

    if (Object.keys(syncPayload).length > 0) {
      syncPayload.meta = syncPayload.meta || {}
      syncPayload.meta.lastSyncAccountUUID = localData?.sync?.lastSyncAccountUUID
      syncPayload.meta.consent = {
        app: GLOBAL.consentAppData,
        public: GLOBAL.consentOpData
      }

      let syncDirection

      if (inboundSync) {
        syncPayload.meta.inboundSync = inboundSync

        if (!localData?.sync?.completedFullSync) {
          syncDirection = 'backfill'
          const now = Date.now()
          syncPayload.meta.sync = {
            operations: {
              syncedUntilMillis: (localData?.sync?.earliestOperationSyncedAtMillis || now),
              ...(localData?.sync?.backfillOperationCursor ? { cursor: localData.sync.backfillOperationCursor } : {}),
              limit: operationBatchSize,
              anyClient: true
            },
            qsos: {
              syncedUntilMillis: (localData?.sync?.earliestQSOSyncedAtMillis || now),
              ...(localData?.sync?.backfillQSOCursor ? { cursor: localData.sync.backfillQSOCursor } : {}),
              limit: qsoBatchSize,
              anyClient: true
            }
          }
        } else {
          syncDirection = 'forward'
          syncPayload.meta.sync = {
            operations: {
              syncedSinceMillis: (localData?.sync?.lastestOperationSyncedAtMillis || 0),
              ...(localData?.sync?.forwardOperationCursor ? { cursor: localData.sync.forwardOperationCursor } : {}),
              limit: operationBatchSize,
              anyClient: false
            },
            qsos: {
              syncedSinceMillis: (localData?.sync?.lastestQSOSyncedAtMillis || 0),
              ...(localData?.sync?.forwardQSOCursor ? { cursor: localData.sync.forwardQSOCursor } : {}),
              limit: qsoBatchSize,
              anyClient: false
            }
          }
        }
        if (VERBOSE > 0) console.log(' -- sync direction', syncDirection, syncPayload.meta.sync, localData?.sync)
      }

      if (VERBOSE > 0) console.log(' -- sync payload', { qsos: syncPayload.qsos?.length, operations: syncPayload.operations?.length, settings: !!syncPayload.settings, meta: syncPayload.meta })

      // Call the server's `sync` endpoint
      if (VERBOSE > 2) console.log(' -- calling hook', { meta: syncPayload.meta, sync: syncPayload.meta?.sync, operations: syncPayload.operations?.length, qsos: syncPayload.qsos?.length, settings: Object.keys(syncPayload?.settings || {}).length })
      if (VERBOSE >= 1) logTimer('sync', 'Sending request')
      const response = await dispatch(syncHook.sync(syncPayload))
      if (VERBOSE > 0) console.log(' -- response', { ok: response.ok, operations: response?.json?.operations?.length, qsos: response?.json?.qsos?.length, meta: response?.json?.meta, account: response?.json?.account })
      if (VERBOSE > 1) console.log(' -- qsos', response?.json?.qsos)
      if (VERBOSE > 1) console.log(' -- operations', response?.json?.operations)

      const [metaOk, changesToSyncData] = await _processResponseMeta({ syncHook, response, dispatch, localData })
      if (metaOk) {
        if (response.ok) {
          if (VERBOSE >= 1) logTimer('sync', 'Response parsed')

          // Mark the QSOs and Operations as synced
          if (syncPayload.qsos) markQSOsAsSynced(syncPayload.qsos)
          if (syncPayload.operations) markOperationsAsSynced(syncPayload.operations)
          if (syncPayload.settings) GLOBAL.settingsSynced = true
          GLOBAL.lastSyncLoop = Date.now()

          // Merge QSOs and operations sent from the server
          const syncTimes = {}
          // LOFI-41. Which cursor each side actually went out with. The response cannot answer
          // this: the server offers a cursor on the millisecond path too (that is how a client
          // picks up its first one), so `nextCursor` coming back says nothing about how the page
          // carrying it was built - and `_backfillFallbackMillis` needs exactly that.
          const cursorKeys = syncDirection === 'backfill'
            ? { operations: 'backfillOperationCursor', qsos: 'backfillQSOCursor' }
            : { operations: 'forwardOperationCursor', qsos: 'forwardQSOCursor' }
          const sentCursors = {
            operations: localData?.sync?.[cursorKeys.operations],
            qsos: localData?.sync?.[cursorKeys.qsos]
          }

          const applyCursor = (side, receivedCount) => {
            const next = _nextSyncCursor({
              sideMeta: response.json?.meta?.[side],
              receivedCount,
              refused: _cursorWasRefused(response, side)
            })
            if (next !== undefined) syncTimes[cursorKeys[side]] = next
          }

          if (inboundSync) {
            applyCursor('operations', response.json.operations?.length || 0)
            applyCursor('qsos', response.json.qsos?.length || 0)
          }

          if (inboundSync && response.json.operations?.length > 0) {
            const { latestSyncedAtMillis, earliestSyncedAtMillis } = await dispatch(mergeSyncOperations({ operations: response.json.operations }))
            if (VERBOSE > 1) console.log(' -- new operations', response.json.operations.length, { latestSyncedAtMillis, earliestSyncedAtMillis })

            syncTimes.lastestOperationSyncedAtMillis = Math.max(latestSyncedAtMillis, localData?.sync?.lastestOperationSyncedAtMillis ?? 0)
            const fallback = _backfillFallbackMillis({ earliestSyncedAtMillis, sentCursor: sentCursors.operations })
            syncTimes.earliestOperationSyncedAtMillis = Math.min(fallback, localData?.sync?.earliestOperationSyncedAtMillis ?? fallback)
            if (VERBOSE >= 1) logTimer('sync', 'Done merging operations', { latestSyncedAtMillis, earliestSyncedAtMillis })
          }

          if (inboundSync && response.json.qsos?.length > 0) {
            const { latestSyncedAtMillis, earliestSyncedAtMillis } = await dispatch(mergeSyncQSOs({ qsos: response.json.qsos }))
            if (VERBOSE > 1) console.log(' -- new qsos', response.json.qsos, { latestSyncedAtMillis, earliestSyncedAtMillis })

            syncTimes.lastestQSOSyncedAtMillis = Math.max(latestSyncedAtMillis, localData?.sync?.lastestQSOSyncedAtMillis ?? 0)
            const fallback = _backfillFallbackMillis({ earliestSyncedAtMillis, sentCursor: sentCursors.qsos })
            syncTimes.earliestQSOSyncedAtMillis = Math.min(fallback, localData?.sync?.earliestQSOSyncedAtMillis ?? fallback)
            if (VERBOSE >= 1) logTimer('sync', 'Done merging qsos', { latestSyncedAtMillis, earliestSyncedAtMillis })
          }

          if (oneSmallBatchOnly) {
            // When doing a small batch, we don't want to schedule more loops
            scheduleAnotherLoop = false
          } else {
            // When doing a regular batch, we want to check
            // if there are any pending QSOs or Operations to keep syncing
            const anyPendingQSO = await queryQSOs("WHERE synced IS false AND operation != 'historical' ORDER BY startAtMillis DESC LIMIT 1")
            const anyPendingOperation = await queryOperations('WHERE synced IS false LIMIT 1')

            // Trust the server's own record counts to decide if there's more to backfill, rather than
            // inferring it from how many records this particular response happened to include: a
            // cooldown-gated or otherwise empty response must never be mistaken for "nothing left".
            const operationsMeta = response.json?.meta?.operations
            const qsosMeta = response.json?.meta?.qsos
            const operationsLeft = operationsMeta ? (operationsMeta.recordsLeft ?? operationsMeta.records_left ?? 0) : (localData?.sync?.serverRemainingOperations ?? 0)
            const qsosLeft = qsosMeta ? (qsosMeta.recordsLeft ?? qsosMeta.records_left ?? 0) : (localData?.sync?.serverRemainingQSOs ?? 0)
            const receivedAllUpdates = operationsLeft === 0 && qsosLeft === 0
            const receivedAnyData = (response.json.operations?.length || 0) > 0 || (response.json?.qsos?.length || 0) > 0

            if (anyPendingQSO.length === 0 && anyPendingOperation.length === 0 && receivedAllUpdates) {
              if (VERBOSE > 1) console.log(' -- no more changes to sync!!! loop complete')
              scheduleAnotherLoop = false
              stalledRounds = 0
            } else if (!receivedAllUpdates && !receivedAnyData) {
              // The server says there's more to sync, but this round came back empty (cooldown,
              // hiccup, etc). Don't hammer it in a tight loop chasing data that isn't arriving.
              stalledRounds += 1
              if (stalledRounds >= MAX_STALLED_ROUNDS) {
                if (VERBOSE > 1) console.log(' -- stalled, backing off to normal check period')
                scheduleAnotherLoop = false
              }
            } else {
              stalledRounds = 0
            }

            if (syncDirection === 'backfill') {
              if (receivedAllUpdates) {
                GLOBAL.lastFullSync = Date.now()
                syncTimes.completedFullSync = true
                // These name a position in the descending `synced_until` sort, which forward mode
                // does not page. The server refuses a cursor minted for the other window, so
                // leaving them behind costs a round and an error on the first forward pull.
                syncTimes.backfillOperationCursor = null
                syncTimes.backfillQSOCursor = null
              }
            }
            if (VERBOSE > 1) console.log(' -- syncTimes', syncTimes)
          }

          // And finally update the last sync times and account id
          if (Object.keys(syncTimes).length > 0) {
            dispatch(setLocalData({ sync: { ...localData.sync, ...syncTimes, ...changesToSyncData, lastSyncAccountUUID: response.json.account?.uuid } }))
          }

          if (VERBOSE > 1) console.log(' -- synced ok')
        } else {
          if (VERBOSE > 1) console.log(' -- sync failed', response)
          syncFailed = true
        }
      }
    } else {
      if (VERBOSE > 1) console.log(' -- no changes to sync')
    }

    _releaseSyncLoop()

    if (syncFailed) {
      // A failed response never reaches the `catch` below: `requestWithAuth` turns a dead
      // network or a timed-out request into a returned `{ ok: false }` rather than a thrown
      // error. So `errorCount` stayed at 0 through the Aug 2026 backup-service incident and
      // this loop retried at its normal cadence for 86 minutes without pausing once. Count a
      // failed response like the error it is, and the backoff below applies to it too.
      errorCount += 1
      const delay = _delayAfterSyncErrors(errorCount)
      if (VERBOSE > 1) console.log(' -- sync failed, retrying in ', delay)
      _scheduleNextSyncLoop({ dispatch, delay })
    } else {
      errorCount = 0

      if (scheduleAnotherLoop || lastDebouncedSync > 0) {
        if (VERBOSE >= 1) console.log(' -- scheduling another loop')
        _scheduleNextSyncLoop({ dispatch })
      }
    }
  } catch (error) {
    // HALO-609. A throw here discards the round and retries it after a backoff, which is right for
    // a transient store failure and wrong for a deterministic one: the same page comes back, the
    // same record throws, and the device sits at the backoff ceiling one page short of everything
    // behind it - for weeks, with this console line as the only trace. Reported, so it is seen.
    reportError('Error syncing', error)

    _releaseSyncLoop()

    errorCount += 1
    const delay = _delayAfterSyncErrors(errorCount)
    if (VERBOSE > 1) console.log(' -- retrying in ', delay)
    _scheduleNextSyncLoop({ dispatch, delay })
  }
}

// Consecutive failures back the loop off exponentially, to a ceiling of MAX_BACKOFF_DOUBLINGS
// doublings - about four and a half minutes between attempts - and stay there.
//
// Always schedule something. Declining to, past some number of errors, reads like a longer
// pause and is in fact a far shorter one: `_releaseSyncLoop` clears `nextSyncLoopInterval`, so
// the five-second tick is free to start a fresh loop as soon as its check period is up - and
// that period is measured from `GLOBAL.lastSyncLoop`, which is only written after a *successful*
// sync. Through an outage it is permanently stale, the gate is permanently open, and the backoff
// collapses into a retry every five seconds. That is the cadence of the Aug 2026 incident.
const MAX_BACKOFF_DOUBLINGS = 8

// LOFI-41. The server's row cursor names a RECORD - `(syncedAtMillis, id)`, opaque - rather than
// a millisecond, and echoing it back is the only way to resume inside a group of records sharing
// one `updated_at`. Without it we page by millisecond, and the server has to extend a page to
// cover the whole millisecond it stops in; that extension is capped at 8000 records, so a
// millisecond holding more than that is truncated, and asking for `< thatMillisecond` next round
// skips the remainder permanently - `recordsLeft` counts down to zero around the hole and the
// backfill reports itself complete.
//
// Returns the new value for a stored cursor: a string to store, `null` to clear, or `undefined`
// to leave whatever is there alone. Those three are genuinely different, and collapsing any two
// of them is a bug:
//
//   - a page that came back and named no position means the cursor we hold is spent; keeping it
//     re-serves the same tail every round, because the server ignores `syncedUntilMillis`
//     entirely once a valid cursor arrives
//   - a refused cursor (wrong window, or a format it no longer understands) is spent for the same
//     reason, and re-sending it just repeats the refusal
//   - a round that returned NO page at all - cooldown-gated, counts only - says nothing about
//     where we are, and clearing on it would throw away a good position
function _nextSyncCursor ({ sideMeta, receivedCount, refused }) {
  const offered = sideMeta?.nextCursor ?? sideMeta?.next_cursor
  if (offered) return offered
  if (receivedCount > 0 || refused) return null
  return undefined
}

// The millisecond watermark is a FALLBACK for the row cursor, read only if the cursor is ever
// lost - refused after a format change, or a server that stops honouring it. Which value is safe
// depends on how the page was built, and the two are opposites:
//
//   - no cursor sent: the server extended the page over its whole edge millisecond, so `<
//     earliest` skips nothing. `earliest + 1` here would re-request that millisecond every round.
//   - cursor sent: the page stopped at the limit wherever that landed, mid-millisecond included,
//     so records sharing `earliest` may not have been delivered. Falling back to `< earliest`
//     would skip them for good; `+ 1` re-covers the millisecond, and re-delivery is idempotent.
function _backfillFallbackMillis ({ earliestSyncedAtMillis, sentCursor }) {
  return sentCursor ? earliestSyncedAtMillis + 1 : earliestSyncedAtMillis
}

// Did the server tell us it refused the cursor we sent for this side? It answers the millisecond
// window instead, so the round is still useful - what must not happen is holding the refused
// cursor and re-sending it forever. Every hop is checked rather than assumed: this is
// server-supplied and an unexpected shape must not throw in the middle of a sync round.
function _cursorWasRefused (response, side) {
  const forSide = response?.json?.errors?.[side]
  return !!(forSide && typeof forSide === 'object' && forSide.pagination && forSide.pagination.cursor)
}

// dev.lofi and test.lofi are gone: Cloudflare refuses TLS for them, so a device still pointed at
// one fails every sync with "Network request failed" and never reaches any server at all.
const RETIRED_LOFI_SERVERS = ['https://dev.lofi.ham2k.net', 'https://test.lofi.ham2k.net']

function _isRetiredLoFiServer (server) {
  return RETIRED_LOFI_SERVERS.includes(server?.replace(/\/+$/, ''))
}

// Everything is marked unsynced so it uploads to the official server, and the old server's sync
// cursors are dropped along the way. The server only changes once that reset has succeeded: it is
// what makes this run again, so switching first would leave a failed reset never retried, and the
// log marked synced against a server that has none of it.
async function _moveOffRetiredLoFiServer ({ dispatch }) {
  await dispatch(resetSyncedStatus())
  dispatch(setLocalExtensionData({ key: 'ham2k-lofi', server: 'https://lofi.ham2k.net' }))
}

function _delayAfterSyncErrors (count) {
  return (GLOBAL.syncLoopDelay || DEFAULT_SYNC_LOOP_DELAY) + ((2 ** Math.min(count, MAX_BACKOFF_DOUBLINGS)) * 1000)
}

// Exported for tests; not part of this module's interface.
export { _delayAfterSyncErrors, _nextSyncCursor, _backfillFallbackMillis, _cursorWasRefused, _scheduleNextSyncLoop, _isRetiredLoFiServer, _moveOffRetiredLoFiServer }

let nextSyncLoopInterval = 0
let lastDebouncedSync = 0

function _takeOverSyncLoop() {
  // No new loops will be scheduled as long as `nextSyncLoopInterval` is true
  if (nextSyncLoopInterval && nextSyncLoopInterval !== true) {
    clearTimeout(nextSyncLoopInterval)
  }
  nextSyncLoopInterval = true
  lastDebouncedSync = 0
}

function _releaseSyncLoop() {
  // Allow new loops to be scheduled
  lastDebouncedSync = 0
  if (nextSyncLoopInterval === true) {
    clearTimeout(nextSyncLoopInterval)
    nextSyncLoopInterval = false
  }
}

// A fired timer's id must not stay in `nextSyncLoopInterval`: while it is there nothing schedules
// another loop - not the tick, not turning sync back on - so any round that then returned without
// taking over and releasing the loop left it dead until a restart. Turning the Sync switch off did
// exactly that: it schedules a round, which finds sync disabled and returns.
function _clearFiredSyncLoopTimer() {
  if (nextSyncLoopInterval !== true) nextSyncLoopInterval = false
}

function _scheduleDebouncedFunctionForSyncLoop(fn) {
  if (VERBOSE >= 1) console.log('_scheduleDebouncedFunctionForSyncLoop')
  if (nextSyncLoopInterval !== true) {
    if (VERBOSE >= 1) console.log(' -- debouncing')
    clearTimeout(nextSyncLoopInterval)
    if (lastDebouncedSync && Date.now() - lastDebouncedSync > SYNC_LOOP_DEBOUNCE_MAX) {
      if (VERBOSE >= 1) console.log(' -- running immediate')
      lastDebouncedSync = 0
      _takeOverSyncLoop()
      setImmediate(async () => {
        await fn()
        _releaseSyncLoop()
      })
    } else {
      if (VERBOSE >= 1) console.log('-- scheduling in ', SYNC_LOOP_DEBOUNCE_DELAY)
      nextSyncLoopInterval = setTimeout(() => {
        _clearFiredSyncLoopTimer()
        fn()
      }, SYNC_LOOP_DEBOUNCE_DELAY)
      lastDebouncedSync = Date.now()
    }
  } else {
    if (VERBOSE >= 1) console.log('-- something else is running')
    lastDebouncedSync = Date.now()
  }
}

async function _processResponseMeta({ response = {}, localData = {}, dispatch, syncHook }) {
  const { json = {}, ok } = response
  const { meta = {}, account = {} } = json
  const { sync = {} } = localData
  const changesToSyncData = {}

  if (ok && !await _analyzeAccountChanges({ dispatch, syncHook, account, lofiData: localData?.extensions?.['ham2k-lofi'], syncData: sync })) {
    return [false, undefined]
  }

  try {
    if ((meta.operations?.totalRecords || meta.operations?.total_records) !== sync.serverTotalOperations) {
      changesToSyncData.serverTotalOperations = meta?.operations?.totalRecords ?? meta?.operations?.total_records ?? 0
    }

    if ((meta.operations?.recordsLeft || meta.operations?.records_left) !== sync.serverRemainingOperations) {
      changesToSyncData.serverRemainingOperations = meta?.operations?.recordsLeft ?? meta?.operations?.records_left ?? 0
    }

    if ((meta.qsos?.totalRecords || meta.qsos?.total_records) !== sync.serverTotalQSOs) {
      changesToSyncData.serverTotalQSOs = meta?.qsos?.totalRecords ?? meta?.qsos?.total_records ?? 0
    }

    if ((meta.qsos?.recordsLeft ?? meta.qsos?.records_left) !== sync.serverRemainingQSOs) {
      changesToSyncData.serverRemainingQSOs = meta?.qsos?.recordsLeft ?? meta?.qsos?.records_left ?? 0
    }

    if (meta.resetSyncedStatus || meta.reset_synced_status) {
      await dispatch(resetSyncedStatus())
    }

    if ((meta.syncVerbose || meta.sync_verbose) !== GLOBAL.syncVerbose) {
      GLOBAL.syncVerbose = true
    }

    if ((meta.syncVerboseNextRound || meta.sync_verbose_next_round) !== GLOBAL.syncVerboseNextRound) {
      GLOBAL.syncVerboseNextRound = true
    }

    if (meta.suggestedSyncBatchSize || meta.suggested_sync_batch_size || meta.flags?.suggested_sync_batch_size) {
      GLOBAL.syncBatchSize = meta.suggestedSyncBatchSize ?? meta.suggested_sync_batch_size ?? meta.flags?.suggested_sync_batch_size
      if (GLOBAL.syncBatchSize < 1) GLOBAL.syncBatchSize = undefined
      if (isNaN(GLOBAL.syncBatchSize)) GLOBAL.syncBatchSize = undefined
    }

    if (meta.suggestedSyncQSOBatchSize || meta.suggested_sync_qso_batch_size || meta.flags?.suggested_sync_qso_batch_size) {
      GLOBAL.syncQSOBatchSize = meta.suggestedSyncQSOBatchSize ?? meta.suggested_sync_qso_batch_size ?? meta.flags?.suggested_sync_qso_batch_size
      if (GLOBAL.syncQSOBatchSize < 1) GLOBAL.syncQSOBatchSize = undefined
      if (isNaN(GLOBAL.syncQSOBatchSize)) GLOBAL.syncQSOBatchSize = undefined
    }

    if (meta.suggestedSyncOperationBatchSize || meta.suggested_sync_operation_batch_size || meta.flags?.suggested_sync_operation_batch_size) {
      GLOBAL.syncOperationBatchSize = meta.suggestedSyncOperationBatchSize ?? meta.suggested_sync_operation_batch_size ?? meta.flags?.suggested_sync_operation_batch_size
      if (GLOBAL.syncOperationBatchSize < 1) GLOBAL.syncOperationBatchSize = undefined
      if (isNaN(GLOBAL.syncOperationBatchSize)) GLOBAL.syncOperationBatchSize = undefined
    }

    if (meta.suggestedSyncLoopDelay || meta.suggested_sync_loop_delay || meta.flags?.suggested_sync_loop_delay) {
      GLOBAL.syncLoopDelay = meta.suggestedSyncLoopDelay ?? meta.suggested_sync_loop_delay ?? meta.flags?.suggested_sync_loop_delay
      if (GLOBAL.syncLoopDelay < 1) GLOBAL.syncLoopDelay = undefined
      if (isNaN(GLOBAL.syncLoopDelay)) GLOBAL.syncLoopDelay = undefined
      if (GLOBAL.syncLoopDelay < 250) GLOBAL.syncLoopDelay = GLOBAL.syncLoopDelay * 1000 // if someone is counting seconds, convert to millis
    }

    if (meta.suggestedSyncCheckPeriod ?? meta.suggested_sync_check_period ?? meta.flags?.suggested_sync_check_period) {
      GLOBAL.syncCheckPeriod = meta.suggestedSyncCheckPeriod ?? meta.suggested_sync_check_period ?? meta.flags?.suggested_sync_check_period
      if (GLOBAL.syncCheckPeriod < 1) GLOBAL.syncCheckPeriod = undefined
      if (isNaN(GLOBAL.syncCheckPeriod)) GLOBAL.syncCheckPeriod = undefined
      if (GLOBAL.syncCheckPeriod < 250) GLOBAL.syncCheckPeriod = GLOBAL.syncCheckPeriod * 1000 // if someone is counting seconds, convert to millis
    }
  } catch (e) {
    console.log('Error parsing sync meta', e, json)
  }
  return [true, changesToSyncData]
}

async function _analyzeAccountChanges({ dispatch, account, lofiData, syncData, syncHook }) {
  // If the account has changed, consider pausing sync…
  if (syncData?.lastSyncAccountUUID && syncData?.lastSyncAccountUUID !== account?.uuid) {
    if (VERBOSE > 0) console.log('🚨 Account changed', account.uuid, syncData.lastSyncAccountUUID)
    if (VERBOSE > 0) console.log('-- account', account)
    if (VERBOSE > 0) console.log('-- syncData', syncData)
    if (VERBOSE > 0) console.log('-- lofiData', lofiData)

    const freshAccountData = await dispatch(syncHook.getAccountData())
    if (freshAccountData.ok) {
      // If the other account has no data, we can just continue syncing
      if (freshAccountData?.json?.operations?.total === 0 && freshAccountData?.json?.qsos?.total === 0) {
        if (VERBOSE > 0) console.log(' -- other account has no data, continuing sync')
        await prepareSyncToCombineLocalData({ dispatch })
        return true
      }
    }

    const counts = await getSyncCounts()
    if (counts?.qsos?.total === 0 && counts?.operations?.total > 0) {
      if (VERBOSE > 0) console.log(' -- previous account has no data, continuing sync')
      await prepareSyncToCombineLocalData({ dispatch })
      return true
    }

    if (VERBOSE > 0) console.log(' -- other account has data, pausing sync')
    // Pause sync and show a notice to the user
    _addNoticeForAccountChanged({ dispatch, currentAccountUUID: account.uuid, lastSyncAccountUUID: syncData.lastSyncAccountUUID })
    return false
  }
  // No account change, continue syncing
  return true
}

let _lastAccountNotified = 0

function _addNoticeForAccountChanged({ dispatch, currentAccountUUID, lastSyncAccountUUID }) {
  if (_lastAccountNotified === currentAccountUUID) return
  _lastAccountNotified = currentAccountUUID
  return dispatch(addNotice({
    unique: 'sync:account-changed',
    priority: -100,
    transient: true,
    title: 'Sync Paused!',
    icon: 'cloud-alert',
    text: 'Sync is paused because the account has changed. Please update your settings to continue syncing.',
    actions: [
      {
        action: 'navigate',
        label: 'Open Settings',
        args: ['Settings', { screen: 'SyncSettings' }]
      }
    ]
  }))
}

export async function prepareSyncToReplaceLocalData({ dispatch }) {
  dispatch(setLocalExtensionData({ key: 'ham2k-lofi', pending_link_email: undefined }))
  dispatch(clearMatchingNotices({ uniquePrefix: 'sync:' }))
  dispatch(setLocalData({ sync: { lastSyncAccountUUID: undefined } }))
  await dispatch(clearAllOperationData())
}

export async function prepareSyncToCombineLocalData({ dispatch }) {
  dispatch(setLocalExtensionData({ key: 'ham2k-lofi', pending_link_email: undefined }))
  dispatch(clearMatchingNotices({ uniquePrefix: 'sync:' }))
  dispatch(setLocalData({ sync: { lastSyncAccountUUID: undefined } }))
  await dispatch(resetSyncedStatus())
}

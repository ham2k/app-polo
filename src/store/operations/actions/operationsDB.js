// Copyright ©️ 2024-2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import UUID from 'react-native-uuid'
import RNFetchBlob from 'react-native-blob-util'

import { fmtTimestamp } from '@ham2k/lib-format-tools'

import { reportError } from '../../../distro'

import GLOBAL from '../../../GLOBAL'
import { persistor } from '../..'
import { actions as qsosActions } from '../../qsos'
import { closeDatabaseAndRestart, dbExecute, dbSelectAll, dbSelectOne } from '../../db/db'
import { sendOperationsToSyncService } from '../../sync'
import { actions } from '../operationsSlice'
import { selectSettings } from '../../settings'
import { selectLocalData, setLocalData } from '../../local'

const operationFromRow = (row) => {
  if (!row) return {}

  const data = row.data ? JSON.parse(row.data) : {}

  data.local = row.localData ? JSON.parse(row.localData) || {} : {}

  data.uuid = row.uuid
  data.deleted = row.deleted
  data.synced = row.synced

  // Backwards compatibility, remove in the future
  if (data.createdOnMillis) {
    data.createdAtMillis = data.createdOnMillis
    delete data.createdOnMillis
  }
  if (data.updatedOnMillis) {
    data.updatedAtMillis = data.updatedOnMillis
    delete data.updatedOnMillis
  }
  if (data.startOnMillisMin) delete data.startOnMillisMin
  if (data.startOnMillisMax) delete data.startOnMillisMax
  if (data.startAtMillisMin) delete data.startAtMillisMin
  if (data.startAtMillisMax) delete data.startAtMillisMax

  ;['mode', 'band', 'power', 'freq', 'operatorCall', 'spottedAt', 'spottedFreq', 'secondaryControls'].forEach((key) => {
    if (data[key]) {
      data.local[key] = data[key]
      delete data[key]
    }
  })

  // Inject values from row into data
  if (row.startAtMillisMin) data.startAtMillisMin = row.startAtMillisMin
  if (row.startAtMillisMax) data.startAtMillisMax = row.startAtMillisMax
  if (row.qsoCount) data.qsoCount = row.qsoCount

  return data
}

const rowFromOperation = (operation) => {
  const { uuid, local, deleted, startAtMillisMin, startAtMillisMax, qsoCount } = operation

  const operationClone = { ...operation }
  delete operationClone.synced
  delete operationClone.local
  delete operationClone.startAtMillisMin
  delete operationClone.startAtMillisMax
  delete operationClone.qsoCount
  delete operationClone._useTemplates
  const data = JSON.stringify(operationClone)
  const localData = JSON.stringify(local)

  return { uuid, data, localData, startAtMillisMin, startAtMillisMax, qsoCount, deleted }
}

export const loadOperations = () => async (dispatch, getState) => {
  const oplist = await dbSelectAll('SELECT * FROM operations', [], { row: operationFromRow })

  const ophash = oplist.reduce((acc, op) => {
    acc[op.uuid] = op
    return acc
  }, {})

  return dispatch(actions.setOperations(ophash))
}

export const loadDeletedOperations = () => async (dispatch, getState) => {
  const oplist = await dbSelectAll('SELECT * FROM operations WHERE deleted = 1', [], { row: operationFromRow })

  const ophash = oplist.reduce((acc, op) => {
    if (op.uuid) {
      acc[op.uuid] = op
    }
    return acc
  }, {})

  return dispatch(actions.setOperations(ophash))
}

export const queryOperations = async (query, params) => {
  let ops = []
  ops = await dbSelectAll(`SELECT * FROM operations ${query}`, params, { row: operationFromRow })
  return ops
}

export const saveOperation = (operation, { synced = false } = {}) => async (dispatch, getState) => {
  const originalOperation = await dbSelectOne('SELECT * FROM operations WHERE uuid = ?', [operation.uuid], { row: operationFromRow })
  const originalFingerprint = fingerprintOperationData(originalOperation)
  const newFingerprint = fingerprintOperationData(operation)
  if (newFingerprint !== originalFingerprint) {
    if (!synced) {
      // Local edit: stamp this device as the author of the change.
      const now = Date.now()

      operation.createdAtMillis = operation.createdAtMillis || now
      operation.createdOnDeviceId = operation.createdOnDeviceId || GLOBAL.deviceId.slice(0, 8)
      operation.updatedAtMillis = now
      operation.updatedOnDeviceId = GLOBAL.deviceId.slice(0, 8)
    }
    // Records ingested from sync keep the origin device's authorship and timestamps as-is,
    // so they are not mistakenly re-attributed to this device.
  } else {
    synced = originalOperation.synced // Don't change sync status if the operation hasn't changed
  }

  const row = rowFromOperation(operation)
  await dbExecute(
    `
      INSERT INTO operations
        (uuid, data, localData, startAtMillisMin, startAtMillisMax, qsoCount, deleted, synced)
      VALUES
        (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT DO UPDATE SET
        data = ?, localData = ?, startAtMillisMin = ?, startAtMillisMax = ?, qsoCount = ?, deleted = ?, synced = ?
    `,
    [
      row.uuid,
      row.data, row.localData, row.startAtMillisMin, row.startAtMillisMax, row.qsoCount, !!row.deleted, !!synced,
      row.data, row.localData, row.startAtMillisMin, row.startAtMillisMax, row.qsoCount, !!row.deleted, !!synced
    ]
  )

  if (operation.deleted) {
    await dispatch(actions.unsetOperation(operation.uuid))
    await dispatch(qsosActions.unsetQSOs(operation.uuid))
  }

  if (!synced) {
    setImmediate(() => {
      sendOperationsToSyncService({ dispatch, getState })
    })
  }
}

export const saveOperationLocalData = (operation) => async (dispatch, getState) => {
  const row = rowFromOperation(operation)

  await dbExecute(
    `
      UPDATE operations SET localData = ?, startAtMillisMin = ?, startAtMillisMax = ?, qsoCount = ? WHERE uuid = ?
    `,
    [row.localData, row.startAtMillisMin, row.startAtMillisMax, row.qsoCount, row.uuid]
  )
}

// How much a record says about its age: 2 when it was last edited, 1 only when it was created, 0 nothing.
const timestampLevel = (operation) => {
  if (operation.updatedAtMillis || operation.updatedAt) return 2
  if (operation.createdAtMillis || operation.createdAt) return 1
  return 0
}

export const mergeSyncOperations = ({ operations }) => async (dispatch, getState) => {
  const uuids = operations.map((op) => op.uuid)
  const existingOps = uuids.length > 0
    ? await dbSelectAll(`SELECT * FROM operations WHERE uuid IN (${uuids.map(() => '?').join(',')})`, uuids, { row: operationFromRow })
    : []

  const now = Date.now()
  let earliestSyncedAtMillis = now
  let latestSyncedAtMillis = 0
  const applied = []

  for (const operation of operations) {
    delete operation.local
    // delete operation.startAtMillisMin
    // delete operation.startAtMillisMax
    // delete operation.qsoCount

    // Advance the sync cursor for every record received, whether or not we end up applying it.
    // The cursor tracks how far we've read the server's change log, not what we wrote. Skipping
    // it when the conflict guard below rejects a record leaves the cursor stuck, and the server
    // re-sends that same record on every round from then on.
    if (operation.syncedAtMillis) {
      earliestSyncedAtMillis = Math.min(earliestSyncedAtMillis, operation.syncedAtMillis)
      latestSyncedAtMillis = Math.max(latestSyncedAtMillis, operation.syncedAtMillis)
    }

    const existing = existingOps.find((op) => op.uuid === operation.uuid)
    if (existing) {
      // A missing timestamp never compares as older, so a record that says less about its age than
      // ours has to be turned away explicitly. The server used to send blank ones, just a uuid.
      if (existing.updatedAtMillis >= operation.updatedAtMillis || timestampLevel(operation) < timestampLevel(existing)) {
        continue
      } else {
        operation.local = existing.local
      }
    }

    applied.push(operation)
    await dispatch(saveOperation(operation, { synced: true }))
  }

  // Only the operations we actually applied. Pushing a record the guard above rejected into the
  // store would undo in memory the very local edits the guard just protected on disk — the edit
  // survives in the database but the screen reverts to the server's older copy.
  if (applied.length > 0) dispatch(actions.updateOperations(applied))

  return { earliestSyncedAtMillis, latestSyncedAtMillis }
}

export async function markOperationsAsSynced (operations) {
  if (!operations || operations.length === 0) return
  await dbExecute(`UPDATE operations SET synced = true WHERE uuid IN (${operations.map(q => `'${q.uuid}'`).join(',')})`, [])
}

export const resetSyncedStatus = () => async (dispatch) => {
  await dbExecute('UPDATE qsos SET synced = false', [])
  await dbExecute('UPDATE operations SET synced = false', [])

  const localData = dispatch((_dispatch, getState) => selectLocalData(getState()))
  dispatch(setLocalData({ sync: { lastSyncAccountUUID: localData?.sync?.lastSyncAccountUUID } }))
}

export const clearAllOperationData = () => async (dispatch) => {
  const timestamp = fmtTimestamp(Date.now())
  await dbExecute(`ALTER TABLE operations RENAME TO bkp_${timestamp}_operations`)
  await dbExecute(`ALTER TABLE qsos RENAME TO bkp_${timestamp}_qsos`)
  await dbExecute(`CREATE TABLE operations AS SELECT * FROM bkp_${timestamp}_operations WHERE 0`)
  await dbExecute(`CREATE TABLE qsos AS SELECT * FROM bkp_${timestamp}_qsos WHERE 0`)
  await dbExecute(`CREATE UNIQUE INDEX replacement_${timestamp}_qsos_1 ON qsos(uuid)`)
  await dbExecute(`CREATE UNIQUE INDEX replacement_${timestamp}_operations_1 ON operations(uuid)`)

  dispatch(setLocalData({ sync: {} }))
  await persistor.purge()

  setTimeout(() => {
    closeDatabaseAndRestart()
  }, 500)
}

export const updateOperationInfo = ({ uuid }) => async (dispatch, getState) => {
  const qsoData = await dbSelectAll(`
    SELECT
      MIN(startAtMillis) as startAtMillisMin, MAX(startAtMillis) as startAtMillisMax,
      COUNT(*) as qsoCount
    FROM qsos
    WHERE operation = ? AND band != 'event' AND (deleted = 0 OR deleted IS NULL)
  `, [uuid])

  await dbExecute(`
    UPDATE operations
    SET startAtMillisMin = ?, startAtMillisMax = ?, qsoCount = ?
    WHERE uuid = ?
  `, [qsoData[0].startAtMillisMin, qsoData[0].startAtMillisMax, qsoData[0].qsoCount, uuid])

  const operation = getState().operations.info[uuid]
  const operationInfo = { ...operation, startAtMillisMin: qsoData[0].startAtMillisMin, startAtMillisMax: qsoData[0].startAtMillisMax, qsoCount: qsoData[0].qsoCount }

  dispatch(actions.setOperation(operationInfo))
}

export async function getSyncCounts () {
  const counts = {}

  const opCounts = await dbSelectAll('SELECT COUNT(*) as count, synced FROM operations GROUP BY synced')
  const qsoCounts = await dbSelectAll("SELECT COUNT(*) as count, synced FROM qsos WHERE operation != 'historical' GROUP BY synced")

  counts.operations = opCounts.reduce((acc, row) => {
    acc[row.synced ? 'synced' : 'pending'] = row.count
    return acc
  }, {})
  counts.qsos = qsoCounts.reduce((acc, row) => {
    acc[row.synced ? 'synced' : 'pending'] = row.count
    return acc
  }, {})

  counts.operations.synced = counts.operations.synced ?? 0
  counts.operations.pending = counts.operations.pending ?? 0
  counts.qsos.synced = counts.qsos.synced ?? 0
  counts.qsos.pending = counts.qsos.pending ?? 0

  counts.operations.total = counts.operations.synced + counts.operations.pending
  counts.qsos.total = counts.qsos.synced + counts.qsos.pending

  return counts
}

// What the operator would call their log, for display beside the server's `operations.active`
// and `qsos.contacts`: the same rule LoFi and HaLo apply, so all three show the same numbers.
// Deleted QSOs, QSOs in deleted operations and event markers are not contacts. Not for sync
// decisions: `getSyncCounts` counts every row, because deletions still have to be uploaded.
export async function getContactCounts () {
  const opCounts = await dbSelectAll('SELECT COUNT(*) as count, synced FROM operations WHERE (deleted = 0 OR deleted IS NULL) GROUP BY synced')
  const qsoCounts = await dbSelectAll(`
    SELECT COUNT(*) as count, qsos.synced as synced
    FROM qsos LEFT JOIN operations ON operations.uuid = qsos.operation
    WHERE qsos.operation != 'historical'
      AND (qsos.deleted = 0 OR qsos.deleted IS NULL)
      AND (qsos.band IS NULL OR qsos.band != 'event')
      AND (operations.deleted = 0 OR operations.deleted IS NULL)
    GROUP BY qsos.synced
  `)

  const bySynced = (rows) => rows.reduce((acc, row) => {
    acc[row.synced ? 'synced' : 'pending'] += row.count
    return acc
  }, { synced: 0, pending: 0 })

  return { operations: bySynced(opCounts), qsos: bySynced(qsoCounts) }
}

export const addNewOperation = (operation) => async (dispatch, getState) => {
  const settings = selectSettings(getState())

  operation = operation || {}
  const now = Date.now()
  operation.uuid = UUID.v4()
  operation.createdAtMillis = operation.createdAtMillis || now
  operation.createdOnDeviceId = operation.createdOnDeviceId || GLOBAL.deviceId.slice(0, 8)
  operation.updatedAtMillis = now
  operation.updatedOnDeviceId = GLOBAL.deviceId.slice(0, 8)

  operation.title = operation.title || 'New Operation'
  operation.stationCall = operation.stationCall || settings.operatorCall
  operation.refs = operation.refs || []

  operation._isNew = operation._isNew ?? true

  dispatch(actions.setOperation(operation))
  await dispatch(saveOperation(operation))
  return operation
}

export const loadOperation = (uuid) => async (dispatch) => {
  const operation = await dbSelectOne('SELECT * FROM operations WHERE uuid = ?', [uuid], { row: operationFromRow })
  dispatch(actions.setOperation(operation))
}

export const deleteOperation = (uuid) => async (dispatch, getState) => {
  const now = Date.now()
  const deviceId = GLOBAL.deviceId.slice(0, 8)
  // Bump updatedAtMillis (kept inside the JSON `data` blob) so the deletion registers as the newest
  // change. Otherwise the deletion carries the same timestamp as the server's copy, the server never
  // accepts it as newer, and the operation keeps reappearing on every sync.
  await dbExecute(
    "UPDATE operations SET deleted = ?, synced = ?, data = json_set(data, '$.updatedAtMillis', ?, '$.updatedOnDeviceId', ?) WHERE uuid = ?",
    [true, false, now, deviceId, uuid]
  )
  // Same for the QSOs: mark them unsynced and bump their timestamp so their deletion propagates too,
  // otherwise the server re-sends them live and they recreate the operation.
  await dbExecute(
    "UPDATE qsos SET deleted = ?, synced = ?, data = json_set(data, '$.updatedAtMillis', ?, '$.updatedOnDeviceId', ?) WHERE operation = ?",
    [true, false, now, deviceId, uuid]
  )
  await dispatch(actions.unsetOperation(uuid))
  await dispatch(qsosActions.unsetQSOs(uuid))

  setImmediate(() => {
    sendOperationsToSyncService({ dispatch, getState })
  })
}

export const restoreOperation = (uuid) => async (dispatch, getState) => {
  const now = Date.now()
  const deviceId = GLOBAL.deviceId.slice(0, 8)
  // Bump updatedAtMillis and mark unsynced so the restore registers as the newest change and
  // propagates; otherwise sync's last-write-wins keeps the (newer) deletion and re-deletes the op.
  await dbExecute(
    "UPDATE operations SET deleted = ?, synced = ?, data = json_set(data, '$.updatedAtMillis', ?, '$.updatedOnDeviceId', ?) WHERE uuid = ?",
    [false, false, now, deviceId, uuid]
  )
  // Restore each QSO to its own stored deleted state — json_extract must read the `data` column, not
  // the literal string 'data' (which always yields null and silently un-deletes every QSO) — and
  // bump/unsync so the restore propagates.
  await dbExecute(
    "UPDATE qsos SET deleted = ifnull(json_extract(data, '$.deleted'), false), synced = ?, data = json_set(data, '$.updatedAtMillis', ?, '$.updatedOnDeviceId', ?) WHERE operation = ?",
    [false, now, deviceId, uuid]
  )
  await dispatch(actions.unsetOperation(uuid))
  await dispatch(qsosActions.unsetQSOs(uuid))
  await dispatch(loadOperation(uuid))

  setImmediate(() => {
    sendOperationsToSyncService({ dispatch, getState })
  })
}

const UUID_REGEX = /^[0-9a-fA-F]{8}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{12}$/i
export const readOldOperationFiles = async () => {
  try {
    if (!await RNFetchBlob.fs.exists(`${RNFetchBlob.fs.dirs.DocumentDir}/ops`)) { await RNFetchBlob.fs.mkdir(`${RNFetchBlob.fs.dirs.DocumentDir}/ops`) }

    const dir = await RNFetchBlob.fs.ls(`${RNFetchBlob.fs.dirs.DocumentDir}/ops`)
    const operations = {}
    for (const entry of dir) {
      if (!UUID_REGEX.test(entry)) continue
      const path = `${RNFetchBlob.fs.dirs.DocumentDir}/ops/${entry}`
      if (RNFetchBlob.fs.isDir(path)) {
        try {
          const infoJSON = await RNFetchBlob.fs.readFile(`${path}/info.json`)
          const info = JSON.parse(infoJSON)
          info.uuid = entry

          const qsosJSON = await RNFetchBlob.fs.readFile(`${path}/qsos.json`)
          const qsos = JSON.parse(qsosJSON)

          operations[info.uuid] = { info, qsos }
        } catch (error) {
          console.info('Skipping Operation Folder', entry)
          console.info(error)
          // Skip this directory
        }
      }
    }
    return operations
  } catch (error) {
    reportError('Error reading operation list', error)
    return {}
  }
}

export const countHistoricalRecords = () => async (dispatch) => {
  const row = await dbSelectOne('SELECT COUNT(*) as count FROM qsos WHERE operation = ?', ['historical'])
  return row.count
}

export const deleteHistoricalRecords = () => async (dispatch) => {
  await dbExecute('DELETE FROM qsos WHERE operation = ?', ['historical'])
}

function fingerprintOperationData (operation) {
  const sanitized = { ...operation, local: undefined, startAtMillisMin: undefined, startAtMillisMax: undefined, qsoCount: undefined }
  return JSON.stringify(sanitized)
}

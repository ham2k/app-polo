// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { reportError } from '../../../distro'
import { stationCallFields, stationCallsNeedRepair } from '../../../tools/stationCallFields'
import { actions, selectAllOperations } from '../operationsSlice'
import { saveOperation } from './operationsDB'

// Rewrites the call keys of every operation whose keys disagree (see stationCallFields), so the
// screens that read them directly, exports and spots show the calls its QSOs carry. Runs on every
// start, since an operation can arrive in that state through sync too; one already whole is not
// written, so it costs no sync traffic.
//
// It runs alongside startup sync, so each operation is read again just before it is written: one
// merged from another device meanwhile must not be overwritten by the copy read when the loop began,
// then stamped newer and sent back out. It is saved before it is stored, so the store holds the
// timestamps the save gives it; and only the call keys and those timestamps are stored, since sync
// and new QSOs can update the operation in the store while the save runs (its title, its counts),
// and the rest of this copy would undo them. One that fails is reported and skipped, since the app
// waits on this before leaving its start screen.
export const repairOperationStationCalls = () => async (dispatch, getState) => {
  for (const uuid of Object.keys(selectAllOperations(getState()) ?? {})) {
    try {
      const operation = selectAllOperations(getState())?.[uuid]
      if (!operation?.uuid || operation.deleted || !stationCallsNeedRepair(operation)) continue

      const fields = stationCallFields(operation)
      const repaired = { ...operation, ...fields }
      await dispatch(saveOperation(repaired))
      dispatch(actions.setOperation({ uuid, ...fields, updatedAtMillis: repaired.updatedAtMillis, updatedOnDeviceId: repaired.updatedOnDeviceId }))
    } catch (error) {
      reportError('Error repairing operation station calls', error)
    }
  }
}

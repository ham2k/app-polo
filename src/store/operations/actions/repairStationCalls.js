// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { stationCallFields, stationCallsNeedRepair } from '../../../tools/stationCallFields'
import { actions, selectAllOperations } from '../operationsSlice'
import { saveOperation } from './operationsDB'

// Rewrites the call keys of every operation whose keys disagree (see stationCallFields), so the
// screens that read them directly, exports and spots show the calls its QSOs carry. Runs on every
// start, since an operation can arrive in that state through sync too; one already whole is not
// written, so it costs no sync traffic.
export const repairOperationStationCalls = () => async (dispatch, getState) => {
  for (const operation of Object.values(selectAllOperations(getState()) ?? {})) {
    if (!operation?.uuid || operation.deleted || !stationCallsNeedRepair(operation)) continue

    const repaired = { ...operation, ...stationCallFields(operation) }
    dispatch(actions.setOperation(repaired))
    await dispatch(saveOperation(repaired))
  }
}

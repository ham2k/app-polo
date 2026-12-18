// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

// An operation keeps its station calls in four keys: the first call in `stationCall`, the others in
// `stationCallPlusArray`, the list as typed in `allStationCalls`, and a label in `stationCallPlus`.
// New QSOs use `stationCall`. The other three describe the same list only while `allStationCalls`
// starts with it: after a write that set `stationCall` alone, they still name the calls it replaced,
// and a screen showing them shows a call the QSOs never carry.
//
// So every writer sets all four together, from what this returns. The calls are the list as typed
// when it starts with `stationCall`, and `stationCall` alone otherwise; the array and the label are
// always rebuilt from them, since a stored one can name a call the list no longer has. A
// `stationCall` holding several calls, as other apps once wrote it, is read as that list.
export function stationCallFields (operation) {
  const typed = splitCalls(operation?.stationCall)
  const stationCall = typed[0]
  if (!stationCall) {
    return { stationCall: operation?.stationCall, allStationCalls: undefined, stationCallPlus: undefined, stationCallPlusArray: undefined }
  }

  // With no list typed, the array is the only record of the other calls (operations written before
  // `allStationCalls`, or by another app), so the list is read from it rather than dropped.
  const listed = splitCalls(operation.allStationCalls).length > 0
    ? splitCalls(operation.allStationCalls)
    : [stationCall, ...splitCalls(operation.stationCallPlusArray)]
  const agrees = typed.length === 1 && listed[0]?.toUpperCase() === stationCall.toUpperCase()
  const others = (agrees ? listed : typed).slice(1)
  return {
    stationCall,
    allStationCalls: agrees ? asText(operation.allStationCalls, listed) : asText(operation.stationCall, typed).trim(),
    stationCallPlus: others.length > 0 ? `${stationCall}+${others.length}` : stationCall,
    stationCallPlusArray: others.length > 0 ? others : undefined
  }
}

// Sync can deliver these keys as something other than text (an array of calls, say), and a throw here
// would stop the app at its start screen, so anything that is not text or a list reads as no calls.
function splitCalls (value) {
  if (Array.isArray(value)) return value.flatMap(splitCalls)
  return (typeof value === 'string' ? value : '').split(/[, ]+/).filter(Boolean)
}

// The list as typed when it is text, so a whole operation is left as written; otherwise the calls.
function asText (value, calls) {
  return typeof value === 'string' ? value : calls.join(', ')
}

// Whether `operation` stores calls that disagree with what `stationCallFields` reads off it. A key it
// leaves out is no disagreement: an operation written with `stationCall` alone is already whole, and
// rewriting it would touch every one-call operation.
export function stationCallsNeedRepair (operation) {
  const fields = stationCallFields(operation)
  if (!fields.stationCall) return false
  return fields.stationCall !== operation.stationCall ||
    splitCalls(operation.stationCallPlusArray).join(',') !== (fields.stationCallPlusArray ?? []).join(',') ||
    (operation.stationCallPlusArray != null && !Array.isArray(operation.stationCallPlusArray)) ||
    (operation.allStationCalls != null && operation.allStationCalls !== fields.allStationCalls) ||
    (operation.stationCallPlus != null && operation.stationCallPlus !== fields.stationCallPlus)
}

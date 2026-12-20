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
  // `allStationCalls`, or by another app), so the list is read from it rather than dropped. Unless the
  // label says the array belongs to another first call: then it is left over from the calls that
  // `stationCall` replaced, the stale state above, and is not this list.
  const typedList = splitCalls(operation.allStationCalls)
  const label = typeof operation.stationCallPlus === 'string' ? operation.stationCallPlus.toUpperCase() : undefined
  const arrayIsCurrent = !label || label.startsWith(`${stationCall.toUpperCase()}+`)
  const listed = typedList.length > 0
    ? typedList
    : [stationCall, ...(arrayIsCurrent ? splitCalls(operation.stationCallPlusArray) : [])]
  const agrees = typed.length === 1 && listed[0]?.toUpperCase() === stationCall.toUpperCase()
  const others = (agrees ? listed : typed).slice(1)
  return {
    stationCall,
    allStationCalls: !agrees
      ? asText(operation.stationCall, typed).trim()
      : typedList.length > 0 ? asText(operation.allStationCalls, listed) : listed.join(', '),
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
  // No call to keep (empty, blank, or not text): rewriting would clear the others with nothing in
  // their place.
  if (!splitCalls(operation?.stationCall)[0]) return false
  const fields = stationCallFields(operation)
  // An array is compared as stored, since its readers (spots, exports) use its entries as they are:
  // one holding two calls, padded or empty would read as clean once split.
  const storedArray = Array.isArray(operation.stationCallPlusArray)
    ? operation.stationCallPlusArray.join(',')
    : splitCalls(operation.stationCallPlusArray).join(',')
  return fields.stationCall !== operation.stationCall ||
    storedArray !== (fields.stationCallPlusArray ?? []).join(',') ||
    (operation.stationCallPlusArray != null && !Array.isArray(operation.stationCallPlusArray)) ||
    (operation.allStationCalls != null && operation.allStationCalls !== fields.allStationCalls) ||
    (operation.stationCallPlus != null && operation.stationCallPlus !== fields.stationCallPlus)
}

// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { dbSelectAll } from '../../store/db/db'
import { prepareQSORow } from '../../store/qsos/actions/qsosDB'
import { computeWrappedStatsGradually, wrappedYearRange } from '../../tools/wrapped/computeWrappedStats'

// December looks back on the year ending; January still does, for the stragglers
export function currentWrappedYear (now = new Date()) {
  return now.getUTCMonth() === 11 ? now.getUTCFullYear() : now.getUTCFullYear() - 1
}

// Reading the log is the first quarter of the progress, counting the rest
const READING_SHARE = 0.25
const ROWS_PER_STEP = 250

// `onProgress` hears how far along it is, from 0 to 1. The work goes a few hundred QSOs
// at a time, so the screen keeps drawing and responding while a big log is counted.
// Once `isCancelled` says so, it stops between steps and resolves to nothing.
export async function loadWrappedStats ({ year, operations, onProgress, isCancelled }) {
  const { startMillis, endMillis } = wrappedYearRange(year)

  // Only QSOs logged in an operation: 'historical' ones were imported, not made with PoLo
  const rows = await dbSelectAll(`
    SELECT qsos.uuid, qsos.operation, qsos.data
    FROM qsos
    JOIN operations ON operations.uuid = qsos.operation
    WHERE (operations.deleted = 0 OR operations.deleted IS NULL)
      AND (qsos.deleted = 0 OR qsos.deleted IS NULL)
      AND qsos.startAtMillis >= ? AND qsos.startAtMillis < ?
  `, [startMillis, endMillis])

  // A rover's starts and breaks say where each stretch was. One that began before the year
  // still covers the year's first QSOs, so those come too, for the operations in the year.
  const earlierSegments = await dbSelectAll(`
    SELECT uuid, operation, data
    FROM qsos
    WHERE (deleted = 0 OR deleted IS NULL)
      AND startAtMillis < ?
      AND json_extract(data, '$.event.event') IN ('start', 'break')
      AND operation IN (SELECT DISTINCT operation FROM qsos WHERE startAtMillis >= ? AND startAtMillis < ?)
  `, [startMillis, startMillis, endMillis])
  rows.push(...earlierSegments)

  const qsos = []
  for (let i = 0; i < rows.length; i += ROWS_PER_STEP) {
    if (i > 0) {
      onProgress && onProgress(READING_SHARE * i / rows.length)
      await new Promise(resolve => setTimeout(resolve, 0))
      if (isCancelled && isCancelled()) return undefined
    }
    for (const row of rows.slice(i, i + ROWS_PER_STEP)) qsos.push(prepareQSORow(row))
  }

  // Everything worked before the year, imported history included, decides what's "new"
  const priorRows = await dbSelectAll(`
    SELECT DISTINCT coalesce(json_extract(data, '$.their.entityPrefix'), json_extract(data, '$.their.guess.entityPrefix')) AS entity
    FROM qsos
    WHERE (deleted = 0 OR deleted IS NULL) AND startAtMillis < ?
  `, [startMillis])
  const priorEntities = priorRows.map(row => row.entity).filter(Boolean)

  return computeWrappedStatsGradually({ qsos, operations, priorEntities, year }, {
    isCancelled,
    onProgress: fraction => onProgress && onProgress(READING_SHARE + (1 - READING_SHARE) * fraction)
  })
}

// How many QSOs a year has, the way Wrapped counts them, without reading them all
export async function countWrappedQSOs (year) {
  const { startMillis, endMillis } = wrappedYearRange(year)
  const [row] = await dbSelectAll(`
    SELECT count(*) AS count
    FROM qsos
    JOIN operations ON operations.uuid = qsos.operation
    WHERE (operations.deleted = 0 OR operations.deleted IS NULL)
      AND (qsos.deleted = 0 OR qsos.deleted IS NULL)
      AND qsos.startAtMillis >= ? AND qsos.startAtMillis < ?
      AND json_extract(qsos.data, '$.event') IS NULL
  `, [startMillis, endMillis])
  return row?.count ?? 0
}

// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

// The objectives in the 2027 rules, and what each adds to the multiplier: https://winterfieldday.org/sop.php
const OBJECTIVES = {
  objAltPower: 1,
  objFullAltPower: 2,
  objAwayFromHome: 3,
  objMultipleAntennas: 1,
  objSSTVImage: 2,
  objCrossBandRepeater: 3,
  objWinlinkEmails: 1,
  objSpecialBulletin: 1,
  objSixBands: 6,
  objTwelveBands: 6,
  objMultipleModes: 2,
  objQRPOperation: 4,
  objSixContinuousHours: 2
}

// The ones up to 2026, so that opening an older log doesn't change its score
const OBJECTIVES_TO_2026 = {
  objAltPower: 1,
  objAwayFromHome: 3,
  objMultipleAntennas: 1,
  objFMSatelliteContact: 2,
  objSSBSatelliteContact: 3,
  objWinlinkEmails: 1,
  objSpecialBulletin: 1,
  objSixBands: 6,
  objTwelveBands: 6,
  objMultipleModes: 2,
  objQRPOperation: 4,
  objSixContinuousHours: 2
}

// Since 2027, meeting the harder objective of these pairs also earns the easier one
const EARNED_BY = { objAltPower: 'objFullAltPower', objSixBands: 'objTwelveBands' }

// Which year's event an operation is for. The event is in January,
// so an operation set up any later in the year is for the next one.
export function eventYear(operation) {
  const date = new Date(operation?.startAtMillisMin || Date.now())
  return date.getUTCFullYear() + (date.getUTCMonth() > 0 ? 1 : 0)
}

export function objectivesFor(year) {
  return year <= 2026 ? OBJECTIVES_TO_2026 : OBJECTIVES
}

// The changes to the operation's ref when an objective is checked or unchecked
export function updatesForObjective({ key, achieved, year }) {
  const updates = { [key]: achieved }
  if (year > 2026) {
    Object.entries(EARNED_BY).forEach(([easier, harder]) => {
      if (key === harder && achieved) updates[easier] = true
      if (key === easier && !achieved) updates[harder] = false
    })
  }
  return updates
}

export function objectiveTotals({ ref, year }) {
  const achieved = Object.entries(objectivesFor(year)).filter(([key]) => ref?.[key])
  return {
    objectiveCount: achieved.length,
    objectiveMultiplier: achieved.reduce((sum, [, multiplier]) => sum + multiplier, 0)
  }
}

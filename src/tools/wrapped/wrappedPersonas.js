// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

// Which kind of operator the clock says you are, from the weekday × hour grid
// of local times. The first rule that fits wins, so the more specific ones go first.
const TIME_RULES = [
  { key: 'nightOwl', hours: [21, 22, 23, 0, 1, 2, 3], share: 0.35 },
  { key: 'earlyBird', hours: [4, 5, 6, 7, 8], share: 0.3 },
  { key: 'lunchBreak', hours: [11, 12, 13], share: 0.35 },
  { key: 'weekendWarrior', weekdays: [0, 6], share: 0.6 }
]

export function timePersona (hourOfWeek) {
  const total = hourOfWeek.flat().reduce((sum, count) => sum + count, 0)
  if (!total) return undefined

  for (const rule of TIME_RULES) {
    let count = 0
    hourOfWeek.forEach((hours, weekday) => {
      if (rule.weekdays && !rule.weekdays.includes(weekday)) return
      hours.forEach((n, hour) => {
        if (!rule.hours || rule.hours.includes(hour)) count += n
      })
    })
    if (count / total >= rule.share) return rule.key
  }
  return 'anytime'
}

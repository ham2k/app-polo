// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { timePersona } from './wrappedPersonas'

function grid (entries) {
  const hourOfWeek = Array.from({ length: 7 }, () => Array(24).fill(0))
  entries.forEach(([weekday, hour, count]) => { hourOfWeek[weekday][hour] += count })
  return hourOfWeek
}

describe('timePersona', () => {
  it('calls late-evening operators night owls, even when midnight splits their sessions', () => {
    expect(timePersona(grid([[2, 23, 20], [3, 0, 20], [3, 15, 40]]))).toBe('nightOwl')
  })

  it('prefers the time of day over the weekend, since a weekend night owl is still a night owl', () => {
    expect(timePersona(grid([[6, 22, 50], [0, 23, 50]]))).toBe('nightOwl')
  })

  it('calls someone who mostly operates Saturday and Sunday afternoons a weekend warrior', () => {
    expect(timePersona(grid([[6, 15, 40], [0, 16, 30], [3, 18, 30]]))).toBe('weekendWarrior')
  })

  it('falls back to anytime when no habit stands out, rather than forcing a label', () => {
    expect(timePersona(grid([[1, 10, 10], [2, 15, 10], [3, 18, 10], [4, 20, 10]]))).toBe('anytime')
  })

  it('has nothing to say about an empty log', () => {
    expect(timePersona(grid([]))).toBeUndefined()
  })
})

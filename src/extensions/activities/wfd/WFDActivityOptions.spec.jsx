// Copyright ©️ 2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

// The objectives an operator can claim, and what they add up to: https://winterfieldday.org/sop.php

import React from 'react'
import TestRenderer, { act } from 'react-test-renderer'

import strings from '../../../i18n/resources/en/extensions.json'

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, fallback, values = {}) => {
      if (/objective(Name|Description)/.test(key)) mockStrings[key] = fallback
      return Object.entries(values).reduce((text, [name, value]) => text.replace(`{{${name}}}`, value), fallback)
    }
  })
}))
const mockStrings = {}
jest.mock('react-native-paper', () => ({ Text: () => null }))
jest.mock('../../../ui', () => ({
  H2kListItem: () => null,
  H2kListRow: ({ children }) => children,
  H2kListSection: ({ children }) => children,
  H2kMarkdown: () => null,
  H2kEnhancedTextInput: () => null
}))
jest.mock('./WFDExtension', () => ({ Info: { key: 'wfd' } }))

const { H2kListItem } = require('../../../ui')
const { WFDActivityOptions } = require('./WFDActivityOptions')

// Shows the options of an operation whose first contact was at [startAtMillisMin], and flips switches on them
function optionsFor ({ startAtMillisMin, ref = {} }) {
  let refs = [{ type: 'wfd', ...ref }]
  let renderer
  const setRefs = (newRefs) => { refs = newRefs }
  const element = () => <WFDActivityOptions styles={{ text: {} }} operation={{ startAtMillisMin }} refs={refs} setRefs={setRefs} />
  act(() => { renderer = TestRenderer.create(element()) })
  const items = () => renderer.root.findAllByType(H2kListItem).map(item => item.props)
  return {
    items,
    titles: () => items().map(item => item.title),
    isOn: (title) => !!items().find(item => item.title.startsWith(title)).rightSwitchValue,
    flip: (title, value) => {
      act(() => items().find(item => item.title.startsWith(title)).rightSwitchOnValueChange(value))
      act(() => renderer.update(element()))
    },
    ref: () => refs.find(r => r.type === 'wfd')
  }
}

const JANUARY_2026 = Date.UTC(2026, 0, 24, 16, 5)
const JANUARY_2027 = Date.UTC(2027, 0, 23, 16, 5)

afterEach(() => jest.useRealTimers())

describe('the Winter Field Day objectives', () => {
  it('are the 2027 ones, worth 34 in all', () => {
    const options = optionsFor({ startAtMillisMin: JANUARY_2027 })
    expect(options.titles()).toEqual([
      'Station on Alternative Power (OM ×1)',
      '100% Alternative Power (OM ×2)',
      'Operate Away From Home (OM ×3)',
      'Multiple Antennas (OM ×1)',
      'WFD SSTV Image (OM ×2)',
      'Cross-band Repeater (OM ×3)',
      'Winlink Emails (OM ×1)',
      'Special Bulletin (OM ×1)',
      'Six Bands (OM ×6)',
      'Twelve Bands (OM ×6)',
      'Multiple Modes (OM ×2)',
      'QRP Operation (OM ×4)',
      'Six Continuous Hours (OM ×2)'
    ])
    options.titles().forEach(title => options.flip(title, true))
    expect(options.ref()).toMatchObject({ objectiveCount: 13, objectiveMultiplier: 34 })
  })

  // A log from an earlier event keeps the score it was submitted with
  it('stay the old ones, worth 32 in all, for an operation from 2026 or before', () => {
    const options = optionsFor({ startAtMillisMin: JANUARY_2026 })
    expect(options.titles()).toEqual(expect.arrayContaining(['Alternative Power (OM ×1)', 'FM Satellite Contact (OM ×2)', 'SSB or CW Satellite Contact (OM ×3)']))
    expect(options.titles()).toHaveLength(12)
    options.titles().forEach(title => options.flip(title, true))
    expect(options.ref()).toMatchObject({ objectiveCount: 12, objectiveMultiplier: 32 })
  })

  // Set up in December, with no contacts to date it, an operation is for the coming January
  it('are the coming event\'s for an operation set up ahead of it', () => {
    jest.useFakeTimers().setSystemTime(Date.UTC(2026, 11, 26))
    expect(optionsFor({}).titles()).toContain('Cross-band Repeater (OM ×3)')
  })

  it('come with the easier one when the harder one is claimed, and lose the harder one with it', () => {
    for (const [easier, harder, multiplier] of [['Station on', '100% Alternative', 3], ['Six Bands', 'Twelve Bands', 12]]) {
      const options = optionsFor({ startAtMillisMin: JANUARY_2027 })
      options.flip(harder, true)
      expect([options.isOn(easier), options.isOn(harder)]).toEqual([true, true])
      expect(options.ref().objectiveMultiplier).toEqual(multiplier)
      options.flip(harder, false)
      expect([options.isOn(easier), options.isOn(harder)]).toEqual([true, false])
      options.flip(harder, true)
      options.flip(easier, false)
      expect([options.isOn(easier), options.isOn(harder)]).toEqual([false, false])
      expect(options.ref().objectiveMultiplier).toEqual(0)
    }
  })

  // Satellites earned objectives until 2026. One claimed before the app knew the new rules has
  // no switch left to turn it off, so it must not go on counting.
  it('leave out a satellite claimed for a 2027 operation', () => {
    const options = optionsFor({ startAtMillisMin: JANUARY_2027, ref: { objFMSatelliteContact: true, objectiveMultiplier: 2 } })
    options.flip('QRP', true)
    expect(options.ref()).toMatchObject({ objectiveCount: 1, objectiveMultiplier: 4 })
  })

  // The strings file is what translators see, and what the app shows over the text in the code
  it('read the same in the strings file as in the code', () => {
    [JANUARY_2026, JANUARY_2027].forEach(startAtMillisMin => optionsFor({ startAtMillisMin }))
    for (const [key, text] of Object.entries(mockStrings)) {
      const [, , group, name] = key.split('.')
      expect([key, strings.extensions.wfd[group][name]]).toEqual([key, text])
    }
    expect(Object.keys(mockStrings)).toHaveLength(2 * 16)
  })
})

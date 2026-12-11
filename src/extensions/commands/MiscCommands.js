// Copyright ©️ 2024-2026 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import { Linking } from 'react-native'
import { fmtFreq } from '@ham2k/lib-format-tools'

import { postSpots, retrieveHooksWithSpotting } from '../../screens/OperationScreens/OpLoggingTab/components/LoggingPanel/SecondaryExchangePanel/SpotterControl'

const Info = {
  key: 'commands-misc',
  name: 'Miscelaneous Commands'
}

const Extension = {
  ...Info,
  category: 'commands',
  hidden: true,
  alwaysEnabled: true,
  onActivation: ({ registerHook }) => {
    registerHook('command', { priority: 100, hook: RTFMCommandHook })
    registerHook('command', { priority: 100, hook: SpotCommandHook })
    registerHook('command', { priority: 100, hook: WrappedCommandHook })
  }
}

export default Extension

const RTFMCommandHook = {
  ...Info,
  extension: Extension,
  key: 'commands-misc-rtfm',
  match: /RTFM/i,
  describeCommand: (match, { t }) => {
    return t?.('extensions.commands-misc.rtfm', 'Read the fine manual?') || 'Read the fine manual?'
  },
  invokeCommand: (match, { t, _handleFieldChange }) => {
    Linking.openURL('https://polo.ham2k.com/docs/')
    return t?.('extensions.commands-misc.rtfmConfirm', 'Opening the fine manual') || 'Opening the fine manual'
  }
}

// WRAPPED opens this year's Wrapped; WRAPPED2025 looks back on any other year,
// and in developer mode WRAPPEDDEMO shows one made of made-up QSOs
const WrappedCommandHook = {
  ...Info,
  extension: Extension,
  key: 'commands-misc-wrapped',
  match: /^WRAPPED(\d{4}|DEMO)?$/i,
  describeCommand: (match, { t }) => {
    return t?.('extensions.commands-misc.wrapped', 'Open your year on the air?') || 'Open your year on the air?'
  },
  invokeCommand: (match, { t, navigation }) => {
    const demo = match[1]?.toUpperCase() === 'DEMO'
    navigation?.navigate('Wrapped', demo ? { demo: true } : match[1] ? { year: Number(match[1]) } : undefined)
    return t?.('extensions.commands-misc.wrappedConfirm', 'Opening your year on the air') || 'Opening your year on the air'
  }
}

const SpotCommandHook = {
  ...Info,
  extension: Extension,
  key: 'commands-misc-spot',
  match: /^(SPOT|SPOTME|SPME|SELFSPOT|QRV|QRT|QSY|QRX)(|[ /][\s\w\d!,.-_]*)$/i,
  allowSpaces: true,
  describeCommand: (match, { t, vfo, operation }) => {
    if (!vfo || !operation) return

    let comments = match[2]?.substring(1) || ''

    if (!vfo.freq) return t?.('extensions.commands-misc.spot.cannotSelfSpotWithoutFrequency', 'Cannot self-spot without frequency') || 'Cannot self-spot without frequency'

    if (['QRV', 'QRT', 'QSY', 'QRX'].indexOf(match[1]) >= 0) {
      comments = [match[1], comments].filter(x => x).join(' ')
      if (!comments.match(/QRT/i) && operation?.stationCallPlusArray?.length > 0) {
        comments += ` (${operation?.stationCallPlusArray?.length + 1} ops)`
      }
    }

    if (comments) {
      comments = comments.trim()
      return t?.('extensions.commands-misc.spot.selfSpotWithComments', 'Self-spot with ‘{{comments}}’?', { comments }) || `Self-spot with ‘${comments}’?`
    } else {
      return t?.('extensions.commands-misc.spot.selfSpotPrompt', 'Self-spot?') || 'Self-spot?'
    }
  },
  invokeCommand: (match, { t, operation, vfo, dispatch, settings, navigation }) => {
    if (!vfo || !operation) return

    let comments = match[2]?.substring(1) || ''

    if (!vfo.freq) return t?.('extensions.commands-misc.spot.cannotSelfSpotWithoutFrequency', 'Cannot self-spot without frequency') || 'Cannot self-spot without frequency'

    if (['QRV', 'QRT', 'QSY', 'QRX'].indexOf(match[1]) >= 0) {
      comments = [match[1], comments].filter(x => x).join(' ')
      if (!comments.match(/QRT/i) && operation?.stationCallPlusArray?.length > 0) {
        comments += ` (${operation?.stationCallPlusArray?.length + 1} ops)`
      }
    }

    if (comments) {
      comments = comments.trim()
    }

    const hooksWithSpotting = retrieveHooksWithSpotting({ isSelfSpotting: true, operation, settings, navigation })
    postSpots({ t, isSelfSpotting: true, operation, vfo, comments, hooksWithSpotting, dispatch })
    if (comments) {
      return t?.('extensions.commands-misc.spot.selfSpottingWithComments', 'Self-spotting at {{freq}} with ‘{{comments}}’', { freq: fmtFreq(vfo.freq), comments }) || `Self-spotting at ${fmtFreq(vfo.freq)} with ‘${comments}’`
    } else {
      return t?.('extensions.commands-misc.spot.selfSpotting', 'Self-spotting at {{freq}}', { freq: fmtFreq(vfo.freq) }) || `Self-spotting at ${fmtFreq(vfo.freq)}`
    }
  }
}

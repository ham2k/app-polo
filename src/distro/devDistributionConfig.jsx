// Copyright ©️ 2024-2025 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { useEffect, useMemo } from 'react'
import DeviceInfo from 'react-native-device-info'

import packageJson from '../../package.json'
import { addRuntimeMessage } from '../store/runtime'
import { H2kListSection, H2kListItem } from '../ui'

import GLOBAL from '../GLOBAL'

export function reportError (error, ...extra) {
  console.error(error, ...extra)
  if (extra && extra[0]?.stack) console.error(extra[0].stack)
}

export function trackAppStarted (settings) {
  // Do nothing
}

export function trackNavigation () {
  // Do nothing
}

export function trackEvent () {
  // Do nothing
}

export function globalSetupForDistribution () {
  // Do nothing
}

export function AppWrappedForDistribution ({ children }) {
  return (
    <>
      {children}
    </>
  )
}

export function useConfigForDistribution ({ settings }) {
  // Do nothing
}

export function startupStepsForDistribution ({ settings, dispatch }) {
  return [
    async () => {
      await dispatch(addRuntimeMessage(GLOBAL.t('screens.start.Development Build', 'Portable Logger Development Build')))
    }
  ]
}

export function reduxEnhancersForDistribution () {
  return []
}

export function onNavigationReadyForDistribution (navigationRef) {
  // Do nothing
}

export function handleNoticeActionForDistribution ({ notice, action, dispatch, navigate, setDialog }) {
  return true
}

export function processNoticeTemplateDataForDistribution (data) {
  // Do nothing
}

export function enableStartupInterruptionDialogForDistribution ({ settings }) {
  return false
}

export function StartupInterruptionDialogForDistribution ({ settings, styles, setStartupPhase }) {
  useEffect(() => setStartupPhase('start'), [setStartupPhase])
  return (
    <></>
  )
}

export function MainSettingsForDistribution ({ settings, styles }) {
  return (
    <></>
  )
}

export function DevModeSettingsForDistribution ({ settings, styles, dispatch, operations }) {
  return (
    <></>
  )
}

export function VersionSettingsForDistribution ({ settings, styles }) {
  const currentVersionLabel = useMemo(() => {
    let version
    if (packageJson.versionName) {
      version = `${packageJson.versionName} Release`
    } else {
      version = `Version ${packageJson.version}`
    }
    return version
  }, [])

  return (
    <H2kListSection>
      <H2kListItem title={currentVersionLabel}
        description={`${packageJson.version} - Build ${DeviceInfo.getVersion()} (${DeviceInfo.getBuildNumber()})`}
        leftIcon={'information-outline'}
      />
    </H2kListSection>
  )
}

export function syncMetaForDistribution ({ settings }) {
  return {
    app: 'ham2k-polo',
    language: GLOBAL.language,
    locale: GLOBAL.locale
  }
}

export function SyncSettingsForDistribution ({ settings, styles }) {
  return (
    <></>
  )
}

export async function subscriptionPaywall ({ settings, lofiData, dispatch, syncHook }) {
  // Do nothing
}

export function FileStashDialogForDistribution ({ visible, onDismiss }) {
  // This distribution has no subscriptions to introduce, but the caller waits on
  // onDismiss before uploading, so dismiss instead of rendering nothing at all
  useEffect(() => {
    if (visible) onDismiss({ subscribed: false })
  }, [visible, onDismiss])

  return (
    <></>
  )
}

export function ExportComponentsForDistribution ({ operation, exportCompleted, onDismiss }) {
  // This distribution has nothing to show after an export, but the caller waits on
  // onDismiss before it will report another one, so release it instead of just
  // rendering nothing
  useEffect(() => {
    if (exportCompleted) onDismiss()
  }, [exportCompleted, onDismiss])

  return (
    <></>
  )
}

export function useWrappedSupportForDistribution ({ settings }) {
  // This distribution takes no contributions, so Wrapped ends without asking for one
  return undefined
}

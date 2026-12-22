// Copyright ©️ 2025 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { useMemo, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { IconButton, Text } from 'react-native-paper'
import { useDispatch, useSelector } from 'react-redux'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTranslation } from 'react-i18next'

import { fmtISODate } from '@ham2k/lib-format-tools'

import { selectExportSettings, selectSettings, setExportSettings } from '../../../store/settings'
import ScreenContainer from '../../components/ScreenContainer'
import { findBestHook, findHooks } from '../../../extensions/registry'
import { basePartialTemplates, DATA_FORMAT_DESCRIPTIONS, runTemplateForOperation } from '../../../store/operations'
import { useThemedStyles } from '../../../styles/tools/useThemedStyles'
import { H2kListItem, H2kListSection, H2kMarkdown, H2kEnhancedTextInput } from '../../../ui'

export default function ExportSettingsScreen({ navigation, splitView }) {
  const { t } = useTranslation()

  const dispatch = useDispatch()
  const safeAreaInsets = useSafeAreaInsets()

  const settings = useSelector(selectSettings)
  const styles = useThemedStyles()

  const [expanded, setExpanded] = useState({})

  const now = useMemo(() => new Date(), [])
  const sampleTemplateData = useMemo(() => ({
    ourInfo: {
      call: 'K2HRC'
    },
    operation: {
      stationCall: 'K2HRC',
      operatorCall: 'KI2D',
      startAtMillisMin: now.getTime(),
      startAtMillisMax: now.getTime() + 1000 * 60 * 60 * 2,
      refs: [
        { type: 'potaActivation', ref: 'XX-1234', shortLabel: 'POTA XX-1234', label: 'POTA: XX-1234 Example NP', program: 'POTA' },
        { type: 'wwff', ref: 'XXFF-0001', shortLabel: 'WWFF XXFF-0001', label: 'WWFF: XXFF-0001 Example NP', program: 'WWFF' },
        { type: 'wfd', class: '1O', location: 'ENY', shortLabel: 'WFD: 1O ENY', label: 'Winter Field Day: 10 ENY' }
      ],
      userTitle: 'My Special Operation',
      userNotes: 'Went early in the morning…',
      grid: 'AA00',
      uuid: '123e4567-e89b-12d3-a456-426614174000'
    },
    qso: {
      notes: 'Good Contact!',
      their: {
        call: t('general.misc.placeholderCallsign', 'N0CALL'),
        sent: '59',
        exchange: 'MA',
        grid: 'FF99'
      },
      our: {
        sent: '55',
        exchange: 'NY'
      }
    }
  }), [now, t])

  const exportTypes = useMemo(() => {
    const activityHooks = findHooks('activity')
    const newExportTypes = []

    const defaultRefSettings = selectExportSettings({ settings }, 'default')
    const defaultPartials = basePartialTemplates({}) // without settings to get original defaults

    newExportTypes.push({
      key: 'default',
      name: t('screens.exportSettings.default.name', 'Defaults'),
      description: t('screens.exportSettings.default.description', 'Base settings for all exports'),
      sampleData: {
        ...sampleTemplateData,
        ref: { type: 'potaActivation', ref: 'XX-1234' },
        handler: { key: 'pota', shortName: 'POTA', name: 'Parks On The Air' }
      },
      editableSettings: [
        {
          key: 'RefActivityNameNormal',
          label: t('screens.exportSettings.default.fileNameNormal', 'File name for Reference Activities (Normal)'),
          default: defaultPartials.RefActivityNameNormal
        },
        {
          key: 'RefActivityNameCompact',
          label: t('screens.exportSettings.default.fileNameCompact', 'File name for Reference Activities (Compact)'),
          default: defaultPartials.RefActivityNameCompact
        },
        {
          key: 'RefActivityTitle',
          label: t('screens.exportSettings.default.titleReferenceActivities', 'Title for Reference Activities'),
          default: defaultPartials.RefActivityTitle
        },
        {
          key: 'OtherActivityNameNormal',
          label: t('screens.exportSettings.default.fileNameOtherActivitiesNormal', 'File name for Other Activities (Normal)'),
          default: defaultPartials.OtherActivityNameNormal
        },
        {
          key: 'OtherActivityNameCompact',
          label: t('screens.exportSettings.default.fileNameOtherActivitiesCompact', 'File name for Other Activities (Compact)'),
          default: defaultPartials.OtherActivityNameCompact
        },
        {
          key: 'OtherActivityTitle',
          label: t('screens.exportSettings.default.titleOtherActivities', 'Title for Other Activities'),
          default: defaultPartials.OtherActivityTitle
        },
        {
          key: 'ADIFNotes',
          label: t('screens.exportSettings.default.adifNotes', 'ADIF QSO Notes'),
          default: defaultPartials.ADIFNotes
        },
        {
          key: 'ADIFComment',
          label: t('screens.exportSettings.default.adifComments', 'ADIF QSO Comments'),
          default: defaultPartials.ADIFComment
        },
        {
          key: 'ADIFQslMsg',
          label: t('screens.exportSettings.default.adifQSLMessage', 'ADIF QSL Message'),
          default: defaultPartials.ADIFQslMsg
        }
      ],
      settings: defaultRefSettings
    })

    const addedHooks = {}

    activityHooks.forEach(hook => {
      if (addedHooks[hook.key]) return
      addedHooks[hook.key] = true

      const sampleOperations = (hook.sampleOperations && hook.sampleOperations({ t, settings })) || []
      sampleOperations.forEach(sampleOperation => {
        (sampleOperation?.refs || []).filter(ref => ref.type).forEach(ref => {
          const refHook = findBestHook(`ref:${ref.type}`)
          if (refHook?.suggestExportOptions) {
            const options = (refHook.suggestExportOptions && refHook.suggestExportOptions({ t, operation: sampleOperation, qsos: [], ref, settings })) || []
            options.forEach(option => {
              const key = `${hook.key}-${option.format}-${option.exportType ?? 'export'}`
              const exportSettings = selectExportSettings({ settings }, key, (refHook?.defaultExportSettings && refHook?.defaultExportSettings()))

              const description = [
                exportSettings.customTemplates ? t('screens.exportSettings.customTemplates', 'Custom templates') : t('screens.exportSettings.defaultTemplates', 'Default templates'),
                exportSettings.ignoreLookupData ?? refHook?.ignoreLookupDataDefault ? t('screens.exportSettings.ignoreLookupData', 'Ignore Lookup data') : '',
                exportSettings.privateData ?? refHook?.privateDataDefault ? t('screens.exportSettings.includePrivateData', 'Include Private data') : '',
                ...(refHook?.exportSettingsSwitches?.({ t, option }) ?? []).filter(setting => exportSettings[setting.key]).map(setting => setting.label)
              ].filter(x => x).join(' • ')

              const formatDescription = t(`general.dataFormats.descriptions.${option.format}`, DATA_FORMAT_DESCRIPTIONS[option.format] || option.format)
              const exportName = t([`extensions.${hook.key}.exportName`, `extensions.${hook.key}.shortName`], option.exportName || hook.shortName)
              const data = {
                key,
                name: `${exportName} (${formatDescription})`,
                description,
                hook,
                refHook,
                defaults: option,
                settings: exportSettings,
                sampleData: {
                  ...sampleTemplateData,
                  operation: { ...sampleTemplateData.operation, ...sampleOperation },
                  ref,
                  handler: hook
                },
                editableSettings: [
                  {
                    key: 'nameTemplate',
                    label: t('screens.exportSettings.fileNameTemplate', 'File name template'),
                    default: option.nameTemplate
                  },
                  {
                    key: 'titleTemplate',
                    label: t('screens.exportSettings.titleTemplate', 'Title template'),
                    default: option.titleTemplate
                  }
                ]
              }
              if (option.format === 'adif') {
                data.editableSettings.push({
                  key: 'ADIFNotesTemplate',
                  field: 'NOTES',
                  label: t('screens.exportSettings.adifNotes', 'ADIF QSO Notes'),
                  default: option.ADIFNotesTemplate || defaultPartials.ADIFNotes
                })
                data.editableSettings.push({
                  key: 'ADIFCommentTemplate',
                  field: 'COMMENT',
                  label: t('screens.exportSettings.adifComments', 'ADIF QSO Comments'),
                  default: option.ADIFCommentTemplate || defaultPartials.ADIFComment
                })
                data.editableSettings.push({
                  key: 'ADIFQslMsgTemplate',
                  field: 'QSLMSG',
                  label: t('screens.exportSettings.adifQSLMessage', 'ADIF QSL Message'),
                  default: option.ADIFQslMsgTemplate || defaultPartials.ADIFQslMsg
                })
              }
              data.editableSettings = editableFor(option, data.editableSettings)
              newExportTypes.push(data)
            })
          }
        })
      })
    })

    const exportHooks = findHooks('export')
    exportHooks.forEach(exportHook => {
      if (addedHooks[exportHook.key]) return
      addedHooks[exportHook.key] = true

      const sampleOperations = (exportHook.sampleOperations && exportHook.sampleOperations({ t, settings })) || []
      sampleOperations.forEach(operation => {
        const options = (exportHook.suggestExportOptions && exportHook.suggestExportOptions({ operation, qsos: [], settings })) || []
        options.forEach(option => {
          const key = `${exportHook.key}-${option.format}-${option.exportType ?? 'export'}`
          const exportSettings = selectExportSettings({ settings }, key, (exportHook?.defaultExportSettings && exportHook?.defaultExportSettings()))

          const description = [
            exportSettings.customTemplates ? t('screens.exportSettings.customTemplates', 'Custom templates') : t('screens.exportSettings.defaultTemplates', 'Default templates'),
            exportSettings.ignoreLookupData ?? exportHook?.ignoreLookupDataDefault ? t('screens.exportSettings.ignoreLookupData', 'Ignore Lookup data') : '',
            exportSettings.privateData ?? exportHook?.privateDataDefault ? t('screens.exportSettings.includePrivateData', 'Include Private data') : ''
          ].filter(x => x).join(' • ')

          const formatDescription = t(`general.dataFormats.descriptions.${option.format}`, DATA_FORMAT_DESCRIPTIONS[option.format] || option.format)
          const exportName = t([`extensions.${exportHook.key}.exportName`, `extensions.${exportHook.key}.shortName`, option.exportName || exportHook.shortName])
          const data = {
            key,
            name: `${exportName} (${formatDescription})`,
            description,
            hook: exportHook,
            exportHook,
            sampleData: {
              ...sampleTemplateData,
              operation: { ...sampleTemplateData.operation, ...operation }
            },
            defaults: option,
            settings: exportSettings,
            editableSettings: [
              {
                key: 'nameTemplate',
                label: t('screens.exportSettings.fileNameTemplate', 'File name template'),
                default: option.nameTemplate
              },
              {
                key: 'titleTemplate',
                label: t('screens.exportSettings.titleTemplate', 'Title template'),
                default: option.titleTemplate
              }
            ]
          }
          if (option.format === 'adif') {
            data.editableSettings.push({
              key: 'ADIFNotesTemplate',
              field: 'NOTES',
              label: t('screens.exportSettings.adifNotes', 'ADIF QSO Notes'),
              default: option.ADIFNotesTemplate || defaultPartials.ADIFNotes
            })
            data.editableSettings.push({
              key: 'ADIFCommentTemplate',
              field: 'COMMENT',
              label: t('screens.exportSettings.adifComments', 'ADIF QSO Comments'),
              default: option.ADIFCommentTemplate || defaultPartials.ADIFComment
            })
            data.editableSettings.push({
              key: 'ADIFQslMsgTemplate',
              field: 'QSLMSG',
              label: t('screens.exportSettings.adifQSLMessage', 'ADIF QSL Message'),
              default: option.ADIFQslMsgTemplate || defaultPartials.ADIFQslMsg
            })
          }
          data.editableSettings = editableFor(option, data.editableSettings)
          newExportTypes.push(data)
        })
      })
    })

    return newExportTypes
  }, [sampleTemplateData, settings, t])

  const templateHelp = useMemo(() => {
    const call = t('general.misc.placeholderCallsign', 'N0CALL')
    const otherCalls = 'OTH3R, C4LLS'

    return t('screens.exportSettings.templateHelp-md', `
Some sample template elements...

### Log Export
Attributes for the log being exported
\`{{log.station}}\` → \`{{call}}\` Station for this export
\`{{log.ref}}\` → \`XX-1234\` Reference for this export
\`{{log.refName}}\` → \`Example National Park\` Reference name for this export
\`{{log.refShortName}}\` → \`Example NP\` Short reference name for this export
\`{{log.handlerType}}\` → \`pota\` Handler type for this export
\`{{log.handlerName}}\` → \`Parks On The Air\` Handler name for this export
\`{{log.handlerShortName}}\` → \`POTA\` Short handler name for this export

### Operation Callsigns
\`{{op.station}}\` → \`{{call}}\` First station for the operation
\`{{op.operator}}\` → \`{{call}}\` Operator for the operation
\`{{op.allStations}}\` → \`{{call}}, {{otherCalls}}\` All stations for the operation
\`{{op.otherStations}}\` → \`{{otherCalls}}\` Other stations for the operation

### Operation Date
\`{{op.date}}\` → \`{{date}}\`
\`{{compact op.date}}\` → \`{{compactDate}}\`

### Other Operation Details
\`{{op.title}}\` → \`at XX-1234, XXFF-0001\`
\`{{op.userTitle}}\` → \`My Special Operation\`
\`{{op.userNotes}}\` → \`Went early in the morning…\`
\`{{op.uuid}}\` → \`123e4567-e89b-12d3-a456-426614174000\`
\`{{first8 op.uuid}}\` → \`123e4567\`
\`{{op.grid}}\` → \`AA00\` Grid for this operation

### QSO Information
\`{{qso.notes}}\` → \`Terrible audio!\`
\`{{qso.uuid}}\` → \`123e4567-e89b-12d3-a456-426614174000\`
\`{{qso.their.sent}}\` → \`59\` The signal report they sent
\`{{qso.our.sent}}\` → \`55\` The signal report we sent
\`{{qso.their.grid}}\` → \`FF99\` The grid they reported
\`{{qso.refs}}\` → A list of all the references for the QSO (includes both Operation refs and QSO-only refs)
\`{{first8 qso.uuid}}\` → \`123e4567\`
`, { call, otherCalls, date: fmtISODate(now), compactDate: fmtISODate(now).replace(/-/g, '') })
  }, [now, t])

  return (
    <ScreenContainer>
      <ScrollView style={{ flex: 1, marginLeft: splitView ? 0 : safeAreaInsets.left, marginRight: safeAreaInsets.right }}>
        <H2kListSection title={t('screens.exportSettings.exportTypes', 'Export Types')} />
        {exportTypes.map(exportType => (
          <React.Fragment key={exportType.key}>
            <H2kListItem
              title={exportType.name}
              description={exportType.description}
              descriptionStyle={{ opacity: exportType.description === 'Using defaults' ? 0.5 : 1 }}
              leftIcon={expanded[exportType.key] ? 'chevron-down' : 'chevron-right'}
              onPress={() => setExpanded({ ...expanded, [exportType.key]: !expanded[exportType.key] })}
            />
            {expanded[exportType.key] && (
              <View style={{ marginLeft: styles.oneSpace * 5, borderBottomWidth: 2, marginRight: styles.oneSpace * 2, paddingBottom: styles.oneSpace * 2, borderColor: styles.colors.border }}>
                {(exportType.key === 'default' || exportType.defaults.format === 'adif') && (
                  <>
                    <H2kListItem
                      title={t('screens.exportSettings.ignoreLookupData', 'Ignore Lookup data')}
                      description={(exportType.settings?.ignoreLookupData ?? exportType.hook?.ignoreLookupDataDefault) ? t('screens.exportSettings.ignoreLookupDataDescription', 'Ignoring data from lookup services like QRZ.com') : t('screens.exportSettings.useLookupDataDescription', 'Including data from lookup services like QRZ.com')}
                      rightSwitchValue={exportType.settings?.ignoreLookupData ?? exportType.hook?.ignoreLookupDataDefault}
                      rightSwitchOnValueChange={(value) => dispatch(setExportSettings({ key: exportType.key, ignoreLookupData: value }))}
                      onPress={() => dispatch(setExportSettings({ key: exportType.key, ignoreLookupData: !exportType.settings?.ignoreLookupData }))}
                    />
                    <H2kListItem
                      title={t('screens.exportSettings.includePrivateData', 'Include Private data')}
                      description={(exportType.settings?.privateData ?? exportType.hook?.privateDataDefault) ? t('screens.exportSettings.includePrivateDataDescription', 'Including names, notes, addresses, etc.') : t('screens.exportSettings.excludePrivateDataDescription', 'Excluding names, notes, addresses, etc.')}
                      rightSwitchValue={exportType.settings?.privateData ?? exportType.hook?.privateDataDefault}
                      rightSwitchOnValueChange={(value) => dispatch(setExportSettings({ key: exportType.key, privateData: value }))}
                      onPress={() => dispatch(setExportSettings({ key: exportType.key, privateData: !exportType.settings?.privateData }))}
                    />
                  </>
                )}
                {(exportType.refHook?.exportSettingsSwitches?.({ t, option: exportType.defaults }) ?? []).map(setting => (
                  <H2kListItem
                    key={setting.key}
                    title={setting.label}
                    description={exportType.settings?.[setting.key] ? setting.descriptionOn : setting.descriptionOff}
                    rightSwitchValue={!!exportType.settings?.[setting.key]}
                    rightSwitchOnValueChange={(value) => dispatch(setExportSettings({ key: exportType.key, [setting.key]: value }))}
                    onPress={() => dispatch(setExportSettings({ key: exportType.key, [setting.key]: !exportType.settings?.[setting.key] }))}
                  />
                ))}
                {exportType.key !== 'default' && (
                  <H2kListItem
                    title={t('screens.exportSettings.customTemplates', 'Custom templates')}
                    description={exportType.settings?.customTemplates ? t('screens.exportSettings.customTemplatesDescription', 'Using custom templates for this export') : t('screens.exportSettings.defaultTemplatesDescription', 'Using the default templates')}
                    rightSwitchValue={!!exportType.settings?.customTemplates}
                    rightSwitchOnValueChange={(value) => dispatch(setExportSettings({ key: exportType.key, customTemplates: value }))}
                    onPress={() => dispatch(setExportSettings({ key: exportType.key, customTemplates: !exportType.settings?.customTemplates }))}
                  />
                )}
                {(exportType?.settings?.customTemplates || exportType.key === 'default') && (
                  exportType.editableSettings.map(setting => <OneExportSetting key={setting.key} setting={setting} settings={settings} styles={styles} dispatch={dispatch} exportType={exportType} sampleData={exportType.sampleData} />)
                )}
              </View>
            )}
          </React.Fragment>
        ))}
        <H2kListSection title={t('screens.exportSettings.templateHelpTitle', 'Template Help')}>
          <H2kMarkdown style={{ margin: styles.oneSpace * 2 }}>{templateHelp}</H2kMarkdown>
        </H2kListSection>

        <View style={{ height: safeAreaInsets.bottom }} />

      </ScrollView>
    </ScreenContainer>
  )
}

/// The templates an operator can change for [option]: not the file name when the program requires
/// its own, nor an ADIF field the program's file leaves out.
function editableFor(option, editableSettings) {
  return editableSettings.filter(setting => {
    if (setting.key === 'nameTemplate' && option.nameTemplateRequired) return false
    if (setting.field && option.onlyADIFFields && !option.onlyADIFFields.includes(setting.field)) return false
    return true
  })
}

function OneExportSetting({ setting, settings, styles, sampleData, dispatch, exportType }) {
  const example = useMemo(() => {
    return runTemplateForOperation(exportType?.settings?.[setting.key] || setting.default, { settings, ...sampleData })
  }, [exportType, sampleData, setting.default, setting.key, settings])

  const isDefault = useMemo(() => {
    return setting.default === exportType?.settings?.[setting.key] || exportType?.settings?.[setting.key] === null
  }, [exportType, setting.default, setting.key])

  return (
    <View key={setting.key} style={{ marginLeft: styles.oneSpace * 1, marginBottom: styles.oneSpace * 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>

        <H2kEnhancedTextInput
          style={{ flex: 1, fontWeight: isDefault ? 'regular' : 'bold' }}
          label={setting.label}
          keyboard="code"
          value={exportType?.settings?.customTemplates === false ? '' : exportType?.settings?.[setting.key] ?? setting.default ?? ''}
          placeholder={setting.default}
          disabled={exportType?.settings?.customTemplates === false}
          onChangeText={(value) => dispatch(setExportSettings({ key: exportType.key, [setting.key]: value }))}
        />

        <IconButton icon="backspace-outline" onPress={() => dispatch(setExportSettings({ key: exportType.key, [setting.key]: null }))} />
      </View>
      <Text style={{ marginTop: styles.oneSpace, fontSize: styles.smallerFontSize, marginHorizontal: styles.oneSpace * 1 }}>
        {example}
      </Text>
    </View>
  )
}

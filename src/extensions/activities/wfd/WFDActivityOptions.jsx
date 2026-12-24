// Copyright ©️ 2024-2025 Sebastian Delmont <sd@ham2k.com>
// SPDX-License-Identifier: MPL-2.0

import React, { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Text } from 'react-native-paper'

import { findRef, replaceRef } from '@ham2k/lib-qson-tools'

import { H2kListItem, H2kListRow, H2kListSection, H2kMarkdown, H2kEnhancedTextInput } from '../../../ui'

import { Info } from './WFDExtension'
import { eventYear, objectivesFor, objectiveTotals, updatesForObjective } from './WFDObjectives'

export function WFDActivityOptions({ styles, operation, settings, refs: allRefs, setRefs }) {
  const { t } = useTranslation()

  const activityRef = useMemo(() => findRef(allRefs, Info.key) ?? {}, [allRefs])

  const year = useMemo(() => eventYear(operation), [operation])

  const objectiveLabels = useMemo(() => {
    return {
      objAltPower: year <= 2026
        ? {
            title: t('extensions.wfd.objectiveName.altPower', 'Alternative Power'),
            description: t('extensions.wfd.objectiveDescription.altPower', 'Operate 100% on alternative power, such as batteries, solar, wind, etc.')
          }
        : {
            title: t('extensions.wfd.objectiveName.stationAltPower', 'Station on Alternative Power'),
            description: t('extensions.wfd.objectiveDescription.stationAltPower', 'Run all your station equipment on alternative power for the whole event, laptops and accessories included.')
          },
      objFullAltPower: {
        title: t('extensions.wfd.objectiveName.fullAltPower', '100% Alternative Power'),
        description: t('extensions.wfd.objectiveDescription.fullAltPower', 'Run everything on alternative power for the whole event: station, lights, heating and appliances. Earns the station objective too.')
      },
      objAwayFromHome: {
        title: t('extensions.wfd.objectiveName.awayFromHome', 'Operate Away From Home'),
        description: t('extensions.wfd.objectiveDescription.awayFromHome', 'Set up your field station more than ½ mile away from home.')
      },
      objMultipleAntennas: {
        title: t('extensions.wfd.objectiveName.multipleAntennas', 'Multiple Antennas'),
        description: t('extensions.wfd.objectiveDescription.multipleAntennas', 'Deploy at least two antennas that were not already installed, and make at least one contact on each.')
      },
      objSSTVImage: {
        title: t('extensions.wfd.objectiveName.sstvImage', 'WFD SSTV Image'),
        description: t('extensions.wfd.objectiveDescription.sstvImage', 'Send AND receive the official WFD SSTV image in a contact, and log it.')
      },
      objCrossBandRepeater: {
        title: t('extensions.wfd.objectiveName.crossBandRepeater', 'Cross-band Repeater'),
        description: t('extensions.wfd.objectiveDescription.crossBandRepeater', 'Set up a cross-band repeater and make at least three contacts through it. Do not log these contacts.')
      },
      objFMSatelliteContact: {
        title: t('extensions.wfd.objectiveName.fmSatelliteContact', 'FM Satellite Contact'),
        description: t('extensions.wfd.objectiveDescription.fmSatelliteContact', 'Make at least 1 FM satellite contact during the operating period.')
      },
      objSSBSatelliteContact: {
        title: t('extensions.wfd.objectiveName.ssbSatelliteContact', 'SSB or CW Satellite Contact'),
        description: t('extensions.wfd.objectiveDescription.ssbSatelliteContact', 'Make at least one contact using SSB or CW.')
      },
      objWinlinkEmails: {
        title: t('extensions.wfd.objectiveName.winlinkEmails', 'Winlink Emails'),
        description: t('extensions.wfd.objectiveDescription.winlinkEmails', 'Send AND receive at least one email from using Winlink over RF.')
      },
      objSpecialBulletin: {
        title: t('extensions.wfd.objectiveName.specialBulletin', 'Special Bulletin'),
        description: t('extensions.wfd.objectiveDescription.specialBulletin', 'Accurately copy the WFD Special Bulletin message and submit your copy with your log submission.')
      },
      objSixBands: {
        title: t('extensions.wfd.objectiveName.sixBands', 'Six Bands'),
        description: t('extensions.wfd.objectiveDescription.sixBands', 'Make at least three contacts on each of at least six different bands.')
      },
      objTwelveBands: {
        title: t('extensions.wfd.objectiveName.twelveBands', 'Twelve Bands'),
        description: t('extensions.wfd.objectiveDescription.twelveBands', 'Make at least three contacts on each of at least twelve different bands.')
      },
      objMultipleModes: {
        title: t('extensions.wfd.objectiveName.multipleModes', 'Multiple Modes'),
        description: t('extensions.wfd.objectiveDescription.multipleModes', 'Use multiple modes during the operating period.')
      },
      objQRPOperation: {
        title: t('extensions.wfd.objectiveName.qrpOperation', 'QRP Operation'),
        description: t('extensions.wfd.objectiveDescription.qrpOperation', 'Operate on QRP power levels (10W or less on Phone, 5W or less on CW or Digital).')
      },
      objSixContinuousHours: {
        title: t('extensions.wfd.objectiveName.sixContinuousHours', 'Six Continuous Hours'),
        description: t('extensions.wfd.objectiveDescription.sixContinuousHours', 'Operate for at least six continuous hours during the operating period.')
      }
    }
  }, [t, year])

  const handleChange = useCallback((value) => {
    if (value?.class) value.class = value.class.toUpperCase()
    if (value?.location) value.location = value.location.toUpperCase()

    const updatedRef = { ...activityRef, ...value }

    setRefs(replaceRef(allRefs, Info.key, { ...updatedRef, ...objectiveTotals({ ref: updatedRef, year }) }))
  }, [setRefs, allRefs, activityRef, year])

  return (
    <>
      <H2kListSection title={t('extensions.wfd.activityOptions.exchangeInformation', 'Exchange Information')}>
        <H2kListRow>
          <H2kEnhancedTextInput
            style={[styles.input, { marginTop: styles.oneSpace, flex: 1 }]}
            textStyle={styles.text.callsign}
            label={t('extensions.wfd.activityOptions.classLabel', 'Class')}
            uppercase={true}
            noSpaces={true}
            value={activityRef?.class || ''}
            onChangeText={(text) => handleChange({ class: text })}
          />
        </H2kListRow>
        <H2kListRow>
          <H2kEnhancedTextInput
            style={[styles.input, { marginTop: styles.oneSpace, flex: 1 }]}
            textStyle={styles.text.callsign}
            label={t('extensions.wfd.activityOptions.locationLabel', 'Location')}
            uppercase={true}
            noSpaces={true}
            value={activityRef?.location || ''}
            onChangeText={(text) => handleChange({ location: text })}
          />
        </H2kListRow>
        <H2kListRow style={{ marginTop: styles.oneSpace * 4 }}>
          <H2kMarkdown>{t('extensions.wfd.activityOptions.information-md',
            `
  Class for Winter Field Day is, for example \`2M\`:

  - \`1\`, \`2\`, \`3\`… for the number of transmitters.
  - \`H\` for Home Station
  - \`I\` for Indoors
  - \`O\` for Outdoors
  - \`M\` for Mobile or Mobile Stationary

  Location is the ARRL Section, RAC Section, \`MX\` for Mexico, or \`DX\` for anywhere else.

  More info in the **[official rules](https://winterfieldday.org/sop.php)**.
            `)}</H2kMarkdown>
        </H2kListRow>

      </H2kListSection>
      <H2kListSection title={t('extensions.wfd.activityOptions.objectives', 'Objectives: {{count}} achieved, OM ×{{multiplier}}', { count: activityRef.objectiveCount || 0, multiplier: activityRef.objectiveMultiplier })}>
        <H2kListRow>
          <Text style={{ fontSize: styles.smallFontSize, marginHorizontal: styles.oneSpace }}>{t('extensions.wfd.activityOptions.objectivesDescription', 'Remember to also report these objectives when submitting your log!')}</Text>
        </H2kListRow>
        {Object.entries(objectivesFor(year)).map(([key, multiplier]) => (
          <H2kListItem
            key={key}
            title={t('extensions.wfd.activityOptions.objectiveTitle', '{{title}} (OM ×{{multiplier}})', { title: objectiveLabels[key].title, multiplier })}
            description={objectiveLabels[key].description}
            rightSwitchValue={activityRef[key]}
            rightSwitchOnValueChange={(value) => handleChange(updatesForObjective({ key, achieved: value, year }))}
            onPress={() => handleChange(updatesForObjective({ key, achieved: !activityRef[key], year }))}
          />
        ))}
      </H2kListSection>
    </>
  )
}

# POTA Notes

### Links

[Rules](https://docs.pota.app/docs/rules.html)

### Scoring

Resets each UTC day.

10 QSOs in a day counts as an activation.

1 QSO per contact with unique callsign, band, mode and park.

Callsign variations, such as /P and /M, count as unique.

### Logging

Minimum log requirement is call, band and mode. Frequency and signal reports are not needed.

Uses ADIF logs, reading `MY_POTA_REF` and `POTA_REF` as comma-separated lists of parks: one file covers every park of an n-fer, with one record per QSO, including a park-to-park QSO with a station at several parks. `SIG_INFO` and `MY_SIG_INFO` name only the first park.

An export setting, "Old-style ADIF references", writes POTA's file the way the uploader read files before it took lists: a file per park, each naming its own park alone, and a record per hunted park, so a park-to-park QSO with a station at several parks is repeated.

The Florida, Georgia and Texas state-park events count a record per hunted park instead, so their own ADIF files, one per park of the event, repeat a QSO for each park hunted.

---

Copyright ©️ 2024 Sebastian Delmont <sd@ham2k.com>

This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.

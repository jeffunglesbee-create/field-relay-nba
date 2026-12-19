# Cross-date stub cleanup: a dry-run plan (nothing written)

- plan: 235 stubs planned of 235 cross-date stubs in the census (0 had no single twin)
- coverage: 728 MLS stubs and 339 twins read by the census; 432 of 432 pair rows read back whole; references read for 235 stub ids in briefs, odds_history, game_thread_notes, change_log (rows naming a stub: briefs 0, odds_history 32, game_thread_notes 0, change_log 330)
- by action: DELETE 169 | HOLD 62 | FILL-THEN-DELETE 4
-    169  DELETE: the stub holds nothing the twin lacks and nothing points at it
-     29  HOLD: pointed at by odds_history N
-     29  HOLD: postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited)
-      4  HOLD: the twin has no start_time, so the UTC-day test cannot confirm the match
-      4  FILL-THEN-DELETE: the stub holds opening_odds that the twin leaves empty
- relation -> action: after-utc -> DELETE 140 | after-untestable -> HOLD 4 | before -> FILL-THEN-DELETE 4 | before -> HOLD 38 | before -> DELETE 29 | after-utc -> HOLD 20
- columns the twin would be filled with first: opening_odds 4
- NOTHING WAS WRITTEN. This is a plan; no write path exists in this script.

| action | stub | twin | stub date | twin date | relation | refs (b/o/g/c) | what |
|---|---|---|---|---|---|---|---|
| DELETE | `2026-07-23-mls-atx-sea` | `FIFA World Cup 2026_2026-07-22_austin_seattle` | 2026-07-23 | 2026-07-22 | after-utc | 0/0/0/1 |  |
| HOLD | `2026-07-23-mls-clt-atl` | `FIFA World Cup 2026_2026-07-22_charlotte_atlanta` | 2026-07-23 | 2026-07-22 | after-untestable | 0/0/0/1 | the twin has no start_time, so the UTC-day test cannot confirm the match |
| DELETE | `2026-07-23-mls-col-sd` | `FIFA World Cup 2026_2026-07-22_colorado_sandiego` | 2026-07-23 | 2026-07-22 | after-utc | 0/0/0/1 |  |
| HOLD | `2026-07-23-mls-hou-dc` | `FIFA World Cup 2026_2026-07-22_houston_dcunited` | 2026-07-23 | 2026-07-22 | after-untestable | 0/0/0/1 | the twin has no start_time, so the UTC-day test cannot confirm the match |
| DELETE | `2026-07-23-mls-la-stl` | `FIFA World Cup 2026_2026-07-22_lagalaxy_stlouis` | 2026-07-23 | 2026-07-22 | after-utc | 0/0/0/1 |  |
| HOLD | `2026-07-23-mls-lafc-rsl` | `FIFA World Cup 2026_2026-07-22_lafc_saltlake` | 2026-07-23 | 2026-07-22 | after-untestable | 0/0/0/1 | the twin has no start_time, so the UTC-day test cannot confirm the match |
| DELETE | `2026-07-23-mls-nsh-mtl` | `FIFA World Cup 2026_2026-07-22_nashville_cfmontral` | 2026-07-23 | 2026-07-22 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-07-23-mls-por-dal` | `FIFA World Cup 2026_2026-07-22_portland_dallas` | 2026-07-23 | 2026-07-22 | after-utc | 0/0/0/1 |  |
| HOLD | `2026-07-23-mls-sj-orl` | `FIFA World Cup 2026_2026-07-22_sanjose_orlando` | 2026-07-23 | 2026-07-22 | after-untestable | 0/0/0/1 | the twin has no start_time, so the UTC-day test cannot confirm the match |
| DELETE | `2026-07-23-mls-skc-min` | `FIFA World Cup 2026_2026-07-22_kansascity_minnesota` | 2026-07-23 | 2026-07-22 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-07-26-mls-hou-atx` | `FIFA World Cup 2026_2026-07-25_houston_austin` | 2026-07-26 | 2026-07-25 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-07-26-mls-lafc-skc` | `FIFA World Cup 2026_2026-07-25_lafc_kansascity` | 2026-07-26 | 2026-07-25 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-07-26-mls-min-van` | `FIFA World Cup 2026_2026-07-25_minnesota_vancouver` | 2026-07-26 | 2026-07-25 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-07-26-mls-orl-nsh` | `FIFA World Cup 2026_2026-07-25_orlando_nashville` | 2026-07-26 | 2026-07-25 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-07-26-mls-por-rsl` | `FIFA World Cup 2026_2026-07-25_portland_saltlake` | 2026-07-26 | 2026-07-25 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-07-26-mls-sd-dal` | `FIFA World Cup 2026_2026-07-25_sandiego_dallas` | 2026-07-26 | 2026-07-25 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-07-26-mls-sj-la` | `FIFA World Cup 2026_2026-07-25_sanjose_lagalaxy` | 2026-07-26 | 2026-07-25 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-07-26-mls-stl-col` | `FIFA World Cup 2026_2026-07-25_stlouis_colorado` | 2026-07-26 | 2026-07-25 | after-utc | 0/0/0/1 |  |
| FILL-THEN-DELETE | `2026-07-31-mls-chi-clt` | `FIFA World Cup 2026_2026-08-01_chicago_charlotte` | 2026-07-31 | 2026-08-01 | before | 0/0/0/2 | fill opening_odds |
| HOLD | `2026-07-31-mls-cin-sj` | `FIFA World Cup 2026_2026-08-01_cincinnati_sanjose` | 2026-07-31 | 2026-08-01 | before | 0/1/0/6 | pointed at by odds_history 1 |
| HOLD | `2026-07-31-mls-col-atx` | `FIFA World Cup 2026_2026-08-01_colorado_austin` | 2026-07-31 | 2026-08-01 | before | 0/1/0/6 | pointed at by odds_history 1 |
| HOLD | `2026-07-31-mls-dc-nsh` | `FIFA World Cup 2026_2026-08-01_dcunited_nashville` | 2026-07-31 | 2026-08-01 | before | 0/1/0/7 | pointed at by odds_history 1 |
| HOLD | `2026-07-31-mls-la-dal` | `FIFA World Cup 2026_2026-08-01_lagalaxy_dallas` | 2026-07-31 | 2026-08-01 | before | 0/1/0/6 | pointed at by odds_history 1 |
| DELETE | `2026-07-31-mls-mia-clb` | `FIFA World Cup 2026_2026-08-01_miami_columbus` | 2026-07-31 | 2026-08-01 | before | 0/0/0/0 |  |
| HOLD | `2026-07-31-mls-min-sd` | `FIFA World Cup 2026_2026-08-01_minnesota_sandiego` | 2026-07-31 | 2026-08-01 | before | 0/1/0/6 | pointed at by odds_history 1 |
| HOLD | `2026-07-31-mls-mtl-ne` | `FIFA World Cup 2026_2026-08-01_cfmontral_newengland` | 2026-07-31 | 2026-08-01 | before | 0/1/0/7 | pointed at by odds_history 1 |
| DELETE | `2026-07-31-mls-phi-atl` | `FIFA World Cup 2026_2026-08-01_philadelphia_atlanta` | 2026-07-31 | 2026-08-01 | before | 0/0/0/3 |  |
| HOLD | `2026-07-31-mls-por-sea` | `FIFA World Cup 2026_2026-08-01_portland_seattle` | 2026-07-31 | 2026-08-01 | before | 0/1/0/6 | pointed at by odds_history 1 |
| FILL-THEN-DELETE | `2026-07-31-mls-rbny-orl` | `FIFA World Cup 2026_2026-08-01_redbullny_orlando` | 2026-07-31 | 2026-08-01 | before | 0/0/0/3 | fill opening_odds |
| FILL-THEN-DELETE | `2026-07-31-mls-skc-hou` | `FIFA World Cup 2026_2026-08-01_kansascity_houston` | 2026-07-31 | 2026-08-01 | before | 0/0/0/2 | fill opening_odds |
| HOLD | `2026-07-31-mls-stl-rsl` | `FIFA World Cup 2026_2026-08-01_stlouis_saltlake` | 2026-07-31 | 2026-08-01 | before | 0/1/0/6 | pointed at by odds_history 1 |
| DELETE | `2026-07-31-mls-van-lafc` | `FIFA World Cup 2026_2026-08-01_vancouver_lafc` | 2026-07-31 | 2026-08-01 | before | 0/0/0/3 |  |
| DELETE | `2026-08-02-mls-chi-clt` | `FIFA World Cup 2026_2026-08-01_chicago_charlotte` | 2026-08-02 | 2026-08-01 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-02-mls-cin-sj` | `FIFA World Cup 2026_2026-08-01_cincinnati_sanjose` | 2026-08-02 | 2026-08-01 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-02-mls-col-atx` | `FIFA World Cup 2026_2026-08-01_colorado_austin` | 2026-08-02 | 2026-08-01 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-02-mls-la-dal` | `FIFA World Cup 2026_2026-08-01_lagalaxy_dallas` | 2026-08-02 | 2026-08-01 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-02-mls-min-sd` | `FIFA World Cup 2026_2026-08-01_minnesota_sandiego` | 2026-08-02 | 2026-08-01 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-02-mls-por-sea` | `FIFA World Cup 2026_2026-08-01_portland_seattle` | 2026-08-02 | 2026-08-01 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-02-mls-skc-hou` | `FIFA World Cup 2026_2026-08-01_kansascity_houston` | 2026-08-02 | 2026-08-01 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-02-mls-stl-rsl` | `FIFA World Cup 2026_2026-08-01_stlouis_saltlake` | 2026-08-02 | 2026-08-01 | after-utc | 0/0/0/1 |  |
| HOLD | `2026-08-15-mls-atx-dal` | `MLS_2026-08-16_austin_dallas` | 2026-08-15 | 2026-08-16 | before | 0/1/0/5 | pointed at by odds_history 1 |
| DELETE | `2026-08-15-mls-chi-por` | `MLS_2026-08-16_chicago_portland` | 2026-08-15 | 2026-08-16 | before | 0/0/0/2 |  |
| DELETE | `2026-08-15-mls-nyc-phi` | `MLS_2026-08-16_nycfc_philadelphia` | 2026-08-15 | 2026-08-16 | before | 0/0/0/2 |  |
| HOLD | `2026-08-15-mls-sea-van` | `MLS_2026-08-16_seattle_vancouver` | 2026-08-15 | 2026-08-16 | before | 0/1/0/5 | pointed at by odds_history 1 |
| DELETE | `2026-08-16-mls-col-skc` | `MLS_2026-08-15_colorado_kansascity` | 2026-08-16 | 2026-08-15 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-16-mls-hou-la` | `MLS_2026-08-15_houston_lagalaxy` | 2026-08-16 | 2026-08-15 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-16-mls-lafc-sd` | `MLS_2026-08-15_lafc_sandiego` | 2026-08-16 | 2026-08-15 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-16-mls-nsh-mia` | `MLS_2026-08-15_nashville_miami` | 2026-08-16 | 2026-08-15 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-16-mls-rsl-min` | `MLS_2026-08-15_saltlake_minnesota` | 2026-08-16 | 2026-08-15 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-16-mls-sj-stl` | `MLS_2026-08-15_sanjose_stlouis` | 2026-08-16 | 2026-08-15 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-17-mls-atx-dal` | `MLS_2026-08-16_austin_dallas` | 2026-08-17 | 2026-08-16 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-17-mls-sea-van` | `MLS_2026-08-16_seattle_vancouver` | 2026-08-17 | 2026-08-16 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-20-mls-col-lafc` | `MLS_2026-08-19_colorado_lafc` | 2026-08-20 | 2026-08-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-20-mls-la-sj` | `MLS_2026-08-19_lagalaxy_sanjose` | 2026-08-20 | 2026-08-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-20-mls-min-atl` | `MLS_2026-08-19_minnesota_atlanta` | 2026-08-20 | 2026-08-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-20-mls-por-sd` | `MLS_2026-08-19_portland_sandiego` | 2026-08-20 | 2026-08-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-20-mls-rsl-dal` | `MLS_2026-08-19_saltlake_dallas` | 2026-08-20 | 2026-08-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-20-mls-sea-atx` | `MLS_2026-08-19_seattle_austin` | 2026-08-20 | 2026-08-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-20-mls-skc-stl` | `MLS_2026-08-19_kansascity_stlouis` | 2026-08-20 | 2026-08-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-20-mls-van-hou` | `MLS_2026-08-19_vancouver_houston` | 2026-08-20 | 2026-08-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-22-mls-atl-skc` | `MLS_2026-08-23_atlanta_kansascity` | 2026-08-22 | 2026-08-23 | before | 0/0/0/2 |  |
| DELETE | `2026-08-22-mls-ne-nyc` | `MLS_2026-08-23_newengland_nycfc` | 2026-08-22 | 2026-08-23 | before | 0/0/0/2 |  |
| DELETE | `2026-08-23-mls-atx-phi` | `MLS_2026-08-22_austin_philadelphia` | 2026-08-23 | 2026-08-22 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-23-mls-lafc-por` | `MLS_2026-08-22_lafc_portland` | 2026-08-23 | 2026-08-22 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-23-mls-nsh-clb` | `MLS_2026-08-22_nashville_columbus` | 2026-08-23 | 2026-08-22 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-23-mls-sd-col` | `MLS_2026-08-22_sandiego_colorado` | 2026-08-23 | 2026-08-22 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-23-mls-sj-min` | `MLS_2026-08-22_sanjose_minnesota` | 2026-08-23 | 2026-08-22 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-23-mls-stl-hou` | `MLS_2026-08-22_stlouis_houston` | 2026-08-23 | 2026-08-22 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-23-mls-van-dal` | `MLS_2026-08-22_vancouver_dallas` | 2026-08-23 | 2026-08-22 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-29-mls-clb-ne` | `MLS_2026-08-30_columbus_newengland` | 2026-08-29 | 2026-08-30 | before | 0/0/0/1 |  |
| HOLD | `2026-08-29-mls-stl-dal` | `MLS_2026-08-30_stlouis_dallas` | 2026-08-29 | 2026-08-30 | before | 0/1/0/3 | pointed at by odds_history 1 |
| DELETE | `2026-08-30-mls-col-rsl` | `MLS_2026-08-29_colorado_saltlake` | 2026-08-30 | 2026-08-29 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-30-mls-hou-sj` | `MLS_2026-08-29_houston_sanjose` | 2026-08-30 | 2026-08-29 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-30-mls-min-orl` | `MLS_2026-08-29_minnesota_orlando` | 2026-08-30 | 2026-08-29 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-30-mls-nsh-cin` | `MLS_2026-08-29_nashville_cincinnati` | 2026-08-30 | 2026-08-29 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-30-mls-por-atx` | `MLS_2026-08-29_portland_austin` | 2026-08-30 | 2026-08-29 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-30-mls-sd-la` | `MLS_2026-08-29_sandiego_lagalaxy` | 2026-08-30 | 2026-08-29 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-08-30-mls-skc-van` | `MLS_2026-08-29_kansascity_vancouver` | 2026-08-30 | 2026-08-29 | after-utc | 0/0/0/1 |  |
| HOLD | `2026-09-04-mls-atx-sj` | `MLS_2026-09-05_e761778` | 2026-09-04 | 2026-09-05 | before | 0/1/0/2 | pointed at by odds_history 1 |
| HOLD | `2026-09-04-mls-cin-dc` | `MLS_2026-09-05_e761773` | 2026-09-04 | 2026-09-05 | before | 0/1/0/2 | pointed at by odds_history 1 |
| DELETE | `2026-09-04-mls-clb-col` | `MLS_2026-09-05_e761775` | 2026-09-04 | 2026-09-05 | before | 0/0/0/1 |  |
| DELETE | `2026-09-04-mls-clt-hou` | `MLS_2026-09-05_e761774` | 2026-09-04 | 2026-09-05 | before | 0/0/0/2 |  |
| HOLD | `2026-09-04-mls-dal-skc` | `MLS_2026-09-05_e761779` | 2026-09-04 | 2026-09-05 | before | 0/1/0/2 | pointed at by odds_history 1 |
| HOLD | `2026-09-04-mls-la-ne` | `MLS_2026-09-05_e761782` | 2026-09-04 | 2026-09-05 | before | 0/1/0/2 | pointed at by odds_history 1 |
| DELETE | `2026-09-04-mls-mia-atl` | `MLS_2026-09-05_e761777` | 2026-09-04 | 2026-09-05 | before | 0/0/0/1 |  |
| DELETE | `2026-09-04-mls-orl-sd` | `MLS_2026-09-05_e761771` | 2026-09-04 | 2026-09-05 | before | 0/0/0/2 |  |
| HOLD | `2026-09-04-mls-phi-mtl` | `MLS_2026-09-05_e761772` | 2026-09-04 | 2026-09-05 | before | 0/1/0/3 | pointed at by odds_history 1 |
| HOLD | `2026-09-04-mls-por-min` | `MLS_2026-09-05_e761783` | 2026-09-04 | 2026-09-05 | before | 0/1/0/2 | pointed at by odds_history 1 |
| DELETE | `2026-09-04-mls-rsl-lafc` | `MLS_2026-09-05_e761781` | 2026-09-04 | 2026-09-05 | before | 0/0/0/1 |  |
| FILL-THEN-DELETE | `2026-09-04-mls-sea-rbny` | `MLS_2026-09-05_e761780` | 2026-09-04 | 2026-09-05 | before | 0/0/0/1 | fill opening_odds |
| DELETE | `2026-09-04-mls-tor-chi` | `MLS_2026-09-05_e761776` | 2026-09-04 | 2026-09-05 | before | 0/0/0/2 |  |
| HOLD | `2026-09-04-mls-van-stl` | `MLS_2026-09-05_e761784` | 2026-09-04 | 2026-09-05 | before | 0/1/0/2 | pointed at by odds_history 1 |
| DELETE | `2026-09-06-mls-atx-sj` | `MLS_2026-09-05_e761778` | 2026-09-06 | 2026-09-05 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-06-mls-dal-skc` | `MLS_2026-09-05_e761779` | 2026-09-06 | 2026-09-05 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-06-mls-la-ne` | `MLS_2026-09-05_e761782` | 2026-09-06 | 2026-09-05 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-06-mls-mia-atl` | `MLS_2026-09-05_e761777` | 2026-09-06 | 2026-09-05 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-06-mls-por-min` | `MLS_2026-09-05_e761783` | 2026-09-06 | 2026-09-05 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-06-mls-rsl-lafc` | `MLS_2026-09-05_e761781` | 2026-09-06 | 2026-09-05 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-06-mls-sea-rbny` | `MLS_2026-09-05_e761780` | 2026-09-06 | 2026-09-05 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-06-mls-van-stl` | `MLS_2026-09-05_e761784` | 2026-09-06 | 2026-09-05 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-10-mls-atx-col` | `MLS_2026-09-09_e761794` | 2026-09-10 | 2026-09-09 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-10-mls-chi-mia` | `MLS_2026-09-09_e761792` | 2026-09-10 | 2026-09-09 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-10-mls-hou-rsl` | `MLS_2026-09-09_e761791` | 2026-09-10 | 2026-09-09 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-10-mls-lafc-rbny` | `MLS_2026-09-09_e761795` | 2026-09-10 | 2026-09-09 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-10-mls-min-dal` | `MLS_2026-09-09_e761793` | 2026-09-10 | 2026-09-09 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-10-mls-nyc-ne` | `MLS_2026-09-09_e761788` | 2026-09-10 | 2026-09-09 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-10-mls-por-stl` | `MLS_2026-09-09_e761796` | 2026-09-10 | 2026-09-09 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-10-mls-sd-sj` | `MLS_2026-09-09_e761797` | 2026-09-10 | 2026-09-09 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-10-mls-van-la` | `MLS_2026-09-09_e761799` | 2026-09-10 | 2026-09-09 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-12-mls-chi-ne` | `MLS_2026-09-13_e761812` | 2026-09-12 | 2026-09-13 | before | 0/0/0/2 |  |
| HOLD | `2026-09-12-mls-sd-phi` | `MLS_2026-09-13_e761814` | 2026-09-12 | 2026-09-13 | before | 0/1/0/2 | pointed at by odds_history 1 |
| HOLD | `2026-09-12-mls-van-atx` | `MLS_2026-09-13_e761813` | 2026-09-12 | 2026-09-13 | before | 0/1/0/3 | pointed at by odds_history 1 |
| DELETE | `2026-09-13-mls-col-mtl` | `MLS_2026-09-12_e761808` | 2026-09-13 | 2026-09-12 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-13-mls-dal-por` | `MLS_2026-09-12_e761805` | 2026-09-13 | 2026-09-12 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-13-mls-la-sea` | `MLS_2026-09-12_e761811` | 2026-09-13 | 2026-09-12 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-13-mls-rsl-nyc` | `MLS_2026-09-12_e761809` | 2026-09-13 | 2026-09-12 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-13-mls-sj-hou` | `MLS_2026-09-12_e761810` | 2026-09-13 | 2026-09-12 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-13-mls-skc-lafc` | `MLS_2026-09-12_e761806` | 2026-09-13 | 2026-09-12 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-13-mls-stl-min` | `MLS_2026-09-12_e761807` | 2026-09-13 | 2026-09-12 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-14-mls-sd-phi` | `MLS_2026-09-13_e761814` | 2026-09-14 | 2026-09-13 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-18-mls-col-sea` | `MLS_2026-09-19_e761826` | 2026-09-18 | 2026-09-19 | before | 0/0/0/1 |  |
| DELETE | `2026-09-18-mls-dal-atx` | `MLS_2026-09-19_e761822` | 2026-09-18 | 2026-09-19 | before | 0/0/0/1 |  |
| HOLD | `2026-09-18-mls-dc-clt` | `MLS_2026-09-19_e761819` | 2026-09-18 | 2026-09-19 | before | 0/1/0/3 | pointed at by odds_history 1 |
| DELETE | `2026-09-18-mls-hou-cin` | `MLS_2026-09-19_e761820` | 2026-09-18 | 2026-09-19 | before | 0/0/0/1 |  |
| DELETE | `2026-09-18-mls-min-la` | `MLS_2026-09-19_e761821` | 2026-09-18 | 2026-09-19 | before | 0/0/0/1 |  |
| HOLD | `2026-09-18-mls-mtl-clb` | `MLS_2026-09-19_e761818` | 2026-09-18 | 2026-09-19 | before | 0/1/0/3 | pointed at by odds_history 1 |
| HOLD | `2026-09-18-mls-ne-orl` | `MLS_2026-09-19_e761816` | 2026-09-18 | 2026-09-19 | before | 0/1/0/3 | pointed at by odds_history 1 |
| DELETE | `2026-09-18-mls-nsh-chi` | `MLS_2026-09-19_e761827` | 2026-09-18 | 2026-09-19 | before | 0/0/0/1 |  |
| DELETE | `2026-09-18-mls-por-atl` | `MLS_2026-09-19_e761828` | 2026-09-18 | 2026-09-19 | before | 0/0/0/1 |  |
| DELETE | `2026-09-18-mls-rsl-van` | `MLS_2026-09-19_e761825` | 2026-09-18 | 2026-09-19 | before | 0/0/0/1 |  |
| HOLD | `2026-09-18-mls-sj-lafc` | `MLS_2026-09-19_e761817` | 2026-09-18 | 2026-09-19 | before | 0/1/0/3 | pointed at by odds_history 1 |
| DELETE | `2026-09-18-mls-skc-phi` | `MLS_2026-09-19_e761823` | 2026-09-18 | 2026-09-19 | before | 0/0/0/1 |  |
| DELETE | `2026-09-18-mls-stl-tor` | `MLS_2026-09-19_e761824` | 2026-09-18 | 2026-09-19 | before | 0/0/0/1 |  |
| DELETE | `2026-09-20-mls-col-sea` | `MLS_2026-09-19_e761826` | 2026-09-20 | 2026-09-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-20-mls-dal-atx` | `MLS_2026-09-19_e761822` | 2026-09-20 | 2026-09-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-20-mls-hou-cin` | `MLS_2026-09-19_e761820` | 2026-09-20 | 2026-09-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-20-mls-min-la` | `MLS_2026-09-19_e761821` | 2026-09-20 | 2026-09-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-20-mls-nsh-chi` | `MLS_2026-09-19_e761827` | 2026-09-20 | 2026-09-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-20-mls-por-atl` | `MLS_2026-09-19_e761828` | 2026-09-20 | 2026-09-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-20-mls-rsl-van` | `MLS_2026-09-19_e761825` | 2026-09-20 | 2026-09-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-20-mls-skc-phi` | `MLS_2026-09-19_e761823` | 2026-09-20 | 2026-09-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-20-mls-stl-tor` | `MLS_2026-09-19_e761824` | 2026-09-20 | 2026-09-19 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-24-mls-sea-rsl` | `MLS_2026-09-23_e761543` | 2026-09-24 | 2026-09-23 | after-utc | 0/0/0/1 |  |
| HOLD | `2026-09-26-mls-clb-mia` | `MLS_2026-09-27_e761844` | 2026-09-26 | 2026-09-27 | before | 0/1/0/3 | pointed at by odds_history 1 |
| DELETE | `2026-09-27-mls-atx-sd` | `MLS_2026-09-26_e761839` | 2026-09-27 | 2026-09-26 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-27-mls-dal-lafc` | `MLS_2026-09-26_e761835` | 2026-09-27 | 2026-09-26 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-27-mls-hou-skc` | `MLS_2026-09-26_e761836` | 2026-09-27 | 2026-09-26 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-27-mls-la-col` | `MLS_2026-09-26_e761841` | 2026-09-27 | 2026-09-26 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-27-mls-nsh-tor` | `MLS_2026-09-26_e761838` | 2026-09-27 | 2026-09-26 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-27-mls-rsl-ne` | `MLS_2026-09-26_e761840` | 2026-09-27 | 2026-09-26 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-27-mls-sea-min` | `MLS_2026-09-26_e761837` | 2026-09-27 | 2026-09-26 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-27-mls-sj-por` | `MLS_2026-09-26_e761843` | 2026-09-27 | 2026-09-26 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-09-27-mls-van-dc` | `MLS_2026-09-26_e761842` | 2026-09-27 | 2026-09-26 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-02-mls-sea-skc` | `MLS_2026-10-01_e761798` | 2026-10-02 | 2026-10-01 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-07-mls-chi-van` | `MLS_2026-10-06_e761660` | 2026-10-07 | 2026-10-06 | after-utc | 0/0/0/1 |  |
| HOLD | `2026-10-10-mls-stl-la` | `MLS_2026-10-11_e761859` | 2026-10-10 | 2026-10-11 | before | 0/1/0/3 | pointed at by odds_history 1 |
| DELETE | `2026-10-11-mls-atx-nsh` | `MLS_2026-10-10_e761856` | 2026-10-11 | 2026-10-10 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-11-mls-col-sj` | `MLS_2026-10-10_e761857` | 2026-10-11 | 2026-10-10 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-11-mls-lafc-van` | `MLS_2026-10-10_e761858` | 2026-10-11 | 2026-10-10 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-11-mls-min-hou` | `MLS_2026-10-10_e761854` | 2026-10-11 | 2026-10-10 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-11-mls-skc-por` | `MLS_2026-10-10_e761855` | 2026-10-11 | 2026-10-10 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-15-mls-chi-phi` | `MLS_2026-10-14_e761869` | 2026-10-15 | 2026-10-14 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-15-mls-col-min` | `MLS_2026-10-14_e761871` | 2026-10-15 | 2026-10-14 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-15-mls-dal-sea` | `MLS_2026-10-14_e761867` | 2026-10-15 | 2026-10-14 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-15-mls-la-por` | `MLS_2026-10-14_e761874` | 2026-10-15 | 2026-10-14 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-15-mls-lafc-atx` | `MLS_2026-10-14_e761873` | 2026-10-15 | 2026-10-14 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-15-mls-nsh-skc` | `MLS_2026-10-14_e761866` | 2026-10-15 | 2026-10-14 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-15-mls-rsl-sj` | `MLS_2026-10-14_e761870` | 2026-10-15 | 2026-10-14 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-15-mls-sd-hou` | `MLS_2026-10-14_e761872` | 2026-10-15 | 2026-10-14 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-15-mls-stl-van` | `MLS_2026-10-14_e761868` | 2026-10-15 | 2026-10-14 | after-utc | 0/0/0/1 |  |
| HOLD | `2026-10-17-mls-cin-clb` | `MLS_2026-10-18_e761889` | 2026-10-17 | 2026-10-18 | before | 0/1/0/3 | pointed at by odds_history 1 |
| DELETE | `2026-10-18-mls-atx-van` | `MLS_2026-10-17_e761882` | 2026-10-18 | 2026-10-17 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-18-mls-hou-dal` | `MLS_2026-10-17_e761883` | 2026-10-18 | 2026-10-17 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-18-mls-la-sd` | `MLS_2026-10-17_e761887` | 2026-10-18 | 2026-10-17 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-18-mls-por-col` | `MLS_2026-10-17_e761888` | 2026-10-18 | 2026-10-17 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-18-mls-sea-mtl` | `MLS_2026-10-17_e761885` | 2026-10-18 | 2026-10-17 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-18-mls-sj-nsh` | `MLS_2026-10-17_e761886` | 2026-10-18 | 2026-10-17 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-18-mls-skc-rsl` | `MLS_2026-10-17_e761884` | 2026-10-18 | 2026-10-17 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-24-mls-lafc-la` | `MLS_2026-10-25_e761904` | 2026-10-24 | 2026-10-25 | before | 0/0/0/1 |  |
| DELETE | `2026-10-25-mls-col-van` | `MLS_2026-10-24_e761897` | 2026-10-25 | 2026-10-24 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-25-mls-dal-sj` | `MLS_2026-10-24_e761900` | 2026-10-25 | 2026-10-24 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-25-mls-hou-min` | `MLS_2026-10-24_e761896` | 2026-10-25 | 2026-10-24 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-25-mls-por-clt` | `MLS_2026-10-24_e761902` | 2026-10-25 | 2026-10-24 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-25-mls-rsl-stl` | `MLS_2026-10-24_e761898` | 2026-10-25 | 2026-10-24 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-25-mls-sd-sea` | `MLS_2026-10-24_e761901` | 2026-10-25 | 2026-10-24 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-25-mls-skc-atx` | `MLS_2026-10-24_e761899` | 2026-10-25 | 2026-10-24 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-26-mls-lafc-la` | `MLS_2026-10-25_e761904` | 2026-10-26 | 2026-10-25 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-29-mls-atx-rsl` | `MLS_2026-10-28_e761910` | 2026-10-29 | 2026-10-28 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-29-mls-chi-orl` | `MLS_2026-10-28_e761911` | 2026-10-29 | 2026-10-28 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-29-mls-dal-clb` | `MLS_2026-10-28_e761912` | 2026-10-29 | 2026-10-28 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-29-mls-min-skc` | `MLS_2026-10-28_e761913` | 2026-10-29 | 2026-10-28 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-29-mls-nsh-phi` | `MLS_2026-10-28_e761914` | 2026-10-29 | 2026-10-28 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-29-mls-sea-hou` | `MLS_2026-10-28_e761916` | 2026-10-29 | 2026-10-28 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-29-mls-sj-col` | `MLS_2026-10-28_e761917` | 2026-10-29 | 2026-10-28 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-29-mls-stl-por` | `MLS_2026-10-28_e761915` | 2026-10-29 | 2026-10-28 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-10-29-mls-van-sd` | `MLS_2026-10-28_e761918` | 2026-10-29 | 2026-10-28 | after-utc | 0/0/0/1 |  |
| HOLD | `2026-10-31-mls-atl-tor` | `MLS_2026-11-01_e761931` | 2026-10-31 | 2026-11-01 | before | 0/1/0/3 | pointed at by odds_history 1 |
| DELETE | `2026-10-31-mls-lafc-min` | `MLS_2026-11-01_e761921` | 2026-10-31 | 2026-11-01 | before | 0/0/0/1 |  |
| DELETE | `2026-10-31-mls-ne-mia` | `MLS_2026-11-01_e761932` | 2026-10-31 | 2026-11-01 | before | 0/0/0/1 |  |
| DELETE | `2026-10-31-mls-nsh-rbny` | `MLS_2026-11-01_e761920` | 2026-10-31 | 2026-11-01 | before | 0/0/0/2 |  |
| DELETE | `2026-10-31-mls-por-hou` | `MLS_2026-11-01_e761933` | 2026-10-31 | 2026-11-01 | before | 0/0/0/1 |  |
| HOLD | `2026-10-31-mls-van-sea` | `MLS_2026-11-01_e761927` | 2026-10-31 | 2026-11-01 | before | 0/1/0/3 | pointed at by odds_history 1 |
| DELETE | `2026-11-01-mls-col-chi` | `MLS_2026-10-31_e761923` | 2026-11-01 | 2026-10-31 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-11-02-mls-lafc-min` | `MLS_2026-11-01_e761921` | 2026-11-02 | 2026-11-01 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-11-02-mls-ne-mia` | `MLS_2026-11-01_e761932` | 2026-11-02 | 2026-11-01 | after-utc | 0/0/0/1 |  |
| DELETE | `2026-11-02-mls-por-hou` | `MLS_2026-11-01_e761933` | 2026-11-02 | 2026-11-01 | after-utc | 0/0/0/1 |  |
| HOLD | `MLS_MLS-COM-000002_R16-04_roundonebestof3series_2026-11-20` | `MLS_2026-11-21_e401933732` | 2026-11-20 | 2026-11-21 | before | 0/1/0/3 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-07_roundonebestof3series_2026-11-20` | `MLS_2026-11-21_e401933733` | 2026-11-20 | 2026-11-21 | before | 0/1/0/3 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-08_roundonebestof3series_2026-11-20` | `MLS_2026-11-21_e401933739` | 2026-11-20 | 2026-11-21 | before | 0/1/0/3 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_WC-01_wildcardmatches_2026-11-20` | `MLS_2026-11-19_e401933555` | 2026-11-20 | 2026-11-19 | after-utc | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_WC-09_wildcardmatches_2026-11-20` | `MLS_2026-11-19_e401933535` | 2026-11-20 | 2026-11-19 | after-utc | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-01_roundonebestof3series_2026-11-23` | `MLS_2026-11-22_e401933729` | 2026-11-23 | 2026-11-22 | after-utc | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-03_roundonebestof3series_2026-11-24` | `MLS_2026-11-23_e401933728` | 2026-11-24 | 2026-11-23 | after-utc | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-02_roundonebestof3series_2026-11-25` | `MLS_2026-11-24_e401933738` | 2026-11-25 | 2026-11-24 | after-utc | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-01_roundonebestof3series_2026-11-28` | `MLS_2026-11-27_e401933725` | 2026-11-28 | 2026-11-27 | after-utc | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-08_roundonebestof3series_2026-11-28` | `MLS_2026-11-27_e401933727` | 2026-11-28 | 2026-11-27 | after-utc | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-03_roundonebestof3series_2026-11-29` | `MLS_2026-11-28_e401933726` | 2026-11-29 | 2026-11-28 | after-utc | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-04_roundonebestof3series_2026-11-29` | `MLS_2026-11-28_e401933721` | 2026-11-29 | 2026-11-28 | after-utc | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-02_roundonebestof3series_2026-12-01` | `MLS_2026-12-02_e401933715` | 2026-12-01 | 2026-12-02 | before | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-03_roundonebestof3series_2026-12-01` | `MLS_2026-12-02_e401933735` | 2026-12-01 | 2026-12-02 | before | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-04_roundonebestof3series_2026-12-01` | `MLS_2026-12-02_e401933716` | 2026-12-01 | 2026-12-02 | before | 0/0/0/0 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-06_roundonebestof3series_2026-12-01` | `MLS_2026-12-02_e401933718` | 2026-12-01 | 2026-12-02 | before | 0/0/0/0 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-07_roundonebestof3series_2026-12-01` | `MLS_2026-12-02_e401933719` | 2026-12-01 | 2026-12-02 | before | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-08_roundonebestof3series_2026-12-01` | `MLS_2026-12-02_e401933720` | 2026-12-01 | 2026-12-02 | before | 0/0/0/0 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-01_roundonebestof3series_2026-12-03` | `MLS_2026-12-02_e401933717` | 2026-12-03 | 2026-12-02 | after-utc | 0/0/0/0 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-02_roundonebestof3series_2026-12-03` | `MLS_2026-12-02_e401933715` | 2026-12-03 | 2026-12-02 | after-utc | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-03_roundonebestof3series_2026-12-03` | `MLS_2026-12-02_e401933735` | 2026-12-03 | 2026-12-02 | after-utc | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-04_roundonebestof3series_2026-12-03` | `MLS_2026-12-02_e401933716` | 2026-12-03 | 2026-12-02 | after-utc | 0/0/0/0 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-05_roundonebestof3series_2026-12-03` | `MLS_2026-12-02_e401933736` | 2026-12-03 | 2026-12-02 | after-utc | 0/0/0/0 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-06_roundonebestof3series_2026-12-03` | `MLS_2026-12-02_e401933718` | 2026-12-03 | 2026-12-02 | after-utc | 0/0/0/0 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-07_roundonebestof3series_2026-12-03` | `MLS_2026-12-02_e401933719` | 2026-12-03 | 2026-12-02 | after-utc | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_R16-08_roundonebestof3series_2026-12-03` | `MLS_2026-12-02_e401933720` | 2026-12-03 | 2026-12-02 | after-utc | 0/0/0/0 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_QF-04_conferencesemifinals_2026-12-06` | `MLS_2026-12-05_e401937601` | 2026-12-06 | 2026-12-05 | after-utc | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_SF-01_conferencefinals_2026-12-13` | `MLS_2026-12-12_e401938810` | 2026-12-13 | 2026-12-12 | after-utc | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |
| HOLD | `MLS_MLS-COM-000002_F-01_mlscuppresentedbyaudi_2026-12-19` | `MLS_2026-12-18_e401938809` | 2026-12-19 | 2026-12-18 | after-utc | 0/0/0/1 | postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited) |

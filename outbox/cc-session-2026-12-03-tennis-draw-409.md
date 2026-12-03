# Session 2026-12-03: tennis draw 409 behind a Live now link (filing only)

Filed `docs/CC-CMD-2026-12-03-tennis-draw-409-live-link.md`. No relay code changed. Source of the finding: field-tonight `tonight-deployed-probe` manifest (efd9fed): `drawLive.tid` 216, panel head "The draw did not load. 409". Verified: draw 216 -> 409, draw 77 -> 200 (probe_relay_route, 2026-12-03). Not verified: which kind of tournament 216 is, whether a date gap separates its two events. The CC-CMD lists the command for each. Reason for stopping at filing: the relay-side split rests on a premise (a date gap) that has not been measured, and the relay's refusal is documented as correct.

## Update: the premise was measured and refuted
Tournament 216 is one event (WTA 125k Quito), five consecutive match days, no idle day. The 409 comes from a vendor duplicate fixture (62207 scheduled / 62220 finished, same pairing under two player records), not from two events. The date-gap split is withdrawn; the CC-CMD carries the revised fix and the one command to run first (the draw route over the 794-tournament census).

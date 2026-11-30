# RESEARCH — the language kill switch

*2026-11-29, round 4 of the record-read-stalls folder. Round 1 (`RESEARCH-2026-11-29-record-read-stalls.md`) named the language view the heaviest member of the stalls. This round verifies that impact from the record itself, names the two seams the language module crosses (write per turn, read per request), and designs a kill switch on both. Every number below ran on this machine on 2026-11-29 against the two records round 1 studied.*

## 1. Summary

The language module has two faces and two costs. The write face — the `language` producer — profiles every text of every turn and writes `LanguageProfile`/`LanguageDrift` frames to the record; it runs once per turn and costs seconds, not minutes. The read face — `language_view` — re-profiles every text of the whole record on every `/language` request; it is the stall. A kill switch must cut both, or "off" means only one of the two costs stopped.

The impact is verified. Measured on the records themselves, re-profiling the whole record through `language_lines` takes **234.79 s** on the installed session (10,777 frames, 369 MB on disk) and **109.90 s** on the dev session (18,247 frames, 176 MB). The record read beside it costs ~1.3 s with blob redemption and ~0.3–0.7 s without. The stall is profiling, not reading — round 1's finding, reproduced.

## 2. The verified numbers

| Record | frames | read, resolve=True | read, resolve=False | `language_lines` profile | lines |
| --- | --- | --- | --- | --- | --- |
| installed `s_5c3366c2…` (369 MB) | 10,777 | 1.27 s | 0.31 s | 234.79 s | 1,071 |
| dev `s_71722d3e…` (176 MB) | 18,247 | 1.30 s | 0.70 s | 109.90 s | 612 |

Round 1 measured 176.59 s and 26.7 s on the same two records. The numbers moved because the records grew (345→369 MB, 45→176 MB) and because round 1's measurement stopped at the view; this one ran `language_lines` to completion. Same shape: profiling dominates, redemption is a rounding error next to it.

## 3. The two seams

### 3.1 The write face — the `language` producer

`SessionConfig.language: bool = False` (`../substrate/src/substrate/topologies/session/config.py:76`). `server.py:1029` passes `language=True` to every session topology. When the flag is true, `session/__init__.py:1631` builds the `language` producer and `:1797` registers its two triggers — `T_LANGUAGE_ON_REPLY` starts the measurement after the final reply, and `T_RETURN_ON_LANGUAGE` returns the turn when it completes. When the flag is false, `:1828` registers `T_RETURN_ON_REPLY` instead, the non-measuring return path. The topology already branches on the flag; both paths exist.

The producer profiles the turn's texts and writes `LanguageProfile` frames (one per user message, per reply, per relation pairing) and `LanguageDrift` frames when a measure alarms. This runs once per turn, between the final reply and Returned. Its cost is per-turn and small. It is not the stall. But it is the record growth: every profile is text the record accumulates, and the read face then re-computes the same measures from those same texts.

### 3.2 The read face — `language_view`

`_session_language` (`server.py:5910`) answers `GET /api/session/<id>/language`. It keys a cache on the record's byte size; on a miss it calls `language_view(record_root)` and caches only at completion. `language_view` (`language_view.py:89`) reads the whole record with `resolve_blobs=True` and runs `language_lines` over every text, re-profiling each. This is the 234.79 s.

The cache has no in-flight coalescing: two concurrent misses each compute in full. Round 1 recorded the renderer firing `refreshLanguage` on attach and after every `Returned`, so a backlog drain chains these computes. That is the convoy.

### 3.3 The existing switch is the wrong side

The `/language` slash command takes `off`/`on`/`clear` (`web/vm/session_controller.ts:1306`). `off` and `on` write a client-side `languageOff` flag (`:1312`). That flag hides the shifts on the bar line. It does not stop the producer from writing profiles, and it does not stop `_session_language` from computing the view when a refresh fires. The switch the user wants must reach both seams; this one reaches neither.

## 4. The kill switch

One control in the language tab, three wires.

**Wire 1 — the write face.** A per-session flag the server reads at topology build, in place of the hardcoded `language=True` at `server.py:1029`. When off, the next topology build registers `T_RETURN_ON_REPLY` and no language producer, so future turns write no `LanguageProfile`/`LanguageDrift` frames. Frames already on the record stay (append-only). The session topology is built from `SessionConfig` each resume, so a flag change reaches the next turn.

**Wire 2 — the read face.** A gate at the top of `_session_language`. When off, answer the empty view (`lines: []`, `lanes: {}`, `shifts: []`, `changes: []`, `last_seq: -1`) without touching the record. This is the wire that stops a currently-stalled app: no record walk, no profiling, no convoy.

**Wire 3 — the tab.** The language tab shows the switch, reads the flag, and toggles both wires together. The existing `/language off/on` slash command and its `languageOff` state fold into the same flag, so the slash command and the tab move one switch, not two.

**What off means.** Off means: future turns write no language frames, and `/language` answers empty in constant time. The lens shows no lanes. The record's existing `LanguageProfile` frames remain readable — the record is append-only, and nothing is deleted.

**What on means.** On means: the producer returns to the topology, the view computes again, and the stall returns unless round 1's fix 3b (compute incrementally from the `LanguageProfile` frames the record already holds) lands. The kill switch is the blunt instrument. It does not replace the real fix; it is the off that makes a stalled session usable again.

## 5. What this is not

Not a correctness fix. Both records replay clean. Not the real fix for the stalls — round 1's fixes (in-flight coalescing, incremental compute, per-frame SSE redemption) remain the airtight work; the kill switch is the control that stops the language module entirely when the user wants it stopped.

Not a vocabulary change. The switch gates two code paths already in the topology and one endpoint already in the server; it adds no tag, changes no record byte.

## 6. The build order

1. Wire 2 first — the read-face gate. It is the one that stops a stalled app, and it is a two-line change in `_session_language` plus the empty-view shape that already exists at `server.py:5931`.
2. Wire 1 — the write-face flag, replacing the hardcoded `language=True`. It stops future growth.
3. Wire 3 — the tab control and the slash-command fold.

The seam, settled. Wire 1 makes `language` a `SessionManifest` field written through the manifest store, the same way `set_driver` and `set_bundle` already work: each writes a field on the session's `SessionManifest`, and the next turn's `session_topology(config)` reads that manifest and takes the new value (`session_registry.py`, the set_* methods and their "next `Runtime.resume` reads the new value" notes at lines ~707, ~736, ~830). A mid-session flip reaches the next turn exactly as a driver or bundle change does. The record is appended to each turn; nothing is rebuilt.

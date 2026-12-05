# DESIGN — the language module's architecture, and the path to it

*2026-12-02. Companion to `TARGET-2026-12-02-connection-architecture-r3.md` (stage 2 there). The language module was the heaviest member of the 2026-11-29 freeze. The research in `../2026-11-29-record-read-stalls/` named its cost correctly and then proposed a kill switch, which was built (sprints 550–552). A kill switch is a control, not a shape. This document states the shape: the module already writes its projection at turn time; the read path has to read that projection and nothing else. Every number below was measured on 2026-12-02.*

## 1. What the module is

Two faces, in the kernel under `topologies/session/`.

**The write face** is the `language` producer (`language_producer.py`, 144 lines). It runs once per turn, between the final reply and `Returned`. It reads the turn's own frames (`api.read_range`), profiles the user message, each reply and the user–reply relation under each pairing, and emits one `LanguageProfile` frame per text (`stream`, `turn_index`, `source_seq`, `step`, `pairing`, `library`, `preprocessing`, `instrument_sha256`, `measures`), then a `LanguageDrift` frame for each watched measure whose Page-Hinkley detector alarms on the newest value. On the 559 MB installed record it has written 699 `LanguageProfile` frames. It is a projection materialised as events arrive, which is the event-sourcing shape (Fowler, [Event Sourcing](https://martinfowler.com/eaaDev/EventSourcing.html)).

**The read face** is `language_view` (`language_view.py`, 122 lines), behind `GET /api/session/<id>/language`. It ignores the frames the producer wrote. It calls `language_lines` (`language_lines.py`, 193 lines), which reads the whole record with `resolve_blobs=True` and re-profiles every text from scratch: each user message, each reply, each relation pairing, and each composed prompt. From those lines it builds the lanes (warm-up mean and standard deviation, deviation per point, trailing-window value per point) for the user and model streams.

`language_lines` is also the kernel CLI's research export: `substrate language` writes each line as canonical JSON, byte-stable per record (`cli.py` 551, `line_json`). That is its purpose. The composed stream exists for that export.

## 2. The cost, measured

| | installed record `s_5c3366c2…` | dev record `s_71722d3e…` |
| --- | --- | --- |
| Size, frames | 559 MB, 12,303 | 370 MB, 22,134 |
| `PromptComposed` frames (all blobbed) | 581, **500 M characters** of `text` + `system` | 402 (395 blobbed) |
| `UserMessage` frames | 51, 8 K characters | 42 |
| `ModelReply` frames | 576, 0.10 M characters | — |
| `LanguageProfile` frames already written | 699 | 213 |
| Whole-record read, raw / resolved | 0.25 s / 1.27 s | 0.41 s / 1.08 s |
| `language_view` wall clock | 234.8 s on 2026-11-29 (369 MB then); not re-run today | **128.5 s** today (109.9 s on 2026-11-29 at 176 MB) |

The window never draws the composed stream. `web/reveal/language_lens.ts` reads `view.lanes` for the user and model streams and `view.lines` filtered to the relation, user and model streams (lines 203–253); `LanguageLens.tsx` reads `lens.lanes`. So of roughly 500.1 M characters the view profiles per request, 500 M belong to a stream no consumer in the app reads. The read path spends above 99.9 % of its time on a research export's byproduct.

That cost ran on the server's request thread, keyed by a cache that fills only at completion with no in-flight coalescing, fired by the renderer on every attach and after every `Returned` (`session_controller.ts` 1069, 2074), so a backlog drain chained full computes. Each one held a Chromium connection slot for its duration. That is the convoy of 2026-11-29 and the picker that showed only `deterministic`.

## 3. What was built, and what it is

Sprints 550–552 added `SessionManifest.language`, a PATCH to set it, a gate at the top of `_session_language` that answers the empty view when it is off, a `language=manifest.language` at topology build, and a toggle in the lens header. With it off, the producer stops writing and the view answers in constant time.

That is a user control over whether a session is measured. It is worth keeping as that. It is not a fix for the read path: with it on, the view costs what it cost, and the slash command `/language off|on` still toggles only the client-side `languageOff` display flag (`session_controller.ts` 1349–1366), so the two switches remain two.

## 4. The shape

**The view is a fold over the frames the producer already wrote.** `language_view` reads the record raw (`resolve_blobs=False`; 0.25 s on 559 MB, and every frame it needs is far under the 64 KiB blob threshold) and folds four kinds: `LanguageProfile` for the per-text measures, `LanguageDrift` for the shifts, `SessionChanged` for the setting changes, `UserMessage` for the turn of each seq. It profiles no text. `language_lines` and the composed stream stay in the CLI export, offline, where they belong.

**What the record lacks, the producer writes.** The lanes need two things `language_lines` computes and `LanguageProfile` does not carry:

- `values.window` on user and model lines: the trailing-window measures (`profile(window.joined()).measures`) plus `window_words` and `window_texts`, where the window runs back to `WINDOW_WORDS` of that stream's latest texts. `_lane` reads it for each point's `window` value; `windowWords` in the lens reads `window.words`.
- `window_lsm` on relation lines: the language-style-matching of the two streams' trailing windows.

Both enter the vocabulary as `PAYLOAD_FIELD_PROPOSED` on `LanguageProfile`: `window: dict[str, float | int] | None` (user and model streams; `None` on relation and composed) and the `window_lsm` keys inside a relation profile's `measures`. The producer has what it needs at turn time: the turn's texts from `read_range`, and the earlier user and model texts for the window from the record's `UserMessage` and `ModelReply` payloads, which are 8 K and 0.10 M characters in total on the largest record. A version bump; the rationale doc gains the entry. Records written before the bump fold with `window: null`, and the lens already tolerates a null window (`_window_value` returns `None`; the lens's `window` accessor returns `null`).

**Where the fold runs.** Two steps. First in the kernel: `language_view` becomes the fold, and `_session_language` keeps its size-keyed cache but under single-flight (one computation, concurrent callers wait), so a 0.25 s read cannot chain. Second, once the record host exists (`TARGET-2026-12-02-connection-architecture-r3.md` stage 3), the host maintains the fold incrementally per attached session from the frames it is already forwarding, and answers the lens from memory: zero per-request work, no server round trip. The kernel's `language_view` remains the reference implementation the host's fold is tested against.

**The lanes are unchanged.** The fold produces the same `lanes`, `shifts`, `changes`, `warmup`, `last_seq` as today for the user, model and relation streams, and the same `lines` restricted to those streams. The test is equality: run today's `language_view` and the fold on both records and diff the output, with the window values compared only on turns written after the bump.

## 5. The path

1. **Vocabulary.** `PAYLOAD_FIELD_PROPOSED`: `LanguageProfile.window` and the relation `window_lsm` keys. Ratified on the grounds (the lens reads them; the producer owns the write; the kernel's session vocabulary § W), version bumped, rationale entry written.
2. **The producer writes the window.** `language_producer.py` builds the two trailing windows from the record's earlier user and model texts and writes `window` on user and model profiles and `window_lsm` into relation measures. Characterisation pins regenerated and diffed by eye, two records only.
3. **The view folds.** `language_view.py` reads raw and folds `LanguageProfile`, `LanguageDrift`, `SessionChanged`, `UserMessage`. `language_lines` is no longer imported there. Equality test against the old view on both records. `_session_language` gains single-flight.
4. **The host folds.** After the record host lands: the fold moves to the host, incremental, per attached session; `/language` becomes the fallback for outside consumers.

Done when `GET /api/session/s_5c3366c2…/language` answers in under one second on the 559 MB record with lanes equal to today's, the producer's frames carry the window, and the kill switch remains as the session's measurement control.

## 6. What does not change

The producer's measures, the detector and its rules (`substrate.language.drift`), the CLI export and its byte stability, the lens's drawing, the kill switch. `PromptComposed` frames stay on the record in full; they are simply no longer profiled on anyone's request.

## 7. Sources

- Fowler, [Event Sourcing](https://martinfowler.com/eaaDev/EventSourcing.html); [Memory Image](https://martinfowler.com/bliki/MemoryImage.html).
- Kernel, read 2026-12-02: `topologies/session/language_producer.py`, `language_view.py`, `language_lines.py`, `__init__.py` (`LanguageProfile`, `LanguageDrift`, the `language` producer wiring at 1678–1871), `cli.py` 551, `app.py` 31–32.
- Window, read 2026-12-02: `web/reveal/language_lens.ts`, `web/app/LanguageLens.tsx`, `web/vm/types.ts` 325–341, `web/vm/session_controller.ts` 786–808, 1349–1366; `server.py` `_session_language`.
- Records, measured 2026-12-02: `~/.substrate/sessions/s_5c3366c20c6443a88dc2e3ec/record`, `~/.substrate-dev/sessions/s_71722d3e901144b58b55783d/record`.
- `../2026-11-29-record-read-stalls/RESEARCH-2026-11-29-record-read-stalls.md` and `RESEARCH-2026-11-29-language-kill-switch.md` (2026-11-29).

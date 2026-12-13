---
id: 216
card: building blocks L2
status: closed
phase: 5
pass_kind: functional
---

# Sprint 216 — the program's language choices leave substrate's catalog

## scope

Cards building blocks L2 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Substrate measures a text. Which measure answers to this program's Length, Tone and guidance, which ones it watches and what it tells a person about them are the program's choices (master ruling 3), and they sit in the library's catalog.

`orchestration/language/settings.py` holds them:
- `Group`, and which group each measure is in. Today each entry of the catalog carries its group.
- `RELATION_LANES` and `WATCHED`, with their order.
- The text a person reads for each measure whose explanation names a setting. In substrate those entries keep the part that says what is counted and lose the part that names a setting. Read every explanation, not only the fourteen the plan lists by old line number: any sentence that speaks of a length, a tone, a guidance text or what "the model" is asked is the program's.

`Measure` in substrate loses its `group`. Nothing in `substrate.language` names `Group`, `WATCHED`, `RELATION_LANES`, a setting or this program. `scripts/gen_kinds.py` joins the catalog and the settings by measure name, and what it writes does not change by a byte.

The join is checked: every name in the settings is a measure of the catalog, and every measure has a group or falls to `OTHER` as it does today. A measure renamed in substrate must fail a test here, not vanish from the page.

Tests follow: the groups and lanes in `substrate/tests/language/test_catalog.py` and the line of `test_profile_instrument.py` that reads `WATCHED` go to `tests/orchestration/language/`, and substrate's keep what is about measures.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 207 and 210. Sprint 213, being built, edits `_FINAL_STOPS` in `orchestration/language/view.py`.

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` in both repositories (registry rows for `language/`, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md` (L2, checks C2, C3, C11), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.6), master ruling 3
- every file under `../substrate/src/substrate/language/catalog/`, `../substrate/src/substrate/language/drift.py`, `__init__.py`
- `orchestration/language/`, `orchestration/vocabulary/controls.py`, `scripts/gen_kinds.py`, `web/vocabulary/language_measures.gen.ts`, `substrate_boundary.py`
- `../substrate/tests/language/test_catalog.py`, `test_profile_instrument.py`, `tests/test_reread_language_characterization.py`

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- `web/vocabulary/language_measures.gen.ts` is the same file, byte for byte.
- The language view, the profiles and the drift alarms of a record are unchanged.

## artifact contract

### Files created

- `orchestration/language/settings.py`, `tests/orchestration/language/test_settings.py`.

### Files modified

- `substrate/src/substrate/language/catalog/*.py`, `drift.py`, `orchestration/language/{producer,view}.py`, `scripts/gen_kinds.py`, `substrate_boundary.py`, the named tests, the registries, and any document in substrate that names what left.

### Content assertions

- `git grep -nP '\b(Group|WATCHED|RELATION_LANES)\b' -- src/substrate/language` prints nothing in substrate.
- `git grep -niP '\b(terse|blunt|formal|dry) (length|tone)\b|guidance text|length setting|asks? the model' -- src/substrate/language` prints nothing in substrate.
- `uv run --project ../substrate python scripts/gen_kinds.py --check` exits 0 with the generated file untouched by git.
- With one measure renamed on purpose in the catalog, `test_settings.py` fails and names it.

### Command exit codes

- In both repositories `lint-imports`, ruff, mypy; the changed and moved tests with `-m "not realmodel"`; `npm run typecheck`, `signals`; the six checkers; the tests `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists: 0.

## observation contract

- On one committed session record, through a served daemon with a temporary state folder: the language route, before and after. The bytes are equal.
- `npx tsx harness/golden_master.ts --compare` passes: no page text changed.

## done criteria

Substrate's catalog says what each measure counts, and the program says what it means here.

## notes

A person reads these sentences on hover. The test that nothing changed for them is the generated file.

## self-review checklist

- [x] Scope names one concept, the program's language settings.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command or a comparison.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. One catalog of four files loses a field, and its readers follow; logged under hard rule 6.

## where to work

Two worktrees side by side, so that `../substrate` resolves to the card's own copy: `mkdir /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-language-settings`; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`, `git worktree add ../card-language-settings/substrate -b card/language-settings modular-refactor` and `uv sync --extra dev` there; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, `git worktree add ../card-language-settings/substrate-ui -b card/language-settings modular-refactor` and `ln -s /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/node_modules node_modules` there. Quote these paths: the folder name has a space. Push both branches. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/language-settings.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/language-settings/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. The measure catalog of substrate says what each measure counts. The groups, the watched measures, the relation lanes and the fourteen sentences that name a length, a tone or a guidance text are orchestration/language/settings.py, joined to the catalog by measure name. The generated table the page reads is the same file, byte for byte, and the language route gave the same 74,676 bytes for a three-turn record before and after. A measure renamed in the catalog fails a test here that names it. Two word lists whose descriptions named a setting are reworded; the instrument digest does not change. Rubber Duck Pass: each turn has its user, composed, model and two relation lines in order; no pair missing, no order broken, no odd payload. Checks pass on the merged tree.

Correction, 2026-12-13. GitHub's run of this sprint's merge in substrate failed on one of six machines: two tests of the code evolution example. The sprint did not cause it. On a slow machine a predicate passed its time budget three times and was quarantined; the tests now run with no budget.

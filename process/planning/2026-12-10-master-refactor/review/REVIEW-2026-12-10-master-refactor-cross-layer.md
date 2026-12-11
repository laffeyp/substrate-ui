# REVIEW — master refactor plan, cross-layer

*2026-12-10. Reviews `PLAN-2026-12-10-master-refactor.md` against sections 5 and 6 of every layer plan and the code. "Master" below means that file.*

## Verdict

Not executable as written. Section 8 schedules three building-block cards ahead of the homes they move code into. Section 10's per-card worktrees cannot run substrate-ui against a matching substrate. Two contracts in section 7 cannot be expressed in the tool named for them, and a third fails on today's code. Ruling 3 contradicts two layer plans on where `count_tokens` lives. The controller's corrections to section 7 and to the defect table were dropped.

## Findings

**1. Stage 4 moves code into stage 5's homes. CONFIRMED (plans).**
Claim: stage 4 holds "`substrate/language/` (ruling 3); the examples and research folders" (master:138); orchestration is stage 5 (master:139).
Evidence: card L2 moves `Group`, `RELATION_LANES` and `WATCHED` "to substrate-ui `orchestration/language/`" (building-blocks:436). The same plan needs, "before E1 and B17", `orchestration/applications/` and homes for `bundle`, `handoff` and `language` (building-blocks:455). E1, "the examples leave the package" (building-blocks:440), is stage 4's "examples folder".
Wrong: L2 and E1 cannot close in stage 4. Either orchestration's `language/` and `applications/` homes are created as stage-3 scaffolding, or L2 and E1 move to stage 5.

**2. B17 and the command-line verbs have no stage and no owner. CONFIRMED (plans).**
Claim: stage 6 lists "the command-line verbs (ruling 8)" as daemon work (master:140).
Evidence: the daemon plan says "Ruling 8 has no file in this part … The cards for those verbs belong to whichever plan reads substrate's CLI" (daemon:306). That plan is building-blocks B17 (building-blocks:430), which sends the verbs "to the daemon layer" and to orchestration with "Order: the receiving plans have homes first". Section 8 does not list B17 anywhere.
Wrong: B17 needs an explicit slot after stages 5 and 6 have created their homes. Ruling 18 makes this worse: O-16 (stage 5) waits on T2A-10 (master:95), and T2A-10 needs the `handoff` verb already in substrate-ui (test-harness-2a:165, 173), which is B17. So O-16 depends on a card with no stage. The other O-16 prerequisites (T2A-3, H2b-8, F9, F11) also appear in no stage of section 8. Stage 10's "remaining H cards" (master:144) comes after stage 5.

**3. Ruling 8 and B17 disagree on `score`. CONFIRMED (plans).**
Claim: "`score` … goes to the research" (master:85).
Evidence: B17 sends it "to `examples/conversation/score.py`" (building-blocks:430, mapping at 180). substrate-tests part 1 places its test with research (substrate-tests-1:338).
Wrong: these are two homes. The code points to examples: the plan's own reason is that `Grade` comes only from the example instruments (master:85). Ruling 8 should say examples.

**4. Ruling 3 versus two layer plans on `count_tokens`. CONFIRMED (plans).**
Claim: "`token_count` goes to the agent library" (master:80); B6 moves it there (building-blocks:403).
Evidence: orchestration expects "`count_tokens`, `CLAUDE_FACTOR` from `substrate.language`" (orchestration:428-429). substrate-tests part 1 maps the token test to "`substrate.language.token_count`" (substrate-tests-1:210).
Wrong: two layers would import a module that B6 deletes. Under section 6's preamble (master:76) each plan's first card amends its own text. Neither plan lists this amendment, and section 6 does not name it.

**5. The toolkit's home is still split. CONFIRMED (plans).**
Claim: ruling 3 removes `inspect_record`'s upward import (master:80). That only matters if `inspect_record` sits in the agent library.
Evidence: the agent-library plan splits `substrate_tools.py`. `inspect_record` goes to `agents/tools/record_tools.py`; the other six tools and `DaemonClient` go to `orchestration/tools/` (agent-library:95). The orchestration plan says the whole toolkit "is the program's: it comes to orchestration" (orchestration:413-414).
Wrong: no ruling settles this. The agent library's split follows what each tool reads, so it is the placement by what the tool is. The orchestration plan should cite it.

**6. Section 7's "Only `RecordView` writes per-record state" stays false. CONFIRMED (plans), INFERRED (code).**
Claim: master:122. Ruling 12 (master:89) answers only the window plan's four cached Views.
Evidence: the controller plan shows `turnIndex`, `parkReason` and `turnFailure` written from the Input side (`turns.ts:68, 99, 106`, `rows_turn.ts:38`, `stream_fold.ts:280`; controller:500-505). It asks for "per-Input state only by `Input`".
Wrong: the contract as written fails against card 13's target. The controller's wording is dropped. The cited code lines were not re-read.

**7. The TypeScript layer chain drops two folders. CONFIRMED (plans).**
Claim: "window → editor → views → surface → controller → transport, vocabulary" (master:113).
Evidence: `web/instrumentation/` and `web/display_settings/` sit below the controller (`slash.ts:200-201`; controller:509-513).
Wrong: dependency-cruiser either fails on every emit or leaves both folders unconstrained. The window plan's `surface/` was taken up and the controller's amendment was not.

**8. Section 8's controller card numbers are the draft's. CONFIRMED (plans).**
Claim: stage 2 runs "controller 1–8"; stage 8 runs "cards 9–16: Follower, file-changed rule, View route, pane registry…, Run" (master:136, 142). The defect table cites controller cards 9, 10, 13 and 14 (master:150-156).
Evidence: in the controller plan, cards 1–14 need no other layer (controller:495-500). The Follower is card 15, `writeCount` card 16, the View route 18, the registry 19 and Run 21. The dispose defect is card 8 (controller:390, 408, 426, 435, 451).
Wrong: every controller reference in section 8 points at the wrong card. Card 9 in the plan is the seq minter, not the Follower.

**9. Section 10 ignores that the work spans two repositories. CONFIRMED.**
Claim: "Each card in a wave runs as a fork in its own worktree, branched from the integration branch" (master:187).
Evidence: substrate-ui runs its Python through the sibling checkout: `uv run --project ../substrate` (`package.json:10, 41`). `substrate` and `substrate-ui` are separate git roots (`git rev-parse --show-toplevel` in each).
Wrong: a substrate-ui fork in a new worktree has no `../substrate`, or it has the shared one, which another wave writes. Cards that cross the repositories need a pair of worktrees pinned together, and integration needs two branches merged in order. Those cards are B9 with its gate rewrites (master:137), O-16 with its harness callers, and ruling 16's list. Section 10 also says the stage-1 card "adds" a daemon port of 0 (master:178), but `server.py:54, 66` already binds `--port 0` and prints the readback line. That item is not new work.

**10. The `.importlinter` contracts on private names are not expressible. INFERRED.**
Claim: "Nothing imports `substrate.<private>` or a name starting `_`" (master:110). The layer chain ends in "`substrate` (public names only)" (master:108).
Evidence: import-linter's contracts (layers, forbidden, independence) constrain modules, not imported attribute names. The names at issue are attributes: `_tool_factory` and `_named_to_positional` (orchestration:463-467) and `Runtime._flush_scheduled` (substrate-tests-1:336). Wildcards match whole module segments, not a `_` prefix. This was not checked against the installed import-linter version.
Wrong: the contract needs a separate AST or grep check, named with its command. As written it also contradicts ruling 11, which allows a test to use the private names of the module it tests (master:88).

**11. The string-load grep fails on today's code. CONFIRMED.**
Claim: "String loads are banned by a grep: `importlib`, `__import__`, … outside `cli/`" (master:106).
Evidence: `substrate/__init__.py:20-21` (`importlib.metadata`), `language/lexicon.py:18` and `language/measures.py:20` (`importlib.resources`).
Wrong: the grep must target `import_module`, `__import__` and `spec_from_file_location`, not the `importlib` package name.

**12. The "no `daemon` names" contract collides with the substrate-ui seam's own import. CONFIRMED.**
Claim: nothing in substrate imports "a name containing `daemon`" (master:105).
Evidence: `substrate/cli/_daemon.py` is imported by `cli/session.py:11`, `builder.py:7` and `chat.py:24`. `substrate_boundary.py:42` re-exports it to `server.py:49`.
Wrong: the contract cannot pass until B17 has left. Because of finding 2, B17 has no stage. Stage 1 must baseline it or the contract blocks every card.

**13. Defects missing from the defect table. CONFIRMED.**
Research defect 5 (`SYNTHESIS-…-what-substrate-ui-is.md:65`) is not in master:146-160: the comment at `daemon/runs/applications.py:108-109` claims that ending either pair-coding session ends the other. The pool row (master:160) names no card. The hosts plan has none (no match for `four_windows` or "own pool" in its text), and test-harness-2a:166 asks the hosts and window layers for one (T2A-12).

**14. Ruling 17's vocabulary card is not in stage 8. CONFIRMED (plans).**
Ruling 17 puts the `LENS_CHANGED` and `__vm.snapshot()` renames "in the controller stage" (master:94). Stage 8's row (master:142) omits it, and test-harness-2b:157 shows that gates wait on it.

## What was not read

- The layer plans' sections 1–4, apart from the B-card lines cited.
- The `SYNTHESIS-…-substrate-boundary.md` file and the defect section's context in the other synthesis.
- The code lines that the plans cite for findings 6 and 7.
- The `.importlinter` file and the installed import-linter documentation.
- `check_coverage.py` and `inventory.txt`.

# The applications

An application is a topology, or a pair of sessions, that is started from named inputs. A session's agent starts one with the tool `run_topology`, and a program with `POST /api/topology/<name>/run`. Each is declared in `manifests/<name>.manifest.toml`: its name, its inputs with their defaults, and the kind of its output. Every run writes a record, with one `ModelUsage` for each call of a model.

| Application | What it runs | Its inputs |
| --- | --- | --- |
| `code_review` | `FanoutReview` of substrate | `repo`, `ref`, `quorum`, a model for each of the five roles, `judge_model` |
| `best_of_n_verified` | `BestOfNVerified` of substrate | `task`, `n`, `max_rounds`, `drafter_model`, `verify_model` |
| `research_sweep` | `ResearchSweep` of substrate | `question`, `documents`, `reader_model`, `critic_model`, `synthesizer_model` |
| `pair_coding` | two sessions of the app | `workspace`, `builder_driver_model`, `reviewer_driver_model` |
| `daily` | a session of the app, opened with `POST /api/session` | `driver_model` |

The first three are example topologies. Substrate owns them, with their records and tests, in `example_topologies/`, and this folder holds no version of them. `builders.py` makes each from the inputs of a run.

## code_review

Reviewers in five roles, security, performance, style, correctness and clarity, read what a repository changed since `ref`, side by side. At `quorum` critiques a judge reads them and gives the verdict, and the reviewers still at work are stopped. The changes are those of tracked files and the untracked files that are new. A quorum above the number of roles counts as that number.

The record holds a `ReviewSubject`, a `CritiquePosted` for each reviewer, and one `VerdictRendered`.

```
uv run --project . python scripts/development/run_fanout_review.py --repo <path> --ref HEAD~1 --quorum 3
```

## best_of_n_verified

A model drafts `n` answers to a task, and each is verified. The first that passes is the answer. When none does, the reasons go into another round, up to `max_rounds`. Here the verifier is a model; it should be of another family than the drafter. Its reply is read for the first PASS or FAIL, and a reply with neither fails the draft.

The record holds a `Candidate` and a verdict for each draft, and then `Solved` or `Exhausted`.

```
uv run --project . python scripts/development/run_best_of_n_verified.py --task "..." --verifier-model claude --n 3
```

## research_sweep

A reader takes each document and writes down what bears on the question. A critic names what the findings leave open. A synthesizer writes the answer from both. A model that fails is recorded, and the sweep goes on without it.

`documents` is a list of objects with a `label` and a `text`. The record holds a `ReadRequest` and a `Finding` for each document, then `Gaps`, then `Synthesis`.

```
uv run --project . python scripts/development/run_research_sweep.py --dir docs --glob '*.md' --question "..."
```

## pair_coding

It opens two sessions on one workspace: a builder, and a reviewer that can read and not write. The builder is told to hand each change to the reviewer with the tool `delegate`. Ending or removing the builder ends the reviewer; ending the reviewer leaves the builder.

## Bundles

Four of the applications have a bundle of guidance, `manifests/<name>.bundle/`, which a session can open with by name.

## Tests

`tests/orchestration/applications/` builds each of the three topologies from the inputs of a run and runs it to its end, checks that every input a manifest names is one the topology takes, and reads how a run reports its end. The three scripts run the topologies with a real model.
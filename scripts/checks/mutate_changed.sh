#!/usr/bin/env bash
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
# Mutation testing of the files this branch changed, run by hand (sprint 635).
#
# Coverage says which code the specs ran; a mutation tester changes the code in small ways (flips a
# comparison, deletes a statement) and checks that some spec fails. A mutant that survives marks code the
# specs run but do not check. This is too slow for a commit hook or CI, so it is run on demand; Google
# mutates only a change's covered lines at review time for the same reason (Petrovic and Ivankovic,
# "State of Mutation Testing at Google", ICSE-SEIP 2018).
#
# TypeScript: the files under src/renderer/ changed against origin/main, committed, staged, unstaged or untracked
# (spec files, __tests__ directories and *.gen.ts excluded), mutated by StrykerJS (stryker.config.json) with
# the client specs. Prints StrykerJS's clear-text report: the survivors and a score table.
#
# Python (sprint 636): the top-level modules and scripts/*/*.py changed the same way (not tests/, not the generated
# signals_gen.py), mutated by mutmut 3 (setup.cfg) with the pytest suite, through
# `uv run --project . --with mutmut==3.10.0`, so no kernel file changes. Prints `mutmut results`: the
# mutants no test killed. mutmut 3 mutates the bodies of functions only, so a file with no function (a module of
# constants) yields no mutants. server.py is not mutated (see setup.cfg).
#
# Run from anywhere: bash scripts/checks/mutate_changed.sh
set -euo pipefail

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$REPO"

# Every path that differs from origin/main: commits on this branch since the merge base, plus the
# working tree and index against HEAD, plus untracked files that .gitignore does not hide.
changed_paths() {
  {
    git diff --name-only --diff-filter=d origin/main...HEAD
    git diff --name-only --diff-filter=d HEAD
    git ls-files --others --exclude-standard
  } | sort -u
}

changed_ts() {
  changed_paths | grep -E '^src/renderer/.*\.tsx?$' | grep -vE '(^|/)__tests__/|\.spec\.tsx?$|\.gen\.ts$' || true
}

changed_py() {
  changed_paths | grep -E '^(scripts/[^/]+/)?[^/]+\.py$' | grep -vE '^signals_gen\.py$' || true
}

ts_files=()
while IFS= read -r f; do
  [ -n "$f" ] && [ -f "$f" ] && ts_files+=("$f")
done < <(changed_ts)

py_files=()
while IFS= read -r f; do
  [ -n "$f" ] && [ -f "$f" ] && py_files+=("$f")
done < <(changed_py)

if [ "${#ts_files[@]}" -eq 0 ] && [ "${#py_files[@]}" -eq 0 ]; then
  echo "[mutate] no changed TypeScript files under src/renderer/ and no changed Python modules against origin/main; nothing to mutate."
  exit 0
fi

if [ "${#ts_files[@]}" -gt 0 ]; then
  echo "[mutate] TypeScript files to mutate (${#ts_files[@]}):"
  printf '  %s\n' "${ts_files[@]}"
  # --mutate takes a comma-separated list and replaces the config file's "mutate" (StrykerJS
  # docs/configuration.md, "Command Line vs. Config File" and "mutate").
  mutate_arg="$(IFS=,; echo "${ts_files[*]}")"
  npx stryker run --mutate "$mutate_arg"
fi

if [ "${#py_files[@]}" -gt 0 ]; then
  patterns=()
  for f in "${py_files[@]}"; do
    if [ "$f" = "server.py" ]; then
      echo "[mutate] server.py is not mutated: mutmut would write it out at about 1,000,000 lines (setup.cfg says why)."
      continue
    fi
    # mutmut names a mutant <module path with dots>.x_<function>__mutmut_<n>: scripts/generate/gen_kinds.py is
    # scripts.generate.gen_kinds.*, demo_topologies.py is demo_topologies.* (mutmut README, "Wildcards for testing mutants").
    mod="${f%.py}"
    patterns+=("${mod//\//.}.*")
  done
  if [ "${#patterns[@]}" -gt 0 ]; then
    echo "[mutate] Python modules to mutate (${#patterns[@]}):"
    printf '  %s\n' "${patterns[@]}"
    mutmut=(uv run --project . --with mutmut==3.10.0 mutmut)
    # With no mutant matching, `mutmut run` stops with an assertion ("Filtered for specific mutants, but nothing
    # matches", mutmut/__main__.py, collect_source_file_mutation_data) and exit 1: the case of a module with no
    # function body to mutate. That case is reported and is not a failure of the script.
    run_log="$(mktemp)"
    run_status=0
    "${mutmut[@]}" run "${patterns[@]}" 2>&1 | tee "$run_log" || run_status=$?
    if [ "$run_status" -ne 0 ]; then
      if grep -q 'nothing matches' "$run_log"; then
        echo "[mutate] mutmut found no mutants in: ${patterns[*]} (mutmut 3 mutates function bodies only; a module of constants has none, and a module outside setup.cfg's source_paths is not mutated)."
        rm -f "$run_log"
        exit 0
      fi
      rm -f "$run_log"
      exit "$run_status"
    fi
    rm -f "$run_log"
    # `mutmut results` lists the whole mutants/ directory, including modules this run did not select; keep the
    # selected modules' lines (`    <mutant name>: <status>`), count them by status, and show each survivor.
    prefixes="$(printf '%s ' "${patterns[@]%\*}")"
    selected="$("${mutmut[@]}" results --all true | awk -v prefixes="$prefixes" '
      BEGIN { n = split(prefixes, p, " ") }
      { for (i = 1; i <= n; i++) if (index($1, p[i]) == 1) { print; break } }')"
    echo "[mutate] mutmut results for the selected modules, by status:"
    printf '%s\n' "$selected" | sed -E 's/^.*: //' | sort | uniq -c
    echo "[mutate] 'no tests' marks a function no test reached under the module name mutmut records."
    echo "[mutate] survivors (a test ran the mutant and passed):"
    printf '%s\n' "$selected" | sed -n -E 's/^ *(.*): survived$/\1/p' | while IFS= read -r name; do
      "${mutmut[@]}" show "$name"
    done
  fi
fi

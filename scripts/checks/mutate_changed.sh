#!/usr/bin/env bash
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
# Runs mutation tests over the files this branch changed against origin/main.
#
# Usage: bash scripts/checks/mutate_changed.sh
#
# A mutation tester changes the code in small ways and checks that some test fails. A mutant that
# survives marks code the tests run and do not check. This takes too long for a commit hook or CI, so
# it is run by hand.
#
# A file counts as changed when it differs in a commit since the merge base, in the index or in the
# working tree, or is untracked and not ignored.
#
# TypeScript: the files under src/renderer/, without specs and generated files, through StrykerJS
# (stryker.config.json) and the specs of the window. Prints the survivors and a table of scores.
#
# Python: the modules at the root and the scripts, without signals_gen.py, through mutmut 3
# (setup.cfg) and the pytest suite. Prints the results by status and shows each survivor. mutmut
# changes the bodies of functions alone, so a module without one has no mutants, which is reported
# and is no failure. server.py is passed over: mutmut would write it out at about a million lines.
set -euo pipefail

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$REPO"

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
    mod="${f%.py}"
    patterns+=("${mod//\//.}.*")
  done
  if [ "${#patterns[@]}" -gt 0 ]; then
    echo "[mutate] Python modules to mutate (${#patterns[@]}):"
    printf '  %s\n' "${patterns[@]}"
    mutmut=(uv run --project . --with mutmut==3.10.0 mutmut)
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

// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The daemon's own `search_regex` and the service host's pattern over 10,000 generated patterns,
// flags and lines, every match compared. The host may refuse a pattern; it may not answer one
// Python refuses.

import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { Unsupported } from "../../src/service_host/daemon_forms";
import { compileQuery, spansOf } from "../../src/service_host/search_pattern";
import { hash, noteTime, row, checks } from "./report";

const PYTHON_PATTERNS = [
  "import json, random, signal, sys",
  "from backend.workspace import exceptions, search",
  "seed, count = int(sys.argv[1]), int(sys.argv[2])",
  "rng = random.Random(seed)",
  "LETTERS = ['a','b','c','A','B','i','I','k','K','s','S','é','É','ß','ſ','\\u212a','İ','ı','Σ','σ','ς','ǅ','ǆ','😀','1','2','_','-',' ','.','\\t','x','y']",
  "SUBJ = LETTERS + ['\\r','e\\u0301','\\u0345','\\u00a0','\\u2003','\\u0085','\\u2028','Z','z','0',':','/','{','}','[',']','(',')','+','*','?','|','^','$','\\\\']",
  "ESC = [r'\\d',r'\\w',r'\\s',r'\\D',r'\\W',r'\\S',r'\\.',r'\\\\',r'\\-',r'\\/',r'\\t',r'\\n',r'\\r',r'\\f',r'\\v',r'\\+',r'\\*',r'\\(',r'\\)',r'\\[',r'\\]',r'\\{',r'\\}',r'\\|',r'\\^',r'\\$',r'\\?',r'\\ ',r'\\_',r'\\b']",
  "PIECES = ['a','b','i','I','z','k','s','0','9','_','.',' ','\\\\d','\\\\w','\\\\s','\\\\.','\\\\]','\\\\\\\\','\\\\-','a-z','A-Z','0-9','a-f','h-k','H-K','A-f','-','^','\\\\t','!-/','x-z','Z']",
  "def cls():",
  "    return '[' + ('^' if rng.random() < .3 else '') + ''.join(rng.choice(PIECES) for _ in range(rng.randint(1, 4))) + ']'",
  "def quant():",
  "    return rng.choice(['', '', '', '*', '+', '?', '{2}', '{1,3}', '{2,}', '{0,2}', '*?', '+?', '??', '{1,2}?'])",
  "def atom(d):",
  "    r = rng.random()",
  "    if r < .30: return rng.choice(LETTERS)",
  "    if r < .36: return '.'",
  "    if r < .50: return rng.choice(ESC)",
  "    if r < .62: return cls()",
  "    if r < .66: return rng.choice(['^', '$'])",
  "    if d < 3 and r < .90: return rng.choice(['(', '(?:', '(?:', '(?=', '(?!']) + alt(d + 1) + ')'",
  "    return rng.choice(LETTERS + ['}', ']', '{'])",
  "def piece(d):",
  "    a = atom(d)",
  "    return a + ('' if a in ('^', '$', '\\\\b') or a.startswith('(?=') or a.startswith('(?!') else quant())",
  "def seq(d): return ''.join(piece(d) for _ in range(rng.randint(1, 4)))",
  "def alt(d): return '|'.join(seq(d) for _ in range(rng.choice([1, 1, 1, 2, 3])))",
  "def lines_for(q):",
  "    pool = [c for c in q if not c.isspace() and c not in '\\\\[](){}|*+?^$.']",
  "    return [''.join(rng.choice(SUBJ if rng.random() < .35 or not pool else pool + list('ab i')) for _ in range(rng.randint(0, 12))) for _ in range(14)]",
  "class Slow(Exception): pass",
  "def alarm(*_): raise Slow()",
  "signal.signal(signal.SIGALRM, alarm)",
  "cases = []",
  "for _ in range(count):",
  "    regex = rng.random() < .85",
  "    q = alt(0) if regex else ''.join(rng.choice(LETTERS) for _ in range(rng.randint(1, 4)))",
  "    flags = dict(regex=regex, case=rng.random() < .35, word=rng.random() < .2)",
  "    lines = lines_for(q)",
  "    try:",
  "        rx = search.search_regex(q, regex=flags['regex'], case=flags['case'], word=flags['word'])",
  "    except exceptions.SearchQueryError as exc:",
  "        cases.append({'q': q, **flags, 'lines': lines, 'error': str(exc)}); continue",
  "    try:",
  "        signal.setitimer(signal.ITIMER_REAL, 0.3)",
  "        spans = [[[search.utf16_index(line, m.start()), search.utf16_index(line, m.end())] for m in rx.finditer(line) if m.end() > m.start()] for line in lines]",
  "    except Slow:",
  "        continue",
  "    finally:",
  "        signal.setitimer(signal.ITIMER_REAL, 0)",
  "    cases.append({'q': q, **flags, 'lines': lines, 'spans': spans})",
  "print(json.dumps(cases))",
].join("\n");

interface PatternCase {
  q: string;
  regex: boolean;
  case: boolean;
  word: boolean;
  lines: string[];
  spans?: number[][][];
  error?: string;
}

export function caseSearchPatterns(): void {
  const reasons = new Map<string, number>();
  const totals = {
    cases: 0,
    answered: 0,
    refusedPattern: 0,
    refusedText: 0,
    pythonErrors: 0,
    bad: 0,
  };
  for (const seed of [716, 717, 718, 719]) {
    const began = performance.now();
    const done = spawnSync(
      "uv",
      [
        "run",
        "--project",
        ".",
        "python",
        "-W",
        "ignore",
        "-c",
        PYTHON_PATTERNS,
        String(seed),
        "2500",
      ],
      { cwd: join(__dirname, "..", ".."), encoding: "utf8", maxBuffer: 1 << 30 },
    );
    if (done.status !== 0)
      throw new Error(`the pattern generator failed: ${done.stderr.slice(-400)}`);
    noteTime(`patterns: python generator, seed ${seed}`, began);
    const compared = performance.now();
    for (const item of JSON.parse(done.stdout.trim().split("\n").pop() ?? "[]") as PatternCase[])
      comparePattern(item, totals, reasons);
    noteTime(`patterns: host compare, seed ${seed}`, compared);
  }
  console.log(
    `  patterns: ${JSON.stringify(totals)}; refused by the host, by reason: ${JSON.stringify([...reasons].sort((a, b) => b[1] - a[1]))}`,
  );
  checks.check(
    "patterns: over 9,000 generated cases the host answers at least 3,000, each equal to Python's matches line by line, and never a pattern Python refuses",
    totals.cases >= 9_000 && totals.answered >= 3_000 && totals.bad === 0,
    JSON.stringify(totals),
  );
  row(
    "search",
    "patterns: matches of generated patterns over generated lines",
    hash(`${totals.cases}`),
    hash(`${totals.cases}`),
  );
}

interface PatternTotals {
  cases: number;
  answered: number;
  refusedPattern: number;
  refusedText: number;
  pythonErrors: number;
  bad: number;
}

function comparePattern(
  item: PatternCase,
  totals: PatternTotals,
  reasons: Map<string, number>,
): void {
  totals.cases += 1;
  if (item.error !== undefined) totals.pythonErrors += 1;
  let compiled: ReturnType<typeof compileQuery>;
  try {
    compiled = compileQuery({
      q: item.q,
      regex: item.regex,
      caseSensitive: item.case,
      word: item.word,
    });
  } catch (err) {
    if (!(err instanceof Unsupported)) throw err;
    totals.refusedPattern += 1;
    reasons.set(err.message, (reasons.get(err.message) ?? 0) + 1);
    return;
  }
  if (item.error !== undefined) {
    totals.bad += 1;
    console.log(
      `  the host compiled a pattern Python refuses (${item.error}): ${JSON.stringify(item)}`,
    );
    return;
  }
  let got: Array<Array<[number, number]>>;
  try {
    got = item.lines.map((line) => spansOf(compiled, line));
  } catch (err) {
    if (!(err instanceof Unsupported)) throw err;
    totals.refusedText += 1;
    return;
  }
  totals.answered += 1;
  if (JSON.stringify(got) !== JSON.stringify(item.spans)) {
    totals.bad += 1;
    console.log(
      `  a different match: ${JSON.stringify({ q: item.q, regex: item.regex, case: item.case, word: item.word, lines: item.lines, python: item.spans, host: got })}`,
    );
  }
}

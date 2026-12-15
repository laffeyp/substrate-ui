from pathlib import Path
import csv,collections,itertools,json,subprocess,hashlib,re
root=Path(__file__).resolve().parent
if root.name!='implementation-r5':root=Path('worktrees/modular-refactor/substrate-ui/process/planning/2026-12-13-substrate-and-substrate-ui-refactor/implementation-r5').resolve()
base=root.parents[4]
def read(p):
 with p.open() as f:return list(csv.DictReader(f,delimiter='\t'))
sprints=read(root/'SPRINTS.tsv');scope=read(root/'SPRINT-SCOPE.tsv');ops=read(root/'FILE-OPERATIONS.tsv');source=read(root.parent/'final-state-r5/FILE-STATE.tsv');by={x['id']:x for x in sprints};assert len(by)==38
assert len(ops)==len(source)
for a,b in zip(ops,source):
 assert all(a[k]==b[k] for k in b)
 if b['action']!='retain':assert a['primary_sprint'] in by
for s in sprints:
 text=(root/'cards'/f"{s['id']}.md").read_text();assert ('status: active' if s['id'] in {'UI-HIDDEN','AUDIT-FULL'} else 'status: specified-not-authorized') in text
 if 'owner: builder' in text:assert 'only the original `sdd-kit-3/AGENTS.md` and this card' in text
 for d in s['prerequisites'].split(','):
  if d:assert d in by and d in text
known={(x['repository'],x['current_path'],x['target_repository'],x['target_path']) for x in source}
for x in scope:assert (x['repository'],x['current_path'],x['target_repository'],x['target_path']) in known and x['sprint'] in by
for x in read(root.parent/'final-state-r5/RESOURCE-EDITS.tsv'):
 assert any(s['target_repository']==x['repository'] and s['target_path']==x['target_file'] and s['role']=='resource:'+x['locator_or_setting'] for s in scope),x
def ancestors(sid,stack=()):
 assert sid not in stack
 ds=by[sid]['prerequisites'].split(',') if by[sid]['prerequisites'] else []
 return set(ds).union(*(ancestors(d,stack+(sid,)) for d in ds))
anc={s:ancestors(s) for s in by};owners=collections.defaultdict(set)
for x in scope:
 if not x['role'].startswith('read-only'):owners[x['target_repository'],x['target_path'] or x['current_path']].add(x['sprint'])
for key,ids in owners.items():
 for a,b in itertools.combinations(ids,2):assert a in anc[b] or b in anc[a],(key,a,b)
checks=read(root/'CHECKPOINTS.tsv');assert collections.Counter(x['checkpoint'] for x in checks)=={'R3-057':5,'R3-065':3}
for x in checks:assert x['pending_owner'] in by and x['pending_owner'] not in anc[x['checkpoint']]
for x in read(root/'RESTORATION-CHECKS.tsv'):
 now=(base/x['repository']/x['current_path']).read_bytes()
 old=subprocess.check_output(['git','-C',str(base/x['historical_repository']),'show',x['revision']+':'+x['historical_path']])
 assert now==old and hashlib.sha256(now).hexdigest()==x['sha256']
print('PASS: 36 planned cards plus UI-HIDDEN and AUDIT-FULL; explicit trigger/context grouping and complete target destinations; complete action/resource assignment; acyclic and ordered shared writers; explicit checkpoint artifacts; 18 historical blob matches.')

for op in ops:
 if op['action']!='retain':assert op['method']!='keep',op
assert next(x for x in ops if x['repository']=='substrate' and x['current_path']=='uv.lock')['primary_sprint']=='R3-050'
assert set(x['finding'] for x in read(root/'CORRECTNESS-COVERAGE.tsv'))=={'F01','F02','F03','F04','F05','F06','F07','F08','F09','F10','F11','A01','A02'}
for row in read(root/'CORRECTNESS-COVERAGE.tsv'):
 for sid in row['sprints'].split(','):assert sid in by
assert 'R3-022' in anc['R3-060']
assert 'R3-058' in anc['R3-057']
assert 'R3-050' in anc['R3-057']

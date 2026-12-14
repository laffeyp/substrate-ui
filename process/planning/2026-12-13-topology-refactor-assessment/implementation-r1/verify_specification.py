from pathlib import Path
import csv,collections,itertools,json,subprocess,hashlib,re
root=Path(__file__).resolve().parent
if root.name!='implementation-r1':root=Path('worktrees/modular-refactor/substrate-ui/process/planning/2026-12-13-topology-refactor-assessment/implementation-r1').resolve()
base=root.parents[4]
def read(p):
 with p.open() as f:return list(csv.DictReader(f,delimiter='\t'))
sprints=read(root/'SPRINTS.tsv');scope=read(root/'SPRINT-SCOPE.tsv');ops=read(root/'FILE-OPERATIONS.tsv');source=read(root.parent/'final-state-r2/FILE-STATE.tsv');by={x['id']:x for x in sprints};assert len(by)==35
assert len(ops)==len(source)
for a,b in zip(ops,source):
 assert all(a[k]==b[k] for k in b)
 if b['action']!='retain':assert a['primary_sprint'] in by
for s in sprints:
 text=(root/'cards'/f"{s['id']}.md").read_text();assert 'status: specified-not-authorized' in text and 'sdd-kit-3/AGENTS.md' in text
 for d in s['prerequisites'].split(','):
  if d:assert d in by and d in text
known={(x['repository'],x['current_path'],x['target_repository'],x['target_path']) for x in source}
for x in scope:assert (x['repository'],x['current_path'],x['target_repository'],x['target_path']) in known and x['sprint'] in by
for x in read(root.parent/'final-state-r2/RESOURCE-EDITS.tsv'):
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
checks=read(root/'CHECKPOINTS.tsv');assert collections.Counter(x['checkpoint'] for x in checks)=={'R2-057':5,'R2-065':3}
for x in checks:assert x['pending_owner'] in by and x['pending_owner'] not in anc[x['checkpoint']]
for x in read(root/'RESTORATION-CHECKS.tsv'):
 now=(base/x['repository']/x['current_path']).read_bytes()
 old=subprocess.check_output(['git','-C',str(base/x['historical_repository']),'show',x['revision']+':'+x['historical_path']])
 assert now==old and hashlib.sha256(now).hexdigest()==x['sha256']
print('PASS: 35 cards; unchanged architecture destinations; complete action/resource assignment; acyclic and ordered shared writers; explicit checkpoint artifacts; 18 historical blob matches.')

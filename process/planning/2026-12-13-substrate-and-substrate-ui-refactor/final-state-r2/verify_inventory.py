from pathlib import Path
import csv,collections,json,tomllib,configparser,subprocess
r=Path('worktrees/modular-refactor/substrate-ui/process/planning/2026-12-13-topology-refactor-assessment');o=r/'final-state-r2'
def table(name):
 with (o/name).open() as f:return list(csv.DictReader(f,delimiter='\t'))
rows=table('FILE-STATE.tsv'); targets={(x['target_repository'],x['target_path']) for x in rows if x['target_path']}
assert len(targets)==sum(bool(x['target_path']) for x in rows)
base=r.parents[3]
for repo in ['substrate','substrate-ui']:
 expected=set(subprocess.check_output(['git','-C',str(base/repo),'ls-files'],text=True).splitlines())
 found=[x['current_path'] for x in rows if x['repository']==repo and x['current_path']]
 assert len(found)==len(set(found)) and set(found)==expected,repo
for x in table('RESOURCE-EDITS.tsv'):assert (x['repository'],x['target_file']) in targets,x
for x in table('RESOURCE-COPIES.tsv'):
 assert (x['target_repository'],x['target_path']) in targets
 assert (base/x['source_repository']/x['source_path']).is_file()
assert sum(len((base/x['source_repository']/x['source_path']).read_text().splitlines()) for x in table('RESOURCE-COPIES.tsv'))==1200
assert not any(repo=='substrate' and path.startswith('src/substrate/language/') for repo,path in targets)
assert not any(repo=='substrate-ui' and path.startswith('session/') for repo,path in targets)
assert ('substrate-ui','topologies/session/bus.py') in targets
assert ('substrate-ui','topologies/session/events.py') in targets
for name in ['best_of_n_verified','fanout_review','research_sweep']:
 assert ('substrate','src/substrate/examples/'+name+'.py') in targets
 assert ('substrate-ui','topologies/'+name+'.py') not in targets
for x in table('MODULE-MOVES.tsv'):assert (x['target_repository'],x['target_path']) in targets,x
for x in table('REFERENCE-UPDATES.tsv'):assert not x['target_path'] or (x['target_repository'],x['target_path']) in targets,x
assert ('substrate-ui','harness/observation/observe.py') in {(x['repository'],x['current_path']) for x in rows if x['action']=='edit_contract'}
tomllib.loads((o/'substrate-import-contracts.toml').read_text()); c=configparser.ConfigParser();c.read(o/'ui-import-contracts.ini')
from importlinter.contracts.layers import LayerField
for section in c.sections():
 if c.get(section,'type',fallback='')=='layers':
  for line in c.get(section,'layers').splitlines():
   if line.strip():LayerField().parse(line.strip())
print('PASS: complete coverage, unique destinations, resources, data copies, ownership and contract syntax.')

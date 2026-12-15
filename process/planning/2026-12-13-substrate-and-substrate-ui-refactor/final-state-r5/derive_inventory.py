# Historical baseline derivation; current execution-edition corrections are materialized in the TSVs.
# Do not regenerate current tables from this baseline-only derivation.
from pathlib import Path
import subprocess,csv,re,collections,json,ast
base=Path('/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor')
out=base/'substrate-ui/process/planning/2026-12-13-substrate-and-substrate-ui-refactor/final-state-r3'
out.mkdir(exist_ok=True)
tracked={r:subprocess.check_output(['git','-C',str(base/r),'ls-files'],text=True).splitlines() for r in ['substrate','substrate-ui']}
kernel={
'__init__.py':'runtime/__init__.py','bus.py':'bus.py','producer.py':'producer/definition.py','envelope.py':'event.py','view.py':'view/definition.py','route.py':'route.py','trigger.py':'trigger.py','topology.py':'topology/definition.py','registration.py':'topology/registration.py','termination.py':'termination/policy.py',
'constants.py':'_support/limits.py','encoding.py':'_support/encoding.py','errors.py':'_support/errors.py','kinds.py':'_support/kinds.py','names.py':'_support/names.py','protocols.py':'_support/contracts.py',
'supervisor.py':'runtime/producer_supervisor.py','firing.py':'runtime/trigger_firing.py','subscription_index.py':'runtime/subscription_index.py','producer_input.py':'runtime/producer_input.py','payload_resolution.py':'runtime/payload_resolution.py','lifecycle.py':'runtime/lifecycle_events.py','external_event.py':'runtime/external_event.py','run_manifest.py':'runtime/run_manifest.py','run_finalisation.py':'runtime/run_finalisation.py','run_result.py':'runtime/run_result.py','run_start.py':'runtime/run_start.py','run_terminator.py':'runtime/run_terminator.py','runtime.py':'runtime/execution.py'}
newdefs={
'substrate':{'src/substrate/_support/__init__.py':'Empty package marker; no eager imports.', 'src/substrate/topology/__init__.py':'Export Topology, Fragment, Initial and TopologyBuilder.', 'src/substrate/topology/builder.py':'Typed incremental assembly producing the existing Topology value.', 'src/substrate/producer/__init__.py':'Export existing Producer, Body and ContextBody; preserve root exports.', 'src/substrate/view/__init__.py':'Export View and standard view constructors.', 'src/substrate/predicate/__init__.py':'Export Predicate and existing predicate recipes.', 'src/substrate/installation/__init__.py':'Package marker for installation configuration.', 'src/substrate/evaluation/__init__.py':'Package marker for existing evaluation result formats; optional, not orchestrator core.', 'src/substrate/context.py':'Move Ctx from trigger.py; shared by Predicate and Trigger.', 'src/substrate/termination/__init__.py':'Re-export policy types and standard recipes.', 'src/substrate/topologies/__init__.py':'Empty package marker; topologies imported explicitly.', 'docs/architecture/topology-and-runtime.md':'Public concept-to-code explanation and append cycle.', 'docs/architecture/public-api-migration.md':'Old/new module paths and accepted source compatibility break.', 'tests/topology/test_builder_equivalence.py':'Builder/direct equivalence, validation delegation, build isolation.', 'tests/test_installed_public_examples.py':'Built wheel imports and preserved example resources without source checkout or UI; no new demo command.'},
'substrate-ui':{'topologies/__init__.py':'Package for UI-owned topologies; session is the only currently selected member; no eager imports.', '.python-version':'Pin UI development and CI interpreter to 3.14.4, matching bundled PY_VER; change together with parity proof.', 'pyproject.toml':'UI-owned non-packaged uv project; substrate-kernel from ../substrate with editable=false, explicit app and test dependencies.', 'uv.lock':'Resolved UI environment including the local non-editable substrate dependency; generated during implementation.', 'scripts/install-local-substrate.sh':'Refresh the installed local substrate package in UI environment with uv sync --reinstall-package substrate-kernel.', 'tests/test_installed_substrate_boundary.py':'Verify installed distribution origin and run a small topology plus headless session without substrate checkout on import path.', 'topologies/session/bus.py':'Own SESSION_EXTERNAL, SESSION_PREDICATE_BUDGET_US and create_runtime(record_root) using existing public Runtime; no new Bus or runner API.', 'tests/test_sync_kernel.py':'Disposable-bundle wheel update, metadata/provenance, rollback/refusal and restart behavior; never target live app.', 'tests/test_runtime_packaging.py':'Production import-gate excludes renamed test support without pytest; actual UI interpreter parity.', 'docs/architecture/session-and-substrate.md':'Product topology wiring, host capabilities and public substrate boundary.', 'topologies/session/producers.py':'Extract SessionProducers and producer assembly from existing session topology module; retain factory identities.', 'topologies/session/predicates.py':'Extract phase_is, answers_reply, turn_open, final_reply; Keep existing inline trigger conditions and named trigger IDs; extract reusable named predicates without rewriting logic.', 'topologies/session/termination.py':'Extract session_termination and refuse_all_completed from session topology module.'}}
executable_fixtures={('substrate-ui','tests/orchestration/fixtures/session_ci_topology.py'),('substrate-ui','harness/shakeout/fixtures/write_session_shapes.py')}
def frozen_file(repo,p):
 if (repo,p) in executable_fixtures:return False
 return (p.startswith(('process/','runs/','captures/','_deprecated/','.substrate/memory/','docs/specs/','web/vocabulary/signals/versions/')) or '/records/' in p or '/fixtures/' in p or p in ('BLACKBOARD.md','KIT_DIARY.md') or (p.endswith('.md') and ('/history/' in p or Path(p).name.startswith('RUNBOOK-'))))
resource_copies=[]
for folder in ('length_drift_2026-10-12','length_drift_2026-10-12_k299'):
 for name in ('glm-5.2_cloud.jsonl','kimi-k2.7-code_cloud.jsonl'):
  source='process/runs/assays/'+folder+'/'+name
  target='tests/fixtures/language/replies/'+folder+'/'+name
  newdefs['substrate-ui'][target]='Copy bytes from substrate/'+source+'; preserve historical original in place and all 1200-reply assertions.'
  resource_copies.append(('substrate',source,'substrate-ui',target))
example_names=('best_of_n_verified','code_review','research_sweep')
language_scripts=('scripts/language_crosscheck_textstat.py','scripts/language_drift_table.py','scripts/language_window_minimums.py','scripts/build_syllables_cmudict.py')
def cross_destination(repo,p):
 if repo=='substrate':
  if p.startswith('src/substrate/language/'):return ('substrate-ui','topologies/session/language/analysis/'+p[len('src/substrate/language/'):])
  if p.startswith(('tests/language/','docs/language/','tests/fixtures/language/')) or p in language_scripts:return ('substrate-ui',p)
 else:
  prefix='orchestration/applications/'
  if p.startswith(prefix):
   rel=p[len(prefix):]
   if rel in ('fanout_review.py','best_of_n_verified.py','research_sweep.py'):return ('substrate','src/substrate/examples/'+rel)
   if rel.startswith('manifests/') and any(rel[len('manifests/'):].startswith(n+'.') for n in example_names):return ('substrate','src/substrate/examples/'+rel)
  prefix='orchestration/bundles/templates/'
  if p.startswith(prefix) and p[len(prefix):] in tuple(n+'.tmpl.md' for n in example_names):return ('substrate','src/substrate/examples/templates/'+p[len(prefix):])
 return None
def target_repo(repo,p):
 cross=cross_destination(repo,p)
 return cross[0] if cross else repo

def dest(repo,p):
 cross=cross_destination(repo,p)
 if cross:return cross[1]
 if repo=='substrate':
  prefix='src/substrate/'
  root_moves={'views.py':'view/standard.py','joins.py':'topology/join.py','failure.py':'producer/failure.py','composition.py':'producer/embedded.py','replay.py':'record/replay.py','testing.py':'testing_support/assertions.py','home.py':'installation/home.py','assay_format.py':'evaluation/assay_format.py'}
  if p.removeprefix(prefix) in root_moves and p.startswith(prefix):return prefix+root_moves[p[len(prefix):]]
  if p.startswith(prefix+'kernel/log/'):return prefix+'record/'+p.split('kernel/log/',1)[1]
  if p.startswith(prefix+'kernel/'):
   rel=p[len(prefix+'kernel/'):];return prefix+kernel[rel]
  if p==prefix+'predicates.py':return prefix+'predicate/definition.py'
  if p==prefix+'termination.py':return prefix+'termination/recipes.py'
  if p.startswith(prefix+'record_views/'):return prefix+'record/projections/'+p.split('record_views/',1)[1]
  if p.startswith(prefix+'agents/patterns/'):
   rel=p.split('agents/patterns/',1)[1]
   if rel=='__init__.py':return '' # replaced empty package marker
   return prefix+'topologies/'+rel
  if p.startswith(prefix+'agents/tool_loop/'):return prefix+'topologies/tool_loop/'+p.split('agents/tool_loop/',1)[1]
  if p.startswith(prefix+'agents/tools/'):return prefix+'tools/'+p.split('agents/tools/',1)[1]
  if p.startswith(prefix+'agents/testing/'):return prefix+'testing_support/'+p.split('agents/testing/',1)[1]
  if p.startswith(prefix+'agents/'):return prefix+'models/'+p.split('agents/',1)[1]
  if p.startswith('examples/tests/'):return 'tests/examples/'+p[len('examples/tests/'):]
  if p.startswith('examples/'):return prefix+p
 else:
  if p=='orchestration/predicate_budget.py':return '' # constant moves into session bus module; explicit symbol mapping
  if p=='orchestration/vocabulary/events.py':return 'topologies/session/events.py'
  if p=='orchestration/session/__init__.py':return '' # docstring-only marker merges into topology feature package
  if p=='orchestration/session/topology.py':return 'topologies/session/definition.py'
  if p.startswith('orchestration/session/'):return 'topologies/session/'+p[len('orchestration/session/'):]
  if p=='orchestration/sessions.py':return 'topologies/session/service.py'
  if p.startswith('orchestration/applications/'):return 'launch/'+p[len('orchestration/applications/'):]
  if p.startswith('orchestration/'):return 'topologies/session/'+p[len('orchestration/'):]

 return p
rows=[];mods=[]
for repo,paths in tracked.items():
 for p in paths:
  q=dest(repo,p)
  if p.endswith('.py') and q and (p!=q or target_repo(repo,p)!=repo):
   def mod(x):
    x=x.removeprefix('src/').removesuffix('.py');return x.removesuffix('/__init__').replace('/','.')
   mods.append((repo,mod(p),mod(q),p,q))
  frozen=frozen_file(repo,p)
  action='retain'
  reason='Preserve current file and behavior.'
  if not q:action='remove_empty_marker';reason='Empty or docstring-only marker replaced by named target package marker; no executable definition removed.'
  elif q!=p or target_repo(repo,p)!=repo:action='move';reason='Named architectural home; preserve definitions and data, update live consumers.'
  elif frozen:reason='Historical record, capture or fixture: preserve bytes; do not rewrite to conceal compatibility changes.'
  rows.append([repo,p,q,action,reason])
mods.extend([('substrate','substrate.agents.patterns','substrate.topologies','src/substrate/agents/patterns/__init__.py','src/substrate/topologies/__init__.py'),('substrate-ui','orchestration.session','topologies.session','orchestration/session/__init__.py','topologies/session/__init__.py')])
mods.append(('substrate-ui','orchestration.predicate_budget','topologies.session.bus','orchestration/predicate_budget.py','topologies/session/bus.py'))
# Matching source strings is a finite change-scope index, not a claim of semantic equivalence.
references=[]
tokens=[(a,b) for _,a,b,_,_ in mods if a!=b]
tokens.extend([('orchestration','topologies.session'),('substrate.kernel','substrate'),('substrate.agents','substrate.models'),('examples/','src/substrate/examples/'),('../substrate/.venv','.venv'),('uv run --project ../substrate','uv run --project .'),('sourceSubstrateRoot','sourceUiRoot')])
tokens.sort(key=lambda x:len(x[0]),reverse=True)
pat=re.compile('|'.join(re.escape(a) for a,b in tokens))
for row in rows:
 repo,p,q,action,reason=row
 if frozen_file(repo,p):continue
 f=base/repo/p
 if not f.is_file() or f.stat().st_size>2_000_000:continue
 try:txt=f.read_text()
 except (UnicodeDecodeError,OSError):continue
 hits=set(pat.findall(txt))
 if p.endswith('.py'):
  try:
   tree=ast.parse(txt)
  except SyntaxError:
   tree=None
  oldmod=p.removeprefix('src/').removesuffix('.py').replace('/','.')
  package=oldmod.removesuffix('.__init__') if p.endswith('/__init__.py') else oldmod.rpartition('.')[0]
  changedmods={old:new for _,old,new,_,_ in mods}
  changedmods.update({'orchestration.session':'topologies.session','substrate.agents.patterns':'substrate.topologies'})
  if tree:
   for node in ast.walk(tree):
    names=[]
    if isinstance(node,ast.Import):names=[a.name for a in node.names]
    elif isinstance(node,ast.ImportFrom):
     if node.level:
      parts=package.split('.')
      head='.'.join(parts[:len(parts)-node.level+1])
      module='.'.join(x for x in [head,node.module] if x)
     else:module=node.module or ''
     names=[module]+[module+'.'+a.name for a in node.names]
    for candidate in names:
     if candidate in changedmods:hits.add('resolved-import:'+candidate)
 hits=sorted(hits)
 if hits:
  references.append([repo,p,q,'; '.join(hits)])
  if action=='retain':row[3]='edit_references';row[4]='Update live module/path references; preserve unrelated implementation and assertions.'
for repo,items in newdefs.items():
 for p,role in items.items():
  assert p not in tracked[repo],p
  rows.append([repo,'',p,'create',role])
# Splits within existing moves are explicit in symbol ledger / target document.
for repo,p,q,action,reason in rows:
 if repo=='substrate' and p=='src/substrate/kernel/trigger.py':
  row=next(r for r in rows if r[0]==repo and r[1]==p);row[3]='move_and_split';row[4]='Trigger/policies stay trigger.py; Ctx -> context.py; Predicate -> predicate/definition.py.'
for row in rows:
 if row[0]=='substrate-ui' and row[1] in ('orchestration/session/topology.py','orchestration/session/views.py','orchestration/session/trigger_inputs.py'):
  row[3]='move_and_split'
  row[4]+=' Extract the exact named symbols listed in SYMBOL-MOVES.tsv; preserve inline condition behavior and declared trigger IDs.'
for row in rows:
 if row[0]=='substrate-ui' and row[1]=='orchestration/predicate_budget.py':
  row[3]='merge_symbols';row[4]='Move SESSION_PREDICATE_BUDGET_US unchanged into topologies/session/bus.py; no constant removed.'
 if row[0]=='substrate-ui' and row[1]=='orchestration/turns/threads.py':
  row[3]='move_and_split';row[4]+=' Existing Runtime construction becomes create_runtime(record_root) in session bus.py; thread/task ownership stays here.'
# Named existing files requiring changes even if lexical scan misses them.
mandatory={'substrate':['pyproject.toml','uv.lock','src/substrate/__init__.py','README.md'], 'substrate-ui':['package.json','substrate_boundary.py','electron/main/daemon_process.ts','scripts/fetch-python-runtime.sh','harness/observation/observe.py','harness/observation/shared_store_launch.py','scripts/sync-kernel.sh','.github/workflows/ci.yml','.coveragerc','tests/test_store_compatibility.py','tests/test_observation_tool.py','tests/orchestration/test_modules_import_alone.py','tests/test_language_in_child_722.py','.gitignore']}
for r in rows:
 if r[1] in mandatory.get(r[0],[]) and r[3]=='retain':r[3]='edit_contract';r[4]='Target exports, command registration, packaging or boundary contract as specified in TARGET.'
seen=collections.Counter((target_repo(r[0],r[1]),r[2]) for r in rows if r[2]);dups=[k for k,v in seen.items() if v>1];assert not dups,dups
# Explicit bound-method consumers, not unrelated same-spelled functions.
for row in rows:
 if row[0]=='substrate' and row[1] in ['src/substrate/kernel/runtime.py','src/substrate/kernel/supervisor.py','src/substrate/kernel/run_terminator.py','src/substrate/kernel/bus.py']:
  row[4]+=' Apply only Bus-bound method names from SYMBOL-MOVES.tsv; preserve unrelated same-spelled functions.'
assert len([r for r in rows if r[1]])==sum(map(len,tracked.values()))
for name,header,data in [('RESOURCE-COPIES.tsv',['source_repository','source_path','target_repository','target_path'],resource_copies),('FILE-STATE.tsv',['repository','current_path','target_path','action','reason','target_repository'],[r+[target_repo(r[0],r[1])] for r in rows]),('MODULE-MOVES.tsv',['repository','old_module','new_module','current_path','target_path','target_repository'],[list(r)+[target_repo(r[0],r[3])] for r in mods]),('REFERENCE-UPDATES.tsv',['repository','current_path','target_path','matched_old_references','target_repository'],[r+[target_repo(r[0],r[1])] for r in references])]:
 with (out/name).open('w') as f:w=csv.writer(f,delimiter='\t');w.writerow(header);w.writerows(data)
lines=['# Exact target file listing','', 'Source, product and example files below. FILE-STATE.tsv enumerates every other retained or edited tracked file, including tests, configuration, documentation and historical data. No wildcard decides a destination.','']
for repo in tracked:
 lines+=['## '+repo,'','```text']
 for p in sorted(r[2] for r in rows if target_repo(r[0],r[1])==repo and r[2] and (r[2].startswith('src/substrate/') if repo=='substrate' else not r[2].startswith(('process/','runs/','captures/','_deprecated/','tests/','docs/','.github/')))):
  lines.append(p)
 lines+=['```','']
(out/'TREE.md').write_text('\n'.join(lines))
summary={'baseline':{'substrate':subprocess.check_output(['git','-C',str(base/'substrate'),'rev-parse','HEAD'],text=True).strip(),'substrate-ui':subprocess.check_output(['git','-C',str(base/'substrate-ui'),'rev-parse','HEAD'],text=True).strip()},'tracked':{k:len(v) for k,v in tracked.items()},'actions':dict(collections.Counter(r[3] for r in rows)),'module_moves':len(mods),'reference_files':len(references),'new_files':sum(map(len,newdefs.values())),'duplicate_destinations':len(dups),'cross_repository_moves':sum(bool(r[1]) and target_repo(r[0],r[1])!=r[0] for r in rows)}
(out/'COVERAGE.json').write_text(json.dumps(summary,indent=2)+'\n')
print(json.dumps(summary,indent=2))

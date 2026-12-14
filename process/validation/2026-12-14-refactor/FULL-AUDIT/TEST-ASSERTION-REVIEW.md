# Baseline test assertion preservation

AST comparison of changed existing Python tests/fixture modules found eleven files with assertion changes before the final trigger regression was added. Full removed/added ASTs are in test-assertion-deltas.json; no changed test lost assertion count.

Six deltas are path/owner discovery updates: coding-flow no-repr scan, session trigger-name root set, independent module discovery, complexity/dead-code roots, and server fault root classification. Resource catalog/bundle/wizard tests retain their prior assertions and add duplicate/order/owner coverage. Shipped manifests replace four-name subset inclusion with exact five-name ordered equality, including the existing pair_coding entry; test_discovery reports the corresponding descriptive test rename, not deleted coverage. Shared-store tests replace the obsolete shared-interpreter assertion with separate expected interpreters and add origin/stale/editable/source-injection rejection checks.

The trigger grouping adds eight fresh-process import-order cases to the existing typed-topology test file and preserves its prior assertions. Installed-boundary test changes add canonical provenance/build-input/revision/metadata checks and retain stale-byte rejection. No existing behavior assertion was relaxed to accept editor baseline failures or cloud-model noncompliance; those raw failures remain separately recorded.

This is AST/source review, not a substitute for running the selections: source trigger/runtime28, final public21, installed/session85 (then8 after the facade spelling correction), and checker/discovery54 all passed as their receipts state.

---
id: UI-HIDDEN
status: active
epic: E6
owner: supervisor
prerequisites: R3-063
---

# UI-HIDDEN — optional visual monitoring
Scope: isolated Electron windows remain hidden by default; SUBSTRATE_TEST_SHOW_WINDOWS=1 enables passive monitoring. Native desktop tests require SUBSTRATE_TEST_DESKTOP=1. Preserve normal app behavior and signal vocabulary.
Context: electron/main/windows/create_window.ts; harness/library/launch.ts; harness/library/app_environment.ts; direct launchers; run_gates.ts; gate_index.ts.
Artifact contract: TypeScript compiles; launch environment unit test passes; real hidden app accepts DOM input and captures nonempty pixels, remains invisible/unfocused before and after. Native desktop tests reported skipped, never passed when not run.
Signal contract: existing WINDOW_OPENED and WINDOW_CLOSED in runtime trace; no new tags.
Observation contract: launch source app in temporary isolated state; type into workspace input; screenshot renderer; query BrowserWindow native visibility/focus; close app and retain trace evidence.

Review-driven closeout: editor_resize asserts every native window matches the chosen mode without changing layout assertions; isolated startup/backend/renderer/file-picker dialogs use a cancellable adapter with stderr diagnostics in dialogs.ts, installed only for test isolation by application.ts. Explicit test responses can replace adapter methods. DevTools opens without activation when isolated. Verify hidden error/message/folder operations plus existing lifecycle and resize gates.

Native probe scope: startup_timing (single-instance startup behavior) and two_installs (installed-app coexistence and OS capture) require explicit SUBSTRATE_TEST_DESKTOP=1, both directly and through run_gates. This preserves real native checks instead of disabling single-instance behavior through hidden isolation.

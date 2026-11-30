# Sprint 552 — the language tab gets the kill switch

```yaml
---
id: 552
status: closed
status_note: 2026-11-29. languageEnabled field on Snapshot (types.ts + useController.ts default + app_inputs.spec.ts fixture); four snapshot defaults; attach reads manifest.language; setLanguage(on) PATCHes /api/session/<id> {language}; LanguageLens header gets a "language on/off" toggle. Two files beyond the card (useController.ts, app_inputs.spec.ts) carried the required field after tsc flagged them. Graded by re-run: npm run build 0 (tsc + eslint + vite), npm run test:unit 268 pass / 0 fail. The builder left a duplicate languageEnabled key and the attach read + toggle unfinished; the supervisor completed them and fixed the dup.
phase: language-kill-switch
pass_kind: functional
depends_on: [550, 551]
plan: process/planning/2026-11-29-record-read-stalls/RESEARCH-2026-11-29-language-kill-switch.md
---
```

## scope

One control in the language tab that toggles the language module on and off. The switch reads the server's `language` flag (sprint 550/551) and PATCHes it; the controller carries the flag in its snapshot. Files: `web/vm/types.ts`, `web/vm/session_controller.ts`, `web/app/LanguageLens.tsx`. The existing `/language off/on` slash command stays as it is (it hides the bar-line shifts, a display toggle); this switch is the kill switch, and the two are distinct.

## exact edits

1. **Snapshot field.** In `web/vm/types.ts`, after the `languageOff: boolean;` field (near line 244), add:

```ts
  /** Sprint 552 — the kill switch: the server's `language` flag. False means the language
   *  module is off (no per-turn LanguageProfile write, /language answers empty). */
  languageEnabled: boolean;
```

2. **Snapshot defaults.** In `web/vm/session_controller.ts`, the snapshot literal defaults appear in four places (near lines 223, 672, 930, 1032), each with `languageOff: false,` and `languageClearedSeq: -1,`. At each of the four, add `languageEnabled: true,` right after `languageOff: false,`.

3. **Attach reads the flag.** In `session_controller.ts`, the attach manifest read (near line 967) types the response inline and then patches the snapshot (near line 995). Two edits:

   a. Add `language?: boolean;` to the inline response type (the `fetchJson<{...}>` type argument, near line 967).

   b. In the `this.patch({...})` call that follows (near line 995), add `languageEnabled: manifest.language ?? true,` alongside `handoff: manifest.handoff ?? null,`.

4. **Controller toggle.** In `web/vm/session_controller.ts`, add a method after `setControl` (near line 1411):

```ts
  /** Sprint 552 — the language kill switch. PATCH /api/session/<id> {language}. The server's
   *  flag stops the per-turn LanguageProfile write and makes /language answer empty; the next
   *  turn's topology reads it. */
  async setLanguage(on: boolean): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) return;
    const result = await this.client.fetchJson<{ language?: boolean }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { language: on } },
    );
    if (!result.ok) { this.controlRow(`language not changed: ${result.detail}`, true); return; }
    this.patch({ languageEnabled: result.data.language ?? on });
    this.controlRow(`language ${on ? "on" : "off"}; it applies from the next turn`, false);
  }
```

5. **The tab switch.** In `web/app/LanguageLens.tsx`, the controller is reached the same way `MetaView.tsx` does it (window `__vm.get(paneId)`). Add that access and a toggle in the lens header row (inside the `display:flex` row at the top, after the view tabs `</span>`). Exact:

   a. At the top of the component body, after `const viewNow = ...`, add:

```tsx
  const vm = (window as unknown as { __vm?: { get?(id: number): { snapshot?(): { languageEnabled?: boolean }; setLanguage?(on: boolean): void } | null } }).__vm;
  const ctl = vm?.get?.(paneId) ?? null;
  const enabled = ctl?.snapshot?.().languageEnabled ?? true;
```

   b. In the header row (the `display:"flex", gap:12, padding:"0 0 8px"` div), after the closing `</span>` of the view-tabs block, add:

```tsx
        <span style={{ marginLeft: 6, cursor: "pointer", color: enabled ? ON : OFF, border: "1px solid rgba(255,255,255,.09)", borderRadius: 4, padding: "2px 9px" }}
          onClick={() => ctl?.setLanguage?.(!enabled)}
          title="kill switch: stop the language module measuring and reading this session">{enabled ? "language on" : "language off"}</span>
```

   Do NOT change the stream tabs, the view tabs, or the lens geometry.

## prerequisites

- 550 (`SessionManifest.language`, `SessionRegistry.set_language`).
- 551 (PATCH accepts `language`; server reads the flag and gates `/language`).

## context_files

- `web/vm/types.ts` (the `Snapshot` interface, near 238)
- `web/vm/session_controller.ts` (the four snapshot defaults, the attach read near 967, `setControl` near 1386, the patch near 995)
- `web/app/LanguageLens.tsx` (whole file)
- `web/app/MetaView.tsx` (the `controller` accessor at lines 35-39, the pattern to copy)

## signal contract

### Emits
No new tags. No record change.

### Invariants
- The switch PATCHes the server flag; the snapshot reflects the server's reply.
- The slash command `/language off/on` is untouched (it remains the bar-line display toggle).

## artifact contract

### Files modified
- `web/vm/types.ts`
- `web/vm/session_controller.ts`
- `web/app/LanguageLens.tsx`

### Content assertions
- `Snapshot` has `languageEnabled: boolean`.
- `session_controller.ts` has `setLanguage(on)` and the four defaults carry `languageEnabled: true`.
- `LanguageLens.tsx` renders a "language on"/"language off" toggle that calls `setLanguage`.

### Command exit codes
- `npm run build` returns 0 (tsc + eslint + vite).
- `npm run test:unit` returns 0 (vocabulary parity + the client specs).

## observation contract

- The lens header shows "language on" when the session's flag is true, "language off" when false.
- Clicking it PATCHes `/api/session/<id>` with `{language: <flipped>}` and the label flips after the server acks.

## done criteria

The language tab shows a working kill switch that PATCHes the server flag and reflects it; build and unit tests clean.

## notes

The controller accessor is `window.__vm.get(paneId)`, as `MetaView.tsx:35-39` does it; `LanguageLens` does not currently reach it, so the accessor is new here. `languageEnabled` defaults `true` everywhere so a pane with no session still shows "on".

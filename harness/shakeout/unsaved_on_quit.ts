// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// D8 source Electron regression for Save, Discard and Cancel on quit, close and View Reload.

import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { Signal } from "../../electron/signals.gen";
import { bindPaneAsUser } from "../library/binding";
import { closeWithin, launchArgs } from "../library/launch";
import { firstTurn, openEditor, openFile, paneState } from "../library/pane_driving";
import { backendPids } from "../library/process_lookup";
import { scratchRepository } from "../library/scratch_repository";
import { writtenRecords } from "../library/trace_reading";
import { waitForApp } from "../library/window_reading";

const actions = ["quit", "close", "reload"] as const;
const choices = ["Cancel", "Save", "Discard"] as const;
type Action = (typeof actions)[number];
type Choice = (typeof choices)[number];
type Scenario = { action: Action; choice: Choice };
const scenarios = actions.flatMap((action) => choices.map((choice) => ({ action, choice })));
const scenarioName = ({ action, choice }: Scenario) => `${action}:${choice.toLowerCase()}`;
const filename = "lifecycle.txt";
const startingLines = ["original first line", "original second line", ""];
const editedLines = ["edited first line", startingLines[1], ""];
const deadline = 15_000;

type Observation =
  | { event: "prompt"; parent: number | null; options: Electron.MessageBoxOptions }
  | { event: "window-closed" | "navigation-started" | "navigation-finished"; disk: string }
  | { event: "trigger" }
  | { event: "driver-error"; message: string };

function readObservations(file: string): Observation[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Observation);
}

async function bounded<Value>(operation: Promise<Value>, description: string): Promise<Value> {
  const controller = new AbortController();
  try {
    return await Promise.race([
      operation,
      pause(deadline, undefined, { signal: controller.signal }).then(() => {
        throw new Error(`${description} exceeded ${deadline} ms`);
      }),
    ]);
  } finally {
    controller.abort();
  }
}

async function requestAction(
  application: ElectronApplication,
  windowId: number,
  scenario: Scenario,
  file: string,
  destination: string,
): Promise<void> {
  await bounded(
    application.evaluate(
      ({ app, BrowserWindow, dialog, Menu }, input) => {
        const { appendFileSync, existsSync, readFileSync } = process.getBuiltinModule("node:fs");
        const window = BrowserWindow.fromId(input.windowId);
        if (!window) throw new Error("the edited BrowserWindow is missing");
        const observer = {
          record(observation: Observation) {
            appendFileSync(input.destination, JSON.stringify(observation) + "\n");
          },
          boundary(event: "window-closed" | "navigation-started" | "navigation-finished") {
            observer.record({ event, disk: readFileSync(input.file).toString("hex") });
          },
        };
        const contents = window.webContents;
        window.once("closed", () => observer.boundary("window-closed"));
        contents.on("did-start-navigation", (details) => {
          if (details.isMainFrame && !details.isSameDocument)
            observer.boundary("navigation-started");
        });
        contents.on("did-finish-load", () => observer.boundary("navigation-finished"));
        dialog.showMessageBox = ((
          parentOrOptions: Electron.BrowserWindow | Electron.MessageBoxOptions,
          suppliedOptions?: Electron.MessageBoxOptions,
        ) => {
          const options = suppliedOptions ?? (parentOrOptions as Electron.MessageBoxOptions);
          const parent = suppliedOptions ? (parentOrOptions as Electron.BrowserWindow).id : null;
          observer.record({ event: "prompt", parent, options });
          const choice = existsSync(input.destination + ".cleanup")
            ? "Discard"
            : input.scenario.choice;
          const response = options.buttons?.findIndex((button) => button === choice) ?? -1;
          return Promise.resolve({
            response: response >= 0 ? response : (options.cancelId ?? 0),
            checkboxChecked: false,
          });
        }) as typeof dialog.showMessageBox;

        setImmediate(() => {
          try {
            observer.record({ event: "trigger" });
            if (input.scenario.action === "quit") app.quit();
            else if (input.scenario.action === "close") window.close();
            else {
              const view = Menu.getApplicationMenu()?.items.find((item) => item.label === "View");
              const reload = view?.submenu?.items.find(
                (item) =>
                  item.role === "reload" || item.id === "menu-reload" || item.label === "Reload",
              );
              if (!reload) throw new Error("View Reload is missing from the application menu");
              const click = reload.click as unknown as (
                event: Electron.KeyboardEvent,
                target: Electron.BrowserWindow,
                contents: Electron.WebContents,
              ) => void;
              click.call(reload, {}, window, contents);
            }
          } catch (error) {
            observer.record({ event: "driver-error", message: String(error) });
          }
        });
      },
      { windowId, scenario, file, destination },
    ),
    "dispatching the lifecycle request",
  );
}

async function documentAt(page: Page) {
  return page.evaluate((name) => {
    const host = document.querySelector(`[data-editor-code="${name}"]`);
    const lines = host?.shadowRoot?.querySelectorAll(".cm-line");
    const text = lines?.length ? Array.from(lines, (line) => line.textContent).join("\n") : null;
    return {
      load: performance.timeOrigin,
      active: Boolean(document.querySelector(`[data-editor-tab="${name}"][data-active="1"]`)),
      dirty: Boolean(document.querySelector(`[data-editor-tab-unsaved="${name}"]`)),
      text,
    };
  }, filename);
}

function lifecycleTrace(state: string, windowId: number) {
  type Record = { name: Signal; wall: string; window_id: number | null; payload: object };
  const wanted = new Set([
    Signal.WINDOW_BOOTED,
    Signal.FILE_WRITTEN,
    Signal.WINDOW_CLOSED,
    Signal.APP_QUIT_REQUESTED,
    Signal.SERVER_EXITED,
    Signal.APP_QUIT_COMPLETED,
  ]);
  return [`window-${windowId}.jsonl`, "main.jsonl", "server.jsonl"]
    .flatMap((file) => writtenRecords<Record>({ state }, file))
    .filter((record) => wanted.has(record.name))
    .sort((left, right) => left.wall.localeCompare(right.wall));
}

async function stopOwnedApplication(
  application: ElectronApplication | undefined,
  state: string,
  observationFile: string,
) {
  if (application) {
    writeFileSync(observationFile + ".cleanup", "");
    await closeWithin(application, 3_000);
  }
  for (const processId of backendPids(state)) {
    try {
      process.kill(processId, "SIGKILL");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
  }
}

async function editFixture(
  application: ElectronApplication,
  repository: string,
  state: string,
  original: Buffer,
) {
  const page = await application.firstWindow({ timeout: 30_000 });
  page.setDefaultTimeout(deadline);
  await waitForApp(page, deadline);
  await bindPaneAsUser(page, "deterministic", { folder: repository });
  await firstTurn(page, 1);
  const pane = await bounded(paneState(page, 1), "reading the session");
  assert(pane?.workspacePath && pane.sessionId, "the deterministic session has no workspace");
  const workspace = relative(repository, pane.workspacePath);
  assert(
    (!isAbsolute(workspace) && workspace !== ".." && !workspace.startsWith("../")) ||
      pane.workspacePath.startsWith(state + "/"),
    `workspace escaped the scenario's scratch directories: ${pane.workspacePath}`,
  );
  const file = join(pane.workspacePath, filename);
  await bounded(openEditor(page), "opening the editor");
  await openFile(page, pane.workspacePath, filename);
  const clean = await bounded(documentAt(page), "reading the original editor text");
  assert.deepEqual(clean, {
    load: clean.load,
    active: true,
    dirty: false,
    text: startingLines.join("\n"),
  });
  const editor = page.locator(`[data-editor-code="${filename}"] .cm-content`);
  await editor.locator(".cm-line").first().click();
  await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowLeft" : "Home");
  await page.keyboard.press(process.platform === "darwin" ? "Shift+Meta+ArrowRight" : "Shift+End");
  await page.keyboard.type(editedLines[0]);
  await page.locator(`[data-editor-tab-unsaved="${filename}"]`).waitFor({ state: "visible" });
  const before = await bounded(documentAt(page), "reading the dirty editor text");
  assert.deepEqual(before, { ...clean, dirty: true, text: editedLines.join("\n") });
  assert.deepEqual(readFileSync(file), original, "disk changed before the lifecycle request");
  return { page, file, before: { ...before, sessionId: pane.sessionId } };
}

function actionCompleted(child: ChildProcess, action: Action, observations: Observation[]) {
  if (action === "quit") return child.exitCode !== null || child.signalCode !== null;
  const boundary = action === "close" ? "window-closed" : "navigation-finished";
  return observations.some((entry) => entry.event === boundary);
}

async function observeAction(child: ChildProcess, scenario: Scenario, observationFile: string) {
  const observationDeadline = Date.now() + deadline;
  let cancelAnsweredAt: number | undefined;
  let completed = false;
  let observations: Observation[] = [];
  while (Date.now() < observationDeadline) {
    observations = readObservations(observationFile);
    const driverError = observations.find((entry) => entry.event === "driver-error");
    if (driverError) throw new Error(driverError.message);
    completed = actionCompleted(child, scenario.action, observations);
    if (completed) break;
    if (scenario.choice === "Cancel" && observations.some((entry) => entry.event === "prompt")) {
      cancelAnsweredAt ??= Date.now();
      if (Date.now() - cancelAnsweredAt >= 1_000) break;
    }
    await pause(25);
  }
  assert(
    observations.some((entry) => entry.event === "trigger"),
    "lifecycle request never ran",
  );
  return completed;
}

function promptFailures(observations: Observation[], windowId: number, completed: boolean) {
  const prompts = observations.filter((entry) => entry.event === "prompt");
  const prompt = prompts[0];
  if (!prompt)
    return [
      completed
        ? "action completed without an unsaved-edits prompt"
        : "no unsaved-edits prompt observed",
    ];
  const failures: string[] = [];
  const { buttons, title, message, detail } = prompt.options;
  if (prompts.length !== 1) failures.push(`expected one prompt, got ${prompts.length}`);
  if (prompt.parent !== windowId) failures.push("prompt was not parented to the edited window");
  if (![title, message, detail].some((text) => text?.includes(filename)))
    failures.push("prompt did not name the edited file");
  if (buttons?.length !== choices.length || !choices.every((choice) => buttons.includes(choice)))
    failures.push("prompt did not offer Save, Discard and Cancel");
  return failures;
}

type EditorDocument = Awaited<ReturnType<typeof documentAt>> & { sessionId: string | null };

function cancelFailures(
  completed: boolean,
  observations: Observation[],
  before: EditorDocument,
  after: EditorDocument | null,
) {
  const failures: string[] = [];
  if (
    completed ||
    observations.some(
      (entry) => entry.event === "navigation-started" || entry.event === "window-closed",
    )
  )
    failures.push("Cancel did not stop the requested action");
  if (
    !after ||
    !after.active ||
    !after.dirty ||
    after.load !== before.load ||
    after.text !== before.text ||
    after.sessionId !== before.sessionId
  )
    failures.push("Cancel did not preserve the same dirty document and exact editor text");
  return failures;
}

interface Outcome {
  scenario: Scenario;
  completed: boolean;
  observations: Observation[];
  before: EditorDocument;
  after: EditorDocument | null;
  disk: Buffer;
  expectedDisk: Buffer;
}

function outcomeFailures(outcome: Outcome) {
  const { scenario, completed, observations, before, after, disk, expectedDisk } = outcome;
  const failures: string[] = [];
  if (!disk.equals(expectedDisk)) failures.push("disk bytes differ from the expected result");
  if (scenario.choice === "Cancel")
    return failures.concat(cancelFailures(completed, observations, before, after));

  if (!completed) failures.push("the requested action did not complete");
  const event = scenario.action === "reload" ? "navigation-started" : "window-closed";
  const boundary = observations.find(
    (entry): entry is Extract<Observation, { disk: string }> =>
      entry.event === event && "disk" in entry,
  );
  if (!boundary || boundary.disk !== expectedDisk.toString("hex"))
    failures.push("disk bytes at the action boundary differ from the expected result");
  const prompt = observations.find((entry) => entry.event === "prompt");
  if (prompt && boundary && observations.indexOf(prompt) > observations.indexOf(boundary))
    failures.push("the prompt followed the action boundary");
  return failures;
}

function writeFailures(
  choice: Choice,
  sessionId: string,
  trace: ReturnType<typeof lifecycleTrace>,
) {
  const writes = trace.filter((entry) => entry.name === Signal.FILE_WRITTEN);
  if (choice !== "Save") return writes.length ? ["unexpected FILE_WRITTEN"] : [];
  return writes.some(
    (entry) => "session_id" in entry.payload && entry.payload.session_id === sessionId,
  )
    ? []
    : ["no FILE_WRITTEN for the edited session"];
}

async function survivingDocument(
  page: Page,
  scenario: Scenario,
  completed: boolean,
  observationFile: string,
) {
  if (completed && scenario.action === "reload")
    await waitForApp(page, deadline).catch(() => undefined);
  const observations = readObservations(observationFile);
  const windowSurvived =
    !page.isClosed() && !observations.some((entry) => entry.event === "window-closed");
  const after = !windowSurvived
    ? null
    : await bounded(documentAt(page), "reading the surviving document").catch(() => null);
  const sessionAfter = after
    ? await bounded(paneState(page, 1), "reading the surviving session").catch(() => null)
    : null;
  const afterDocument = after && { ...after, sessionId: sessionAfter?.sessionId ?? null };
  return { observations, windowSurvived, afterDocument };
}

async function runScenario(scenario: Scenario): Promise<boolean> {
  const name = scenarioName(scenario);
  const ending = scenario.choice === "Save" ? "\r\n" : "\n";
  const original = Buffer.from(startingLines.join(ending));
  const edited = Buffer.from(editedLines.join(ending));
  const repository = scratchRepository("unsaved-lifecycle", { files: { [filename]: original } });
  const launch = launchArgs();
  const observationFile = join(launch.state, "unsaved-lifecycle.jsonl");
  let application: ElectronApplication | undefined;
  try {
    application = await electron.launch({ ...launch.options, timeout: 30_000 });
    const { page, file, before } = await editFixture(
      application,
      repository,
      launch.state,
      original,
    );
    const windowHandle = await bounded(
      application.browserWindow(page),
      "locating the edited window",
    );
    const windowId = await bounded(
      windowHandle.evaluate((window: unknown) => (window as { id: number }).id),
      "reading window ID",
    );
    const child = application.process();
    await requestAction(application, windowId, scenario, file, observationFile);

    const completed = await observeAction(child, scenario, observationFile);
    const { observations, windowSurvived, afterDocument } = await survivingDocument(
      page,
      scenario,
      completed,
      observationFile,
    );
    const disk = readFileSync(file);
    const trace = lifecycleTrace(launch.state, windowId);
    console.log(
      JSON.stringify({
        scenario: name,
        windowId,
        completed,
        windowSurvived,
        originalBytes: original.toString("utf8"),
        diskBytes: disk.toString("utf8"),
        before,
        after: afterDocument,
        observations,
        trace,
      }),
    );

    const failures = [
      ...promptFailures(observations, windowId, completed),
      ...outcomeFailures({
        scenario,
        completed,
        observations,
        before,
        after: afterDocument,
        disk,
        expectedDisk: scenario.choice === "Save" ? edited : original,
      }),
      ...writeFailures(scenario.choice, before.sessionId, trace),
    ];
    if (
      scenario.choice !== "Cancel" &&
      scenario.action === "reload" &&
      (!afterDocument || afterDocument.load === before.load)
    )
      failures.push("Reload did not start a new document in the window");
    if (failures.length) console.error(`FAIL ${name}: ${failures.join("; ")}`);
    else console.log(`ok ${name}`);
    return failures.length === 0;
  } finally {
    try {
      await stopOwnedApplication(application, launch.state, observationFile);
    } finally {
      rmSync(repository, { recursive: true, force: true });
      launch.cleanup();
    }
  }
}

async function main(): Promise<void> {
  const [selector, ...extra] = process.argv.slice(2);
  if (selector === "--list" && extra.length === 0) {
    for (const scenario of scenarios) console.log(scenarioName(scenario));
    return;
  }
  const selected = selector
    ? scenarios.filter((scenario) => scenarioName(scenario) === selector)
    : scenarios;
  if (extra.length || !selected.length || process.env.SHAKEOUT_APP) {
    console.error(
      "usage: npx tsx harness/shakeout/unsaved_on_quit.ts [--list | quit:cancel | close:save | reload:discard | …] (source app only)",
    );
    process.exitCode = 2;
    return;
  }
  await runSelected(selected);
}

async function runSelected(selected: Scenario[]) {
  for (const scenario of selected) {
    try {
      if (!(await runScenario(scenario))) process.exitCode ??= 1;
    } catch (error) {
      console.error(`ERROR ${scenarioName(scenario)}:`, error);
      process.exitCode = 2;
    }
  }
}

void main();

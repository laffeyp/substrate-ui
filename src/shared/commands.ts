// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The one list of commands: what each menu command and each action of the window's keys is called,
// which menu it belongs to, its key and where it applies.

export interface Command {
  id: string;
  title: string;
  menu: "app" | "file" | "edit" | "view" | "go" | "session" | "window" | "help";
  accelerator: string | null;
  when:
    | "always"
    | "editor"
    | "editor-code"
    | "editor-tree"
    | "outside-editor"
    | "session"
    | "running"
    | "pane"
    | "never";
}

export const COMMANDS: readonly Command[] = [
  { id: "settings", title: "Settings…", menu: "app", accelerator: "CmdOrCtrl+,", when: "always" },
  {
    id: "new-window",
    title: "New Window",
    menu: "file",
    accelerator: "CmdOrCtrl+N",
    when: "always",
  },
  { id: "open", title: "Open Record…", menu: "file", accelerator: "CmdOrCtrl+O", when: "always" },
  { id: "save", title: "Save", menu: "file", accelerator: "CmdOrCtrl+S", when: "editor" },
  {
    id: "close-pane",
    title: "Close Pane",
    menu: "file",
    accelerator: "CmdOrCtrl+W",
    when: "always",
  },
  {
    id: "close-window",
    title: "Close Window",
    menu: "file",
    accelerator: "CmdOrCtrl+Shift+W",
    when: "always",
  },
  { id: "undo", title: "Undo", menu: "edit", accelerator: "CmdOrCtrl+Z", when: "always" },
  { id: "redo", title: "Redo", menu: "edit", accelerator: "Shift+CmdOrCtrl+Z", when: "always" },
  { id: "toggle-find", title: "Find", menu: "edit", accelerator: "CmdOrCtrl+F", when: "always" },
  {
    id: "editor-find-query",
    title: "Find",
    menu: "edit",
    accelerator: "CmdOrCtrl+F",
    when: "editor",
  },
  {
    id: "editor-find-replace",
    title: "Replace",
    menu: "edit",
    accelerator: "CmdOrCtrl+Alt+F",
    when: "editor",
  },
  {
    id: "editor-search",
    title: "Search Workspace",
    menu: "edit",
    accelerator: "CmdOrCtrl+Shift+F",
    when: "editor",
  },
  {
    id: "tree-find",
    title: "Find in Files Tree",
    menu: "edit",
    accelerator: "CmdOrCtrl+Alt+F",
    when: "editor-tree",
  },
  {
    id: "add-selection",
    title: "Add Selection to Prompt",
    menu: "edit",
    accelerator: "Alt+A",
    when: "editor-code",
  },
  {
    id: "command-palette",
    title: "Command Palette…",
    menu: "view",
    accelerator: "CmdOrCtrl+Shift+P",
    when: "always",
  },
  { id: "toggle-meta", title: "Meta", menu: "view", accelerator: "CmdOrCtrl+M", when: "always" },
  {
    id: "toggle-editor",
    title: "Editor",
    menu: "view",
    accelerator: "CmdOrCtrl+Shift+E",
    when: "always",
  },
  {
    id: "toggle-assays",
    title: "Assays",
    menu: "view",
    accelerator: "CmdOrCtrl+Shift+A",
    when: "always",
  },
  {
    id: "toggle-tools",
    title: "Tool Output Expanded",
    menu: "view",
    accelerator: "CmdOrCtrl+E",
    when: "always",
  },
  {
    id: "toggle-thinking",
    title: "Thinking Open",
    menu: "view",
    accelerator: "CmdOrCtrl+T",
    when: "always",
  },
  {
    id: "fold-editor-left",
    title: "Left Column",
    menu: "view",
    accelerator: "CmdOrCtrl+Alt+L",
    when: "editor",
  },
  {
    id: "fold-editor-right",
    title: "Right Column",
    menu: "view",
    accelerator: "CmdOrCtrl+Alt+R",
    when: "editor",
  },
  {
    id: "fold-editor-bottom",
    title: "Bottom Panel",
    menu: "view",
    accelerator: "CmdOrCtrl+J",
    when: "editor",
  },
  {
    id: "editor-dock",
    title: "Dock Terminal Right",
    menu: "view",
    accelerator: null,
    when: "editor",
  },
  { id: "editor-swap", title: "Swap Sides", menu: "view", accelerator: null, when: "editor" },
  { id: "editor-focus", title: "Focus", menu: "view", accelerator: null, when: "editor" },
  {
    id: "reveal-flow-hold",
    title: "Pause",
    menu: "view",
    accelerator: "CmdOrCtrl+.",
    when: "outside-editor",
  },
  {
    id: "reveal-flow-head",
    title: "Jump to End",
    menu: "view",
    accelerator: "CmdOrCtrl+Shift+.",
    when: "outside-editor",
  },
  {
    id: "reveal-rate-up-reply",
    title: "Faster",
    menu: "view",
    accelerator: "CmdOrCtrl+]",
    when: "outside-editor",
  },
  {
    id: "reveal-rate-down-reply",
    title: "Slower",
    menu: "view",
    accelerator: "CmdOrCtrl+[",
    when: "outside-editor",
  },
  {
    id: "reveal-rate-up-thinking",
    title: "Thinking Faster",
    menu: "view",
    accelerator: "CmdOrCtrl+Shift+]",
    when: "outside-editor",
  },
  {
    id: "reveal-rate-down-thinking",
    title: "Thinking Slower",
    menu: "view",
    accelerator: "CmdOrCtrl+Shift+[",
    when: "outside-editor",
  },
  {
    id: "quick-open",
    title: "Quick Open…",
    menu: "go",
    accelerator: "CmdOrCtrl+P",
    when: "editor",
  },
  { id: "pane-1", title: "Pane 1", menu: "go", accelerator: "CmdOrCtrl+1", when: "pane" },
  { id: "pane-2", title: "Pane 2", menu: "go", accelerator: "CmdOrCtrl+2", when: "pane" },
  { id: "pane-3", title: "Pane 3", menu: "go", accelerator: "CmdOrCtrl+3", when: "pane" },
  { id: "pane-4", title: "Pane 4", menu: "go", accelerator: "CmdOrCtrl+4", when: "pane" },
  { id: "pane-5", title: "Pane 5", menu: "go", accelerator: "CmdOrCtrl+5", when: "pane" },
  { id: "pane-6", title: "Pane 6", menu: "go", accelerator: "CmdOrCtrl+6", when: "pane" },
  { id: "pane-7", title: "Pane 7", menu: "go", accelerator: "CmdOrCtrl+7", when: "pane" },
  { id: "pane-8", title: "Pane 8", menu: "go", accelerator: "CmdOrCtrl+8", when: "pane" },
  {
    id: "split-right",
    title: "Split Right",
    menu: "go",
    accelerator: "CmdOrCtrl+D",
    when: "outside-editor",
  },
  {
    id: "split-down",
    title: "Split Down",
    menu: "go",
    accelerator: "CmdOrCtrl+Shift+D",
    when: "outside-editor",
  },
  {
    id: "editor-split-right",
    title: "Split Right",
    menu: "go",
    accelerator: "CmdOrCtrl+D",
    when: "editor",
  },
  {
    id: "editor-split-down",
    title: "Split Down",
    menu: "go",
    accelerator: "CmdOrCtrl+Shift+D",
    when: "editor",
  },
  { id: "session-model", title: "Model…", menu: "session", accelerator: null, when: "session" },
  {
    id: "session-thinking",
    title: "Thinking…",
    menu: "session",
    accelerator: null,
    when: "session",
  },
  { id: "session-rename", title: "Rename…", menu: "session", accelerator: null, when: "session" },
  {
    id: "interrupt-hard",
    title: "Interrupt",
    menu: "session",
    accelerator: "Escape",
    when: "running",
  },
  {
    id: "interrupt-soft",
    title: "Stop After This Tool",
    menu: "session",
    accelerator: "Shift+Escape",
    when: "running",
  },
  { id: "session-end", title: "End Session", menu: "session", accelerator: null, when: "session" },
  {
    id: "keyboard-shortcuts",
    title: "Keyboard Shortcuts",
    menu: "help",
    accelerator: null,
    when: "never",
  },
  { id: "website", title: "Substrate Website", menu: "help", accelerator: null, when: "always" },
];

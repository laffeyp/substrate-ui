// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The slash commands: the table the menu, /help and the dispatch share, and the routing of a prompt
// line.

import {
  GUIDANCE_LEVEL_BUNDLES,
  HANDOFF_DEFAULT,
  HandoffPosition,
  LENGTH_DEFAULT,
  LengthPosition,
  TONE_DEFAULT,
  TonePosition,
} from "../../vocabulary/controls.gen";
import { Signal, ToolOutputModeSetCause } from "../../vocabulary/signals.gen";
import { setToolOutputMode, toggleToolOutputMode } from "../../display_settings/tool_output_mode";
import type { SlashHost, TurnAttachment } from "../host";

/** One slash command. */
interface SlashCommand {
  names: string[];
  usage: string;
  about: string;
  choices?: readonly string[];
  current?: () => string;
  run: (rest: string) => Promise<void> | void;
}

/** A slash command as the menu reads it. */
export interface SlashCatalogEntry {
  name: string;
  aliases: string[];
  usage: string;
  about: string;
  choices: string[] | null;
  current: string | null;
}

export class SlashCommands {
  constructor(private readonly host: SlashHost) {}

  /** Route a prompt line. `/foo` goes to a slash handler, plain text
   * to `sendTurn`. Returns true when the line was consumed as a
   * slash so the caller can hand a residual back if it wants. `onRefused` runs when the server
   * refuses the message's turn, so the input bar can put the draft back. */
  async submitLine(
    line: string,
    attachments: TurnAttachment[] = [],
    onRefused?: () => void,
  ): Promise<boolean> {
    const text = line.trim();
    if (!text) return true;
    if (!text.startsWith("/")) {
      await this.host.sendTurn(text, { attachments, onRefused });
      return false;
    }
    // `//<command>` passes `/<command>` to the driver itself (e.g. Claude's /context).
    if (text.startsWith("//")) {
      await this.host.sendTurn(text.slice(1), { driverCommand: true, onRefused });
      return true;
    }
    const parts = text.slice(1).split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const rest = parts.slice(1).join(" ");
    this.host.emit(Signal.SLASH_ROUTED, { cmd });
    const command = this.slashCommands().find((c) => c.names.includes(cmd));
    if (command) {
      await command.run(rest);
      return true;
    }
    this.host.appendTranscript({
      seq: -Math.round(Date.now()) - 4,
      kind: "SlashUnknown",
      role: "warning",
      text: `unknown slash: /${cmd}. /help for the list.`,
    });
    this.host.emit(Signal.SLASH_UNKNOWN, { cmd });
    return true;
  }

  /** The slash commands: what the menu lists, what `/help` prints and what `submitLine` runs. One
   * table serves the dispatch, `/help` and the menu (`slashCatalog`), with a description per
   * command and, for a fixed set, its choices. */
  private slashCommands(): SlashCommand[] {
    const control = (
      field: "guidance" | "length" | "tone" | "handoff",
      about: string,
      choices: readonly string[],
      current: () => string,
    ): SlashCommand => ({
      names: [field],
      usage: `/${field} <${choices.join("|")}>`,
      about,
      choices,
      current,
      run: (rest: string) =>
        rest
          ? this.host.setControl(field, rest.trim())
          : this.host.controlRow(
              `${field}: ${current()}. use /${field} <${choices.join("|")}>.`,
              false,
            ),
    });
    const driver = this.host.snapshot().driver;
    const thinkEntry = driver ? this.host.snapshot().reasoningLevels[driver] : undefined;
    const thinkLevels = thinkEntry?.levels ?? [];
    const thinkOffered = [...(thinkEntry?.can_disable ? ["off"] : []), "auto", ...thinkLevels];
    const thinkUsage = `/think <${thinkOffered.join("|")}>`;
    return [
      {
        names: ["exit", "quit", "end"],
        usage: "/exit",
        about: "end this session",
        run: () => this.host.endSession("user_end"),
      },
      {
        names: ["model", "driver"],
        usage: "/model <name>",
        about: "switch the model this session runs on",
        run: (rest) => {
          if (rest && this.host.snapshot().sessionId) return this.host.setDriver(rest.trim());
          if (rest) this.host.pickDriver(rest);
          else
            this.host.appendTranscript({
              seq: -Math.round(Date.now()) - 2,
              kind: "SlashHelp",
              role: "system",
              text: this.host.snapshot().driver
                ? `current driver: ${this.host.snapshot().driver}. use /model <name> to switch.`
                : "no model picked yet. use /model <name> to pick one.",
            });
        },
      },
      {
        names: ["name", "rename"],
        usage: "/name <new>",
        about: "rename this session",
        run: async (rest) => {
          if (rest) {
            await this.host.renameSession(rest);
            return;
          }
          this.host.appendTranscript({
            seq: -Math.round(Date.now()) - 9,
            kind: "SlashHelp",
            role: "system",
            text: `current name: ${this.host.snapshot().sessionName ?? "(unnamed)"}. use /name <new> to rename.`,
          });
        },
      },
      // Guidance, length and tone, mid-session. No argument names the current value.
      control(
        "guidance",
        "how much of the working standard the model gets",
        ["auto", ...Object.keys(GUIDANCE_LEVEL_BUNDLES)],
        () => this.host.guidanceLevel() ?? "auto",
      ),
      control(
        "length",
        "how long replies run",
        Object.values(LengthPosition),
        () => this.host.snapshot().length ?? LENGTH_DEFAULT,
      ),
      control(
        "tone",
        "the register of replies",
        Object.values(TonePosition),
        () => this.host.snapshot().tone ?? TONE_DEFAULT,
      ),
      // How readily the model hands work to delegate, review or build.
      control(
        "handoff",
        "how readily the model hands work to delegate, review or build",
        Object.values(HandoffPosition),
        () => this.host.snapshot().handoff ?? HANDOFF_DEFAULT,
      ),
      {
        // The model's thinking switch. Tri-state: unset is "auto" (the
        // per-model probe decides). The setter merges over the manifest's whole driver_params.
        names: ["think"],
        usage: thinkUsage,
        about:
          "the model's thinking output: on, off, auto (the per-model probe decides), or a reasoning level",
        choices: thinkOffered,
        current: () => {
          const effort = this.host.snapshot().reasoningEffort;
          return effort !== null
            ? effort
            : this.host.snapshot().think === null
              ? "auto"
              : this.host.snapshot().think
                ? "on"
                : "off";
        },
        run: (rest: string) => {
          const arg = rest.trim();
          if (!arg) {
            if (thinkOffered.length === 1) {
              this.host.controlRow("think: this model has no thinking control.", false);
              return;
            }
            const state =
              this.host.snapshot().reasoningEffort !== null
                ? this.host.snapshot().reasoningEffort
                : this.host.snapshot().think === null
                  ? "auto"
                  : this.host.snapshot().think
                    ? "on"
                    : "off";
            this.host.controlRow(`think: ${state}. use ${thinkUsage}.`, false);
            return;
          }
          if (!thinkOffered.includes(arg)) {
            this.host.controlRow(
              `think: unknown option ${JSON.stringify(arg)}. use ${thinkUsage}.`,
              true,
            );
            return;
          }
          if (arg === "on" || arg === "off" || arg === "auto") return this.host.setThink(arg);
          return this.host.setReasoningEffort(arg);
        },
      },
      {
        // Load the dellm skill for this session and send the text after it as the
        // turn. The skill stays loaded for the rest of the session.
        names: ["dellm"],
        usage: "/dellm <text>",
        about: "load the plain-prose editing skill and send the text",
        run: (rest) =>
          this.host.sendTurn(rest || "Apply the dellm skill to your next reply.", {
            skill: "dellm",
          }),
      },
      {
        names: ["list", "ls"],
        usage: "/list",
        about: "list the sessions on the server",
        run: async () => {
          await this.host.loadLiveSessions();
          const rows = this.host.snapshot().liveSessions;
          const text = rows.length
            ? `${rows.length} session${rows.length === 1 ? "" : "s"}: ${rows.map((r) => `${r.name} (${r.status})`).join(", ")}`
            : "no sessions on the server";
          this.host.appendTranscript({
            seq: -Math.round(Date.now()) - 10,
            kind: "SlashListed",
            role: "system",
            text,
          });
        },
      },
      {
        names: ["interrupt", "int"],
        usage: "/interrupt",
        about: "stop the turn in flight (also ^C)",
        run: () => this.host.interruptTurn(),
      },
      {
        // The language lens and the bar line's shifts.
        names: ["language"],
        usage: "/language [open|clear|off|on]",
        about: "open the language lens; clear, hide or show the shifts on the bar line",
        choices: ["open", "clear", "off", "on"],
        current: () => (this.host.snapshot().languageOff ? "off" : "on"),
        run: (rest) => {
          const arg = rest.trim();
          if (arg === "clear")
            this.host.patch({ languageClearedSeq: this.host.snapshot().language?.last_seq ?? -1 });
          else if (arg === "off") this.host.patch({ languageOff: true });
          else if (arg === "on") this.host.patch({ languageOff: false });
          else if (arg === "" || arg === "open") {
            this.host.refreshLanguage();
            this.host.patch({ languageOpenTick: this.host.snapshot().languageOpenTick + 1 });
          } else
            this.host.controlRow(
              `language: unknown option ${JSON.stringify(arg)}. use /language [open|clear|off|on].`,
              false,
            );
        },
      },
      {
        // The runs this session started. No id picks the latest.
        names: ["run", "runs"],
        usage: "/run [stop|focus] [run id]",
        about: "list this session's runs; stop one, or show its pane",
        choices: ["stop", "focus"],
        run: async (rest) => {
          await this.host.refreshRuns();
          const [action, id] = rest.trim().split(/\s+/);
          const runs = this.host.snapshot().runs;
          if (!action) {
            this.host.controlRow(
              runs.length
                ? runs
                    .map(
                      (r) =>
                        `${r.run_id} · ${r.topology} · ${r.running ? "running" : `ended ${r.outcome ?? ""}`}`,
                    )
                    .join("\n")
                : "this session has started no runs",
              false,
            );
            return;
          }
          const pool = action === "stop" ? runs.filter((r) => r.running) : runs;
          const run = id ? runs.find((r) => r.run_id === id) : pool[pool.length - 1];
          if (!run) {
            this.host.controlRow(id ? `no run ${id} in this session` : "no run to " + action, true);
            return;
          }
          if (action === "stop") await this.host.stopRun(run.run_id);
          else if (action === "focus")
            this.host.emit(Signal.RUN_FOCUS_REQUESTED, {
              run_id: run.run_id,
              topology: run.topology,
              sessions: run.sessions,
            });
          else
            this.host.controlRow(
              `run: unknown action ${JSON.stringify(action)}. use /run [stop|focus] [run id].`,
              true,
            );
        },
      },
      // Fold or unfold every tool card, as ⌘E does. /fold flips; /unfold unfolds.
      {
        names: ["fold"],
        usage: "/fold",
        about: "fold or unfold all tool output (also ⌘E)",
        run: () => {
          toggleToolOutputMode(ToolOutputModeSetCause.SLASH);
        },
      },
      {
        names: ["unfold"],
        usage: "/unfold",
        about: "unfold all tool output",
        run: () => {
          setToolOutputMode("expanded", ToolOutputModeSetCause.SLASH);
        },
      },
      {
        names: ["clear"],
        usage: "/clear",
        about: "clear the transcript view",
        run: () => {
          this.host.patch({ transcript: [] });
        },
      },
      {
        names: ["help", "?"],
        usage: "/help",
        about: "list these commands",
        run: () => {
          this.host.appendTranscript({
            seq: -Math.round(Date.now()) - 3,
            kind: "SlashHelp",
            role: "system",
            text: "slash commands",
            helpRows: this.slashCommands().map((c) => ({ usage: c.usage, about: c.about })),
          });
        },
      },
    ];
  }

  /** The slash commands as the menu shows them: each command's name, usage and
   * description, and for a fixed set its choices and the session's current value. */
  slashCatalog(): SlashCatalogEntry[] {
    return this.slashCommands().map((c) => ({
      name: c.names[0],
      aliases: c.names.slice(1),
      usage: c.usage,
      about: c.about,
      choices: c.choices ? [...c.choices] : null,
      current: c.current ? c.current() : null,
    }));
  }
}

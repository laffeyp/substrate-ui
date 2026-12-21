// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The boxes of the workspace search: the query with match case, whole word and regular expression,
// the replacement with its next and replace-all keys, and the files to include and to exclude.

import * as React from "react";
import type { EditorState } from "./editor_pane_state";
import { BRIGHT, DIM, FAINT, glyph } from "./search_look";

type Fields = EditorState["search"];

const BOX: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  margin: "0 10px 6px",
  padding: "4px 8px",
  borderRadius: 4,
  background: "#212327",
  fontSize: 11,
};
const FIELD: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  background: "transparent",
  border: "none",
  outline: "none",
  color: BRIGHT,
  font: "inherit",
  fontSize: 11,
  padding: 0,
};

function Field({
  name,
  value,
  placeholder,
  color,
  box,
  onChange,
  onKeys,
}: {
  name: string;
  value: string;
  placeholder: string;
  color: string;
  box?: React.RefObject<HTMLInputElement>;
  onChange: (value: string) => void;
  onKeys: (event: React.KeyboardEvent) => void;
}): React.ReactElement {
  return (
    <input
      ref={box}
      data-search-input={name}
      value={value}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeys}
      style={{ ...FIELD, color }}
    />
  );
}

function Switch({
  name,
  title,
  label,
  isOn,
  decoration,
  onFlip,
}: {
  name: string;
  title: string;
  label: string;
  isOn: boolean;
  decoration?: "underline";
  onFlip: () => void;
}): React.ReactElement {
  return (
    <span
      data-search-toggle={name}
      data-on={isOn ? "1" : "0"}
      title={title}
      onClick={onFlip}
      style={{
        cursor: "pointer",
        color: isOn ? BRIGHT : DIM,
        userSelect: "none",
        fontSize: 10.5,
        flex: "none",
        textDecoration: decoration,
      }}
    >
      {label}
    </span>
  );
}

export function SearchFields({
  fields,
  busy,
  queryBox,
  onChange,
  onKeys,
  onNext,
  onReplaceAll,
}: {
  fields: Fields;
  busy: boolean;
  queryBox: React.RefObject<HTMLInputElement>;
  onChange: (patch: Partial<Fields>) => void;
  onKeys: (event: React.KeyboardEvent) => void;
  onNext: () => void;
  onReplaceAll: () => void;
}): React.ReactElement {
  return (
    <>
      <div style={BOX}>
        <Field
          name="query"
          value={fields.query}
          placeholder="search"
          color={BRIGHT}
          box={queryBox}
          onChange={(query) => onChange({ query })}
          onKeys={onKeys}
        />
        <Switch
          name="case"
          title="match case"
          label="Aa"
          isOn={fields.caseSensitive}
          onFlip={() => onChange({ caseSensitive: !fields.caseSensitive })}
        />
        <Switch
          name="word"
          title="match whole word"
          label="ab"
          isOn={fields.word}
          decoration="underline"
          onFlip={() => onChange({ word: !fields.word })}
        />
        <Switch
          name="regexp"
          title="regular expression"
          label=".*"
          isOn={fields.regexp}
          onFlip={() => onChange({ regexp: !fields.regexp })}
        />
      </div>
      <div style={BOX}>
        <Field
          name="replace"
          value={fields.replace}
          placeholder="replace"
          color={fields.replace ? BRIGHT : FAINT}
          onChange={(replace) => onChange({ replace })}
          onKeys={onKeys}
        />
        <span data-search-next="1" title="next match (↵)" onClick={onNext} style={glyph()}>
          ↵
        </span>
        <span
          data-search-replace="all"
          title="replace every match (⌘⇧↵)"
          onClick={onReplaceAll}
          style={glyph(busy)}
        >
          all
        </span>
      </div>
      {fields.details && (
        <>
          <div style={BOX}>
            <Field
              name="include"
              value={fields.include}
              placeholder="files to include"
              color={BRIGHT}
              onChange={(include) => onChange({ include })}
              onKeys={onKeys}
            />
          </div>
          <div style={BOX}>
            <Field
              name="exclude"
              value={fields.exclude}
              placeholder="files to exclude"
              color={BRIGHT}
              onChange={(exclude) => onChange({ exclude })}
              onKeys={onKeys}
            />
          </div>
        </>
      )}
    </>
  );
}

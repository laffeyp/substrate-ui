#!/usr/bin/env python3
"""Plan or apply the mechanical R3-011 changes in a paired checkout."""

from __future__ import annotations

import argparse
import ast
from collections import Counter, defaultdict
from contextlib import ExitStack, contextmanager
import csv
from dataclasses import dataclass, field
import fcntl
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import sys
import tempfile
import tokenize
import unicodedata


REPOSITORIES = ("substrate", "substrate-ui")
HEADS = ("1479ab11d1e2e592dc5b6b844c77aaaac0ac5548",
         "c0ad485763b0237105334a6135413ce1d516924b")
SPRINT = "R3-011"
FIXTURES = {
    "tests/orchestration/fixtures/session_ci_topology.py",
    "harness/shakeout/fixtures/write_session_shapes.py",
}
TOOLS = {"process/refactor/apply_manifest.py", "process/refactor/verify_transform.py"}
OPERATION_ROLES = {
    "move": "relocate-or-merge-path",
    "move_and_split": "relocate-or-merge-path",
    "remove_empty_marker": "relocate-or-merge-path",
    "merge_symbols": "relocate-or-merge-path",
    "edit_references": "reference-edit",
    "edit_contract": "reference-edit",
    "create": "create",
}
FIXTURE_ROLE = "executable fixture: mapped import edits only, never fixture-data rewriting"
MOVE_METHODS = {
    "move_current", "reverse_placement_using_current_bytes",
    "restore_public_ownership_using_current_bytes",
}
PathKey = tuple[str, str]


class Refusal(Exception):
    """The accepted inputs or checkout do not satisfy the transaction contract."""


def require(ok, message):
    if not ok:
        raise Refusal(message)


def key(repository: str, path: str) -> PathKey:
    parts = path.split("/")
    require(repository in REPOSITORIES, f"unknown repository: {repository!r}")
    require(path == "" or all(p not in {"", ".", ".."} for p in parts)
            and parts[0].casefold() != ".git" and "\\" not in path and "\0" not in path,
            f"invalid manifest path: {path!r}")
    return repository, path


def describe(path: PathKey) -> str:
    return ":".join(path)


def source(row):
    return key(row["repository"], row["current_path"])


def target(row):
    return key(row["target_repository"], row["target_path"])


def table(path: Path, fields: str):
    with path.open(encoding="utf-8", newline="") as stream:
        reader = csv.DictReader(stream, delimiter="\t")
        require(reader.fieldnames == fields.split(), f"unknown table header: {path.name}")
        rows = list(reader)
        require(all(None not in row and None not in row.values() for row in rows),
                f"malformed row: {path.name}")
    return rows


def indexed(rows, index, label):
    result = {}
    for row in rows:
        entry = index(row)
        require(entry not in result, f"duplicate {label}: {entry}")
        result[entry] = row
    return result


class Manifest:
    def __init__(self, root: Path):
        final = root / "final-state-r3"
        implementation = root / "implementation-r3"
        columns = "repository current_path target_path action reason target_repository"
        files = table(final / "FILE-STATE.tsv", columns)
        operations = table(implementation / "FILE-OPERATIONS.tsv",
                           columns + " method primary_sprint whole_commit_revert preservation")
        identity = lambda row: (source(row), target(row))
        self.operations = indexed(operations, identity, "file operation")
        states = indexed(files, identity, "file state")
        require(self.operations.keys() == states.keys(), "file operation/state paths differ")
        for entry, operation in self.operations.items():
            require(states[entry].items() <= operation.items(),
                    f"file operation/state row mismatch: {entry}")
            require(operation["whole_commit_revert"] == "none",
                    f"whole-commit revert refused: {entry}")
            current, destination = entry
            action = operation["action"]
            require(action in {*OPERATION_ROLES, "retain", "edit_contract"},
                    f"unknown file action: {action}")
            require(bool(current[1]) == (action != "create")
                    and bool(destination[1]) == (action not in {"merge_symbols", "remove_empty_marker"}),
                    f"unexpected empty path: {entry}")
            require(action not in {"retain", "edit_contract", "edit_references"} or current == destination,
                    f"in-place operation changes destination: {entry}")
            require(action not in {"move", "move_and_split"} or current != destination,
                    f"move has the same source and destination: {entry}")
        self.sources = indexed((r for r in files if r["current_path"]), source, "file source")
        self.targets = indexed((r for r in files if r["target_path"]), target, "destination collision")
        self.moves = indexed(table(final / "MODULE-MOVES.tsv",
                                   "repository old_module new_module current_path target_path target_repository"),
                             lambda row: row["old_module"], "old module")
        self.old_modules = indexed(self.moves.values(), source, "module source")
        self.new_modules = {}
        for row in self.moves.values():
            origin, destination = source(row), target(row)
            name, new_name = row["old_module"], row["new_module"]
            require(all(part.isidentifier() for part in (name + "." + new_name).split(".")),
                    f"invalid module mapping: {name!r} -> {new_name!r}")
            require(origin in self.sources and destination in self.targets,
                    f"unknown module path: {origin} -> {destination}")
            state = self.sources[origin]
            if state["target_path"]:
                require(destination == target(state), f"module/file destination mismatch: {origin}")
                self.new_modules[destination] = row
            else:
                require(state["action"] in {"merge_symbols", "remove_empty_marker"},
                        f"module path has no placement: {origin}")
        self.symbols = indexed(table(final / "SYMBOL-MOVES.tsv",
                                     "old_owner old_symbol new_owner new_symbol rule"),
                               lambda row: (row["old_owner"], row["old_symbol"]), "old symbol")
        self.references = indexed(table(final / "REFERENCE-UPDATES.tsv",
                                        "repository current_path target_path matched_old_references target_repository"),
                                  source, "reference caller")
        for origin, row in self.references.items():
            require(origin in self.sources and target(row) == target(self.sources[origin]),
                    f"unknown reference caller or mismatched target: {origin}")
        copies = table(final / "RESOURCE-COPIES.tsv",
                       "source_repository source_path target_repository target_path")
        self.copies = indexed(copies, target, "resource copy destination")
        self.resources = table(final / "RESOURCE-EDITS.tsv",
                               "repository target_file locator_or_setting required_result invariant")
        self.resource_paths = {key(r["repository"], r["target_file"]) for r in self.resources}
        self.scope = table(implementation / "SPRINT-SCOPE.tsv",
                           "sprint repository current_path target_repository target_path role")
        self.checkpoints = table(implementation / "CHECKPOINTS.tsv",
                                 "checkpoint target_repository target_path pending_owner exemption")
        for row in self.scope:
            origin, destination = source(row), target(row)
            require((not origin[1] or origin in self.sources)
                    and (not destination[1] or destination in self.targets),
                    f"unknown sprint-scope path: {origin} -> {destination}")
        for row in self.checkpoints:
            require(target(row) in self.targets, f"unknown checkpoint target: {target(row)}")
        for destination, row in self.copies.items():
            origin = key(row["source_repository"], row["source_path"])
            require(origin in self.sources and self.sources[origin]["action"] == "retain",
                    f"unknown or non-retained copy source: {origin}")
            require(destination in self.targets and self.targets[destination]["action"] == "create",
                    f"unknown copy destination: {destination}")
        self.scoped = {entry: row for entry, row in self.operations.items()
                       if row["primary_sprint"] == SPRINT}
        roles = {(source(row), target(row), row["role"]) for row in self.scope
                 if row["sprint"] == SPRINT}
        expected_roles = {(origin, destination,
                           FIXTURE_ROLE if row["method"] == "update_executable_fixture_imports_only"
                           else OPERATION_ROLES.get(row["action"]))
                          for (origin, destination), row in self.scoped.items()}
        recognized_roles = {*OPERATION_ROLES.values(), FIXTURE_ROLE}
        require({entry for entry in roles if entry[2] in recognized_roles} == expected_roles,
                f"{SPRINT} file ledger and scope differ: {sorted(expected_roles - roles)[:5]}")
        self.read_only = {source(row) for row in self.scope if row["role"].startswith("read-only")}
        self.later_owners = defaultdict(set)
        for row in self.scope:
            if row["sprint"] != SPRINT:
                for path in (source(row), target(row)):
                    if path[1]:
                        self.later_owners[path].add(row["sprint"])
        self.module_targets = {}
        for name, row in self.moves.items():
            operation = self.sources[source(row)]
            if operation["action"] == "merge_symbols":
                continue
            if operation["action"] == "remove_empty_marker" or (source(row), target(row)) in self.scoped:
                self.module_targets[name] = row["new_module"]

    def pending_owners(self, origin, destination):
        return sorted(self.later_owners[origin] | self.later_owners[destination])


def git(root: Path, *args: str) -> bytes:
    result = subprocess.run(["git", "--no-optional-locks", "-C", root, *args],
                            capture_output=True, check=False)
    require(result.returncode == 0,
            f"git {' '.join(args)} failed in {root}: {os.fsdecode(result.stderr).strip()}")
    return result.stdout


@dataclass(frozen=True)
class BaselineFile:
    sha256: str
    mode: str
    object_id: str
    symlink_target: str | None


class Pair:
    def __init__(self, args):
        self.roots = {"substrate": args.substrate.resolve(),
                      "substrate-ui": args.substrate_ui.resolve()}
        library, ui = self.roots.values()
        require(library != ui and not library.is_relative_to(ui) and not ui.is_relative_to(library),
                "the paired worktrees must be separate repositories")
        self.heads = {"substrate": args.substrate_head, "substrate-ui": args.substrate_ui_head}
        self.baseline = {}
        self.check_heads()
        for repo, root in self.roots.items():
            records = json.loads((args.hash_dir / f"{repo}-head-hashes.json").read_text(encoding="utf-8"))
            hashes = indexed(records, lambda row: key(repo, row["path"]), "baseline path")
            tree = {}
            for item in git(root, "ls-tree", "-rz", "HEAD").split(b"\0"):
                if not item:
                    continue
                meta, path = item.split(b"\t", 1)
                mode, kind, oid = meta.decode().split()
                require(kind == "blob" and mode in {"100644", "100755", "120000"},
                        f"unsupported HEAD entry: {repo}:{os.fsdecode(path)} ({mode} {kind})")
                tree[key(repo, os.fsdecode(path))] = (mode, oid)
            require(tree.keys() == hashes.keys(), f"HEAD/hash file inventory mismatch: {repo}")
            for path, (mode, object_id) in tree.items():
                sha256 = hashes[path]["sha256"]
                link = hashes[path].get("symlink_target")
                require(re.fullmatch("[0-9a-f]{64}", sha256) and (mode == "120000") == (link is not None),
                        f"malformed baseline entry: {describe(path)}")
                if link is not None:
                    require(os.fsencode(link) == git(root, "cat-file", "blob", object_id),
                            f"HEAD symlink mismatch: {describe(path)}")
                self.baseline[path] = BaselineFile(sha256, mode, object_id, link)

    def check_heads(self):
        for repo, root in self.roots.items():
            actual_root = Path(os.fsdecode(git(root, "rev-parse", "--show-toplevel")).rstrip("\n"))
            require(root == actual_root.resolve(), f"repository path must be the worktree root: {root}")
            actual = git(root, "rev-parse", "HEAD").decode().strip()
            require(actual == self.heads[repo], f"wrong HEAD for {repo}: expected {self.heads[repo]}, got {actual}")

    def path(self, entry):
        repo, location = entry
        root = self.roots[repo]
        result = root / location
        for parent in result.parents:
            if parent == root:
                break
            require(not parent.is_symlink(), f"symlink parent refused: {describe(entry)}")
            require(not parent.exists() or parent.is_dir(),
                    f"destination collision with parent file: {describe(entry)}")
        return result

    def check_status(self, allowed):
        for repo, root in self.roots.items():
            status = git(root, "status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames")
            for entry in status.split(b"\0"):
                if entry:
                    code, location = entry[:2], os.fsdecode(entry[3:])
                    if repo == "substrate-ui" and location in TOOLS and code in {b"??", b"A "}:
                        continue
                    require((repo, location) in allowed,
                            f"unrecorded working-tree/index change: {repo}:{location} ({code.decode()})")

    def check_file(self, entry, sha256, mode, symlink_target=None):
        path = self.path(entry)
        require(os.path.lexists(path), f"expected file is missing: {describe(entry)}")
        actual = path.lstat().st_mode
        if mode == "120000":
            require(stat.S_ISLNK(actual) and os.readlink(path) == symlink_target,
                    f"symlink changed: {describe(entry)}")
            require(path.resolve().is_relative_to(self.roots[entry[0]]),
                    f"symlink escapes repository: {describe(entry)}")
        else:
            require(stat.S_ISREG(actual) and bool(actual & stat.S_IXUSR) == (mode == "100755"),
                    f"working-tree mode/type changed: {describe(entry)}")
        with path.open("rb") as stream:
            actual_hash = hashlib.file_digest(stream, "sha256").hexdigest()
        require(actual_hash == sha256, f"working-tree bytes changed: {describe(entry)}")

    @contextmanager
    def blobs(self):
        with ExitStack() as stack:
            processes = {repo: stack.enter_context(subprocess.Popen(
                ["git", "--no-optional-locks", "-C", root, "cat-file", "--batch"],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE))
                for repo, root in self.roots.items()}

            def get(entry):
                info = self.baseline[entry]
                proc = processes[entry[0]]
                proc.stdin.write(info.object_id.encode() + b"\n")
                proc.stdin.flush()
                header = proc.stdout.readline().split()
                require(len(header) == 3 and header[1] == b"blob",
                        f"cannot read HEAD file: {describe(entry)}")
                data = proc.stdout.read(int(header[2]))
                require(proc.stdout.read(1) == b"\n", f"incomplete HEAD blob: {describe(entry)}")
                require(info.symlink_target is None and digest(data) == info.sha256,
                        f"HEAD byte/hash mismatch or symlink operation: {describe(entry)}")
                return data

            try:
                yield get
            finally:
                for proc in processes.values():
                    proc.stdin.close()

    @contextmanager
    def locked(self):
        # Advisory locks on common Git directories serialize concurrent tool invocations.
        # Lock existing directory descriptors so dry-run never creates a lock file.
        directories = {Path(os.fsdecode(git(root, "rev-parse", "--path-format=absolute",
                                             "--git-common-dir")).strip()).resolve()
                       for root in self.roots.values()}
        with ExitStack() as stack:
            for path in sorted(directories):
                fd = os.open(path, os.O_RDONLY)
                stack.callback(os.close, fd)
                fcntl.flock(fd, fcntl.LOCK_EX)
            yield


def digest(data):
    return hashlib.sha256(data).hexdigest()


def protected(entry, manifest):
    repo, path = entry
    parts = PurePosixPath(path).parts
    fixture = repo == "substrate-ui" and path in FIXTURES
    return (entry in manifest.read_only
            or parts[0] in {"process", "runs", ".substrate", "_deprecated"}
            or any(part.startswith(("BLACKBOARD", "RUNBOOK")) for part in parts)
            or ("fixtures" in parts and not fixture))


def package(entry, module_rows, field):
    if entry in module_rows:
        module = module_rows[entry][field]
    else:
        parts = PurePosixPath(entry[1]).with_suffix("").parts
        module = ".".join(parts[1:] if parts[0] == "src" else parts)
    if module.endswith(".__init__"):
        return module.removesuffix(".__init__")
    return module if entry[1].endswith("/__init__.py") else module.rpartition(".")[0]


def package_exports(data, owner):
    """Identify bindings that take precedence over the child-module fallback."""
    exports = set()
    for node in ast.parse(data).body:
        if isinstance(node, ast.ImportFrom):
            module = "." * node.level + (node.module or "")
            imported_owner = importlib.util.resolve_name(module, owner) if node.level else module
            for alias in node.names:
                binding = alias.asname or alias.name
                if imported_owner != owner or alias.name != binding:
                    exports.add(binding)
        elif isinstance(node, ast.Import):
            for alias in node.names:
                binding = alias.asname or alias.name.split(".")[0]
                if alias.name != f"{owner}.{binding}":
                    exports.add(binding)
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            exports.add(node.name)
        elif isinstance(node, (ast.Assign, ast.AnnAssign)):
            targets = node.targets if isinstance(node, ast.Assign) else [node.target]
            names = {target.id for target in targets if isinstance(target, ast.Name)}
            exports.update(names)
            if "__all__" in names and isinstance(node.value, (ast.List, ast.Tuple, ast.Set)):
                exports.update(item.value for item in node.value.elts
                               if isinstance(item, ast.Constant) and isinstance(item.value, str))
    return exports


def facade_collisions(manifest, baseline, blob):
    candidates = defaultdict(set)
    for old_child in manifest.module_targets:
        owner, _, name = old_child.rpartition(".")
        if not owner:
            continue
        repo, filename = source(manifest.moves[old_child])
        module = PurePosixPath(filename)
        parent = module.parent.parent if module.name == "__init__.py" else module.parent
        initializer = (repo, (parent / "__init__.py").as_posix())
        if initializer in baseline:
            candidates[(initializer, owner)].add(name)

    bindings = set()
    for (initializer, owner), children in candidates.items():
        exports = package_exports(blob(initializer), owner)
        bindings.update(f"{owner}.{name}" for name in children & exports)
    return bindings


def relative_import(owner, package_name, original_level):
    if not original_level or not package_name:
        return owner
    owner_parts = owner.split(".")
    package_parts = package_name.split(".")
    common = 0
    for left, right in zip(owner_parts, package_parts):
        if left != right:
            break
        common += 1
    if not common:
        return owner
    return "." * (len(package_parts) - common + 1) + ".".join(owner_parts[common:])


class SourceText:
    """Convert parser offsets to character spans without changing source encoding."""

    def __init__(self, data):
        self.encoding, _ = tokenize.detect_encoding(io.BytesIO(data).readline)
        self.text = data.decode(self.encoding)
        self.lines = re.findall(r"[^\r\n]*(?:\r\n|\r|\n|$)", self.text)
        self.starts = [0]
        for line in self.lines:
            self.starts.append(self.starts[-1] + len(line))

    def offset(self, line, utf8_col):
        index = line - 1
        column = len(self.lines[index].encode("utf-8")[:utf8_col].decode("utf-8"))
        return self.starts[index] + column

    def span(self, node):
        return self.offset(node.lineno, node.col_offset), self.offset(node.end_lineno, node.end_col_offset)

    def string(self, node):
        start, end = self.span(node)
        return self.text[start:end]

    def newline(self):
        match = re.search(r"\r\n|\r|\n", self.text)
        return match[0] if match else "\n"


def replace_spans(text, edits):
    previous = len(text)
    for start, end, replacement in sorted(edits, reverse=True):
        require(0 <= start <= end <= previous, "overlapping import token edits")
        text = text[:start] + replacement + text[end:]
        previous = start
    return text


def changed_module_tokens(original, destination):
    """Preserve dotted-name spacing whenever each token has an exact counterpart."""
    tokens = re.findall(r"[^\W\d]\w*|\.", original, re.UNICODE)
    wanted = re.findall(r"[^\W\d]\w*|\.", destination, re.UNICODE)
    compact = "".join(tokens)
    if not re.fullmatch(r"[.\w\t ]+", original):
        raise Refusal("nontrivial module-token trivia")
    if original == compact:
        return destination
    if len(tokens) != len(wanted):
        raise Refusal("dotted-module spacing has no direct token counterpart")
    spans = list(re.finditer(r"[^\W\d]\w*|\.", original, re.UNICODE))
    return replace_spans(original, [(m.start(), m.end(), w) for m, w in zip(spans, wanted)])


def plain_import(node, source_text, mapping, pending):
    edits = []
    for alias in node.names:
        destination = mapping.get(alias.name, alias.name)
        if destination == alias.name:
            continue
        if "." in alias.name and alias.asname is None:
            pending(node.lineno, f"unaliased dotted import {alias.name} binds its root; inspect its qualified uses")
            continue
        start, end = source_text.span(alias)
        text = source_text.text[start:end]
        name = re.match(r"[.\w]+(?:[ \t]*\.[ \t]*\w+)*", text)
        require(name is not None, "cannot locate the import name")
        replacement = changed_module_tokens(name[0], destination)
        if alias.asname is None and destination.split(".")[0] != alias.name:
            replacement += f" as {alias.name}"
        edits.append((start, start + name.end(), replacement))
    return edits


def from_import(node, source_text, old_package, new_package, manifest, facade_bindings,
                facade_references, report):
    mapping = manifest.module_targets
    original = "." * node.level + (node.module or "")
    old_owner = importlib.util.resolve_name(original, old_package) if node.level else original
    first, _ = source_text.span(node.names[0])
    start, end = source_text.span(node)
    prefix = source_text.text[start:first]
    header = re.match(r"from(?P<gap>\s+)(?P<module>[.\w\t ]*?)(?P<sp>\s+)import\b", prefix)
    destinations = []
    for alias in node.names:
        old_child = f"{old_owner}.{alias.name}"
        owner = mapping.get(old_owner, old_owner)
        name = alias.name
        if (old_owner, name) in manifest.symbols or (
                name == "*" and any(owner_name == old_owner for owner_name, _ in manifest.symbols)):
            report("symbol-import", f"line {node.lineno}: follows the current definition of {old_owner}.{name}")
        elif old_child in facade_bindings:
            facade_references.add(f"resolved-import:{old_child}")
        elif old_child in mapping:
            owner, _, name = mapping[old_child].rpartition(".")
            require(bool(owner), f"{old_child} becomes a top-level import")
        rendered = (original if owner == old_owner and old_package == new_package
                    else relative_import(owner, new_package, node.level))
        destinations.append((rendered, name))
    if all(owner == original and name == alias.name
           for alias, (owner, name) in zip(node.names, destinations)):
        return []
    require(header is not None, f"cannot locate from-import header: {original}")

    edits = []
    module_start = start + header.start("module")
    module_end = start + header.end("module")
    first_owner = destinations[0][0]
    if first_owner != original:
        edits.append((module_start, module_end, changed_module_tokens(header["module"], first_owner)))

    parenthesized = "(" in prefix[header.end():]
    newline = source_text.newline()
    indent = source_text.text[source_text.starts[node.lineno - 1]:start]
    for index, (alias, (owner, name)) in enumerate(zip(node.names, destinations)):
        alias_start, _ = source_text.span(alias)
        if name != alias.name:
            replacement = name if alias.asname else f"{name} as {alias.name}"
            require(source_text.text.startswith(alias.name, alias_start),
                    f"cannot locate exact imported name: {alias.name}")
            edits.append((alias_start, alias_start + len(alias.name), replacement))
        if not index or owner == destinations[index - 1][0]:
            continue
        _, previous_end = source_text.span(node.names[index - 1])
        separator = source_text.text[previous_end:alias_start]
        comma = re.match(r"[ \t]*,", separator)
        require(comma is not None, "cannot locate separator for a split import")
        trivia = separator[comma.end():]
        if parenthesized:
            break_line = re.search(r"\r\n|\r|\n", trivia)
            if break_line and not indent.strip():
                # The comma and its trailing comment stay with the preceding name.
                point = previous_end + comma.end() + break_line.end()
                edits.append((point, point, f"{indent}){newline}{indent}from {owner} import ({newline}"))
            else:
                require(not break_line, "cannot split a multiline inline import")
                point = previous_end + comma.end()
                edits.append((point, point, f"); from {owner} import ("))
        else:
            require(not trivia.strip(), "cannot split a continued unparenthesized import")
            if not indent.strip() and "\n" not in trivia and "\r" not in trivia:
                replacement = f"{newline}{indent}from {owner} import "
            else:
                replacement = f"; from {owner} import "
            edits.append((previous_end, alias_start, replacement))
    return edits


def rewrite_imports(entry, destination, data, manifest, facade_bindings, hints, report):
    source_text = SourceText(data)
    path = describe(entry)
    tree = ast.parse(source_text.text, filename=path)
    old_package = package(entry, manifest.old_modules, "old_module")
    new_package = package(destination, manifest.new_modules, "new_module")
    edits = []
    facade_references = set()

    def pending(line, issue):
        report("ambiguous-import", f"line {line}: {issue}")

    for node in ast.walk(tree):
        try:
            if isinstance(node, ast.Import):
                edits.extend(plain_import(node, source_text, manifest.module_targets, pending))
            elif isinstance(node, ast.ImportFrom):
                edits.extend(from_import(node, source_text, old_package, new_package, manifest,
                                         facade_bindings, facade_references, report))
        except (ImportError, Refusal) as exc:
            pending(node.lineno, str(exc))

    if hints and not (entry[0] == "substrate-ui" and entry[1] in FIXTURES):
        literal_hints = [hint for hint in hints.split("; ")
                         if hint and not hint.startswith("resolved-import:")]
        if literal_hints:
            literal = re.compile(r"(?<![\w.])(?:" + "|".join(map(re.escape, literal_hints)) + r")(?![\w.])")
            for node in ast.walk(tree):
                if isinstance(node, ast.Constant) and isinstance(node.value, str):
                    match = literal.search(node.value)
                    if match:
                        report("literal-reference", f"line {node.lineno}: {match[0]}")
    if not edits:
        return data, facade_references
    updated = replace_spans(source_text.text, edits)
    try:
        ast.parse(updated, filename=path)
    except SyntaxError as exc:
        pending(exc.lineno, "rewritten import statement failed to parse")
        return data, facade_references
    return updated.encode(source_text.encoding), facade_references


@dataclass(frozen=True)
class Output:
    data: bytes
    mode: str


@dataclass
class Plan:
    heads: dict
    counts: dict
    writes: dict[PathKey, Output] = field(default_factory=dict)
    removals: set[PathKey] = field(default_factory=set)
    operations: list[dict] = field(default_factory=list)
    pending: list[dict] = field(default_factory=list)

    @property
    def changed(self):
        return self.writes.keys() | self.removals

    def operation(self, kind, origin, destination=None):
        record = {"kind": kind, "source": describe(origin)}
        if destination:
            record["destination"] = describe(destination)
        self.operations.append(record)

    def delay(self, kind, origin, destination, detail, owners):
        self.pending.append({"kind": kind, "source": describe(origin),
                             "destination": describe(destination), "detail": detail,
                             "later_scope": owners})

    def summary(self):
        return {
            "sprint": SPRINT,
            "heads": self.heads,
            "ledger_counts": self.counts,
            "operation_counts": dict(Counter(row["kind"] for row in self.operations)),
            "pending_counts": dict(Counter(row["kind"] for row in self.pending)),
            "operations": self.operations,
            "pending": self.pending,
            "changed_files": [
                {"path": describe(entry), "result": "write", "mode": self.writes[entry].mode,
                 "sha256": digest(self.writes[entry].data)}
                if entry in self.writes else {"path": describe(entry), "result": "remove"}
                for entry in sorted(self.changed)
            ],
        }


def build_plan(pair, manifest):
    require(pair.baseline.keys() == manifest.sources.keys(), "unknown file path or incomplete baseline file ledger")
    plan = Plan(pair.heads, {
        "file_state": len(manifest.operations), "module_moves": len(manifest.moves),
        "symbol_moves": len(manifest.symbols), "resource_edits": len(manifest.resources),
        "resource_copies": len(manifest.copies), "reference_callers": len(manifest.references),
        "sprint_operations": len(manifest.scoped), "checkpoints": len(manifest.checkpoints),
    })
    with pair.blobs() as blob:
        facade_bindings = facade_collisions(manifest, pair.baseline, blob)
        for (origin, destination), row in sorted(manifest.scoped.items()):
            action, method = row["action"], row["method"]
            def delay(kind, detail, owners=None):
                plan.delay(kind, origin, destination, detail,
                           manifest.pending_owners(origin, destination) if owners is None else owners)

            if action == "merge_symbols":
                require(method == "merge_symbols", f"unknown merge method: {method}")
                module = manifest.old_modules.get(origin)
                require(module is not None and any(owner == module["old_module"] for owner, _ in manifest.symbols),
                        f"no symbol ledger for merge: {origin}")
                delay("symbol-merge", "retain source until its definition has moved",
                      manifest.pending_owners(origin, target(module)))
                continue
            if action == "remove_empty_marker":
                require(method == "remove_documented_marker" and origin[1].endswith("/__init__.py"),
                        f"invalid marker removal: {origin}")
                body = ast.parse(blob(origin)).body
                require(not body or len(body) == 1 and isinstance(body[0], ast.Expr)
                        and isinstance(body[0].value, ast.Constant) and isinstance(body[0].value.value, str),
                        f"marker has executable content: {describe(origin)}")
                plan.operation("remove-marker", origin)
                plan.removals.add(origin)
                continue
            if action == "create":
                require(method == "copy_historical_data" and destination in manifest.copies,
                        f"unknown creation in {SPRINT}: {destination}")
                copy = manifest.copies[destination]
                origin = key(copy["source_repository"], copy["source_path"])
                plan.writes[destination] = Output(blob(origin), pair.baseline[origin].mode)
                plan.operation("copy", origin, destination)
                continue
            if action == "edit_contract":
                require(method == "keep_and_update_consumers" and destination in manifest.resource_paths,
                        f"unknown semantic edit: {describe(origin)}")
                delay("resource-edit", "apply later using the resource locator and invariant")
                continue
            moving = action in {"move", "move_and_split"}
            require(moving and method in MOVE_METHODS or action == "edit_references"
                    and method in {"keep_and_update_consumers", "update_executable_fixture_imports_only"},
                    f"unknown {SPRINT} edit method: {describe(origin)} ({action}, {method})")
            if action == "move_and_split":
                delay("semantic-split", "relocate primary file; defer extraction or resource logic")
            require(not moving or destination not in pair.baseline,
                    f"destination collision with tracked path: {describe(destination)}")
            refs = manifest.references.get(origin)
            require(action != "edit_references" or refs is not None,
                    f"unrecorded reference edit: {describe(origin)}")
            if action == "edit_references":
                fixture = origin[0] == "substrate-ui" and origin[1] in FIXTURES
                require(fixture == (method == "update_executable_fixture_imports_only"),
                        f"unexpected fixture edit: {describe(origin)}")
            original = blob(origin)
            updated = original
            if refs and protected(origin, manifest):
                delay("protected-reference", "preserve historical or fixture bytes")
            elif refs and not origin[1].endswith(".py"):
                delay("non-python-reference", "requires a scoped resource, configuration or documentation edit")
            elif origin[1].endswith(".py") and not protected(origin, manifest):
                hints = refs["matched_old_references"] if refs else ""
                facade_references = set()
                try:
                    updated, facade_references = rewrite_imports(
                        origin, destination, original, manifest, facade_bindings, hints, delay)
                except (SyntaxError, UnicodeError) as exc:
                    delay("ambiguous-import", f"cannot parse Python source: {exc}")
                if not refs and original != updated and not (moving and origin in manifest.old_modules):
                    delay("unlisted-import-caller", "import edit refused outside the reference and moved-module allowlists")
                    updated = original
                if (refs and action == "edit_references" and original == updated
                        and not set(hints.split("; ")) <= facade_references):
                    delay("unchanged-reference", "no unambiguous Python import change for this ledger row")
            if moving:
                plan.removals.add(origin)
                plan.operation("move", origin, destination)
            if updated != original:
                plan.operation("import-edit", origin, destination)
            if moving or updated != original:
                plan.writes[destination] = Output(updated, pair.baseline[origin].mode)
    require(not plan.removals.intersection(plan.writes), "destination collision with a removed source")
    folded = {}
    for entry in plan.writes:
        casefolded = (entry[0], unicodedata.normalize("NFC", entry[1]).casefold())
        require(casefolded not in folded, f"destination collision after path normalization: {describe(entry)}")
        folded[casefolded] = entry
    for repo, path in folded:
        for parent in PurePosixPath(path).parents:
            require((repo, parent.as_posix()) not in folded,
                    f"destination collision between output file and parent: {repo}:{path}")
    return plan


def preflight(pair, plan):
    pair.check_heads()
    for entry in sorted(plan.writes.keys() - pair.baseline.keys()):
        require(not os.path.lexists(pair.path(entry)),
                f"destination collision or already-applied transaction: {describe(entry)}")
    pair.check_status(set())
    for entry, info in sorted(pair.baseline.items()):
        pair.check_file(entry, info.sha256, info.mode, info.symlink_target)


def write_file(path, data, mode, replace):
    fd, temporary = tempfile.mkstemp(prefix=".r3-relocate-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(data)
            os.fchmod(stream.fileno(), 0o755 if mode == "100755" else 0o644)
        if replace:
            os.replace(temporary, path)
        else:
            os.link(temporary, path)
    finally:
        if os.path.lexists(temporary):
            os.unlink(temporary)


def apply(pair, plan):
    require(bool(plan.changed), "no mechanical changes to apply")
    modified = []
    created_dirs = []
    with pair.blobs() as blob:
        try:
            for entry, output in sorted(plan.writes.items()):
                path = pair.path(entry)
                missing = []
                parent = path.parent
                while not parent.exists():
                    missing.append(parent)
                    parent = parent.parent
                for parent in reversed(missing):
                    parent.mkdir()
                    created_dirs.append(parent)
                write_file(path, output.data, output.mode, replace=entry in pair.baseline)
                modified.append(entry)
            for entry in sorted(plan.removals):
                pair.path(entry).unlink()
                modified.append(entry)
        except BaseException as error:
            failures = []
            for entry in reversed(modified):
                try:
                    path = pair.path(entry)
                    if entry in pair.baseline:
                        write_file(path, blob(entry), pair.baseline[entry].mode, replace=True)
                    else:
                        path.unlink()
                except (OSError, Refusal) as exc:
                    failures.append(f"{describe(entry)}: {exc}")
            for directory in reversed(created_dirs):
                try:
                    directory.rmdir()
                except OSError as exc:
                    failures.append(str(exc))
            if failures:
                raise Refusal("rollback incomplete: " + "; ".join(failures)) from error
            raise


def parser(description):
    cli = argparse.ArgumentParser(description=description)
    cli.add_argument("--manifest-root", type=Path, required=True, help="directory containing final-state-r3 and implementation-r3")
    cli.add_argument("--hash-dir", type=Path, required=True, help="directory containing both HEAD hash manifests")
    for repo, head in zip(REPOSITORIES, HEADS):
        cli.add_argument(f"--{repo}", type=Path, required=True, help=f"{repo} worktree root")
        cli.add_argument(f"--{repo}-head", default=head, help=f"expected {repo} baseline commit")
    return cli


def main():
    cli = parser(__doc__)
    mode = cli.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="validate and print the plan without applying it (default)")
    mode.add_argument("--apply", action="store_true", help="apply the mechanical plan to both supplied worktrees")
    args = cli.parse_args()
    try:
        pair = Pair(args)
        manifest = Manifest(args.manifest_root)
        with pair.locked():
            plan = build_plan(pair, manifest)
            preflight(pair, plan)
            if args.apply:
                apply(pair, plan)
        print(json.dumps(plan.summary(), indent=2, sort_keys=True))
        return 0
    except (Refusal, OSError, ValueError, KeyError, TypeError, SyntaxError) as exc:
        print(f"refused: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

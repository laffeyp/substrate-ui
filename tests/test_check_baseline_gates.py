# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""scripts/checks/source_files.py and the gates built on it (check_file_size, check_private_imports,
check_names): each verdict on throwaway git repositories, with the baseline files and the card
entries pointed into tmp_path so no test reads or writes the committed ones."""

from __future__ import annotations

import json
from pathlib import Path

import check_file_size
import check_names
import check_private_imports
import pytest
import source_files
from support.gate_repositories import write_tracked
from baselines import entries

CLEAN = "def tidy() -> int:\n    return 1\n"


@pytest.fixture
def repositories(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> dict[str, Path]:
    roots = {"substrate-ui": tmp_path / "ui", "substrate": tmp_path / "kernel"}
    monkeypatch.setattr(source_files, "REPOSITORIES", roots)
    monkeypatch.setattr(entries, "ENTRIES", tmp_path / "entries")
    for module, name in (
        (check_file_size, "file_size"),
        (check_private_imports, "private_imports"),
        (check_names, "names"),
    ):
        monkeypatch.setattr(module, "BASELINE", tmp_path / f"{name}.json")
    return roots


def test_source_files_lists_tracked_sources_of_both_repositories(repositories) -> None:
    write_tracked(
        repositories["substrate-ui"],
        {
            "a.py": CLEAN,
            "views/b.tsx": "export const b = 1;\n",
            "notes.md": "text\n",
            "runs/output.py": CLEAN,
            "_deprecated/old.py": CLEAN,
            "harness/fixtures/code/input.py": CLEAN,
            "signals_gen.py": CLEAN,
            "web/kinds.gen.ts": "export {};\n",
            "gone.py": CLEAN,
        },
    )
    (repositories["substrate-ui"] / "gone.py").unlink()
    write_tracked(repositories["substrate"], {"k.py": CLEAN, "c.ts": "export {};\n"})
    assert source_files.source_files() == [
        Path("substrate/c.ts"),
        Path("substrate/k.py"),
        Path("substrate-ui/a.py"),
        Path("substrate-ui/views/b.tsx"),
    ]


def test_source_files_skips_frozen_and_generated_paths() -> None:
    skipped = [
        "process/plan.py",
        "docs/page.py",
        "pkg/node_modules/x.ts",
        "a/product_imports.json",
        "harness/gate_index.ts",
        "deep/harness/fixtures/code/x.py",
    ]
    assert all(source_files.skipped(path) for path in skipped)
    assert not source_files.skipped("harness/fixtures/other/x.py")


def test_source_files_resolves_a_path_to_its_repository(repositories) -> None:
    assert source_files.absolute(Path("substrate/x/y.py")) == repositories["substrate"] / "x/y.py"


def long_file(lines: int) -> str:
    return "x = 1\n" * lines


def test_file_size_fails_a_file_over_the_limit_that_no_baseline_holds(repositories, capsys) -> None:
    write_tracked(repositories["substrate-ui"], {"big.py": long_file(501), "ok.py": long_file(500)})
    write_tracked(repositories["substrate"], {"k.py": CLEAN})
    assert check_file_size.main([]) == 1
    assert capsys.readouterr().out.splitlines() == [
        "substrate-ui/big.py: 501 lines at 100 columns, over 500"
    ]


def test_file_size_measures_a_file_through_its_wrapped_lines(repositories) -> None:
    write_tracked(repositories["substrate-ui"], {"wide.py": "y = '" + "z" * 300 + "'\n"})
    assert check_file_size.file_size(Path("substrate-ui/wide.py")) == 4


def test_file_size_update_writes_the_baseline_and_then_holds(repositories, capsys) -> None:
    write_tracked(repositories["substrate-ui"], {"big.py": long_file(501)})
    write_tracked(repositories["substrate"], {"k.py": CLEAN})
    assert check_file_size.main(["--update"]) == 0
    assert json.loads(check_file_size.BASELINE.read_text()) == {"substrate-ui/big.py": 501}
    assert capsys.readouterr().out == "check_file_size: 1 files over 500 held in the baseline\n"


def test_file_size_fails_a_file_that_outgrew_its_baseline(repositories, capsys) -> None:
    write_tracked(repositories["substrate-ui"], {"big.py": long_file(520)})
    write_tracked(repositories["substrate"], {"k.py": CLEAN})
    check_file_size.BASELINE.write_text(json.dumps({"substrate-ui/big.py": 510}))
    assert check_file_size.main([]) == 1
    assert (
        capsys.readouterr().out == "substrate-ui/big.py: 520 lines at 100 columns, baseline 510\n"
    )


def test_file_size_applies_a_card_entry_over_the_baseline(repositories, tmp_path, capsys) -> None:
    write_tracked(repositories["substrate-ui"], {"big.py": long_file(520)})
    write_tracked(repositories["substrate"], {"k.py": CLEAN})
    check_file_size.BASELINE.write_text(json.dumps({"substrate-ui/big.py": 510}))
    (tmp_path / "entries").mkdir()
    (tmp_path / "entries" / "card.json").write_text(
        json.dumps({"file_size": {"substrate-ui/big.py": 520}})
    )
    assert check_file_size.main([]) == 0
    assert "1 files over 500 held" in capsys.readouterr().out


@pytest.mark.parametrize(
    ("lines", "held", "verdict"),
    [
        (520, 570, 0),
        (520, 571, "substrate-ui/big.py: 520 lines at 100 columns, baseline 571 is 51 too high"),
        (
            499,
            510,
            "substrate-ui/big.py: 499 lines at 100 columns, no longer over 500; drop its entry",
        ),
    ],
)
def test_file_size_fails_a_baseline_the_file_has_shrunk_below(
    repositories, capsys, lines, held, verdict
) -> None:
    write_tracked(repositories["substrate-ui"], {"big.py": long_file(lines)})
    write_tracked(repositories["substrate"], {"k.py": CLEAN})
    check_file_size.BASELINE.write_text(json.dumps({"substrate-ui/big.py": held}))
    failed = check_file_size.main([])
    printed = capsys.readouterr().out
    assert (failed, printed) == (1, f"{verdict}\n") if verdict else failed == 0


PRIVATE_SOURCE = """\
import os.path
import json as js
from .mod import _secret, public
from pkg import __dunder__
a = os._exit
b = js._default_encoder
c = other._x
d = os.path._split
e = factory()._hidden
f = os.path.__name__
"""


def test_private_imports_names_each_private_use(repositories) -> None:
    write_tracked(repositories["substrate-ui"], {"m.py": PRIVATE_SOURCE})
    assert check_private_imports.findings(Path("substrate-ui/m.py")) == [
        (3, "from .mod import _secret"),
        (5, "os._exit"),
        (6, "js._default_encoder"),
        (8, "os.path._split"),
    ]


def test_private_imports_reads_a_file_that_does_not_parse_as_clean(repositories) -> None:
    write_tracked(repositories["substrate-ui"], {"broken.py": "def (:\n"})
    assert check_private_imports.findings(Path("substrate-ui/broken.py")) == []


def test_private_imports_tells_private_from_dunder_names() -> None:
    assert check_private_imports.private("_x")
    assert not check_private_imports.private("__x__")
    assert not check_private_imports.private("x")


def test_private_imports_main_fails_a_file_over_its_baseline(repositories, capsys) -> None:
    write_tracked(repositories["substrate-ui"], {"m.py": PRIVATE_SOURCE, "n.py": CLEAN})
    write_tracked(repositories["substrate"], {"k.py": CLEAN})
    assert check_private_imports.main([]) == 1
    lines = capsys.readouterr().out.splitlines()
    assert lines[0] == "substrate-ui/m.py: 4 private imports, baseline 0"
    assert lines[1] == "  substrate-ui/m.py:3 from .mod import _secret"
    assert len(lines) == 5


def test_private_imports_main_holds_findings_the_baseline_names(repositories, capsys) -> None:
    write_tracked(repositories["substrate-ui"], {"m.py": PRIVATE_SOURCE})
    write_tracked(repositories["substrate"], {"k.py": CLEAN})
    assert check_private_imports.main(["--update"]) == 0
    assert json.loads(check_private_imports.BASELINE.read_text()) == {"substrate-ui/m.py": 4}
    assert capsys.readouterr().out == "check_private_imports: 4 findings in 1 files held\n"


NAMED_SOURCE = """\
import numbers as num
def run(arg, count):
    buf = 1
    first, (second, *rest_len) = 1, (2, 3)
    total: int = 0
    total += 1
    if (val := total):
        pass
    for tmp in []:
        pass
    return tmp_path, buf, num
class Doc:
    pass
"""


def test_names_finds_each_abbreviated_python_declaration(repositories) -> None:
    write_tracked(repositories["substrate-ui"], {"m.py": NAMED_SOURCE})
    found = check_names.findings(Path("substrate-ui/m.py"))
    assert [name for _, name in found] == ["num", "arg", "buf", "rest_len", "val", "Doc"]


def test_names_splits_words_on_underscores_and_case_changes() -> None:
    assert check_names.abbreviated("parseMsg")
    assert check_names.abbreviated("the_cfg_file")
    assert not check_names.abbreviated("message")
    assert not check_names.abbreviated("tmp_path")


def test_names_reads_typescript_declarations(repositories) -> None:
    write_tracked(
        repositories["substrate-ui"],
        {
            "m.ts": (
                "const btn = 1;\nlet cfg, other;\nfunction* cmd() {}\nclass Ctx {}\n"
                "interface Opts {}\ntype Val = number;\nenum Msg { A }\nconst enum Fine { A }\n"
            )
        },
    )
    found = check_names.findings(Path("substrate-ui/m.ts"))
    assert [name for _, name in found] == ["btn", "cfg", "cmd", "Ctx", "Opts", "Val", "Msg"]


def test_names_reads_a_file_that_does_not_parse_as_clean(repositories) -> None:
    write_tracked(repositories["substrate-ui"], {"broken.py": "def (:\n"})
    assert check_names.findings(Path("substrate-ui/broken.py")) == []


def test_names_reports_retired_words_within_the_named_folders(repositories, capsys) -> None:
    write_tracked(
        repositories["substrate-ui"],
        {"web/m.py": "def legacyOpen():\n    pass\n", "other/n.py": "def legacy():\n    pass\n"},
    )
    write_tracked(repositories["substrate"], {"k.py": "def legacy():\n    pass\n"})
    assert check_names.main(["--retired", "legacy,", "web", "other/"]) == 0
    captured = capsys.readouterr()
    assert captured.out.splitlines() == ["other/n.py:1 legacy", "web/m.py:1 legacyOpen"]
    assert captured.err == "check_names: 2 names hold a retired word\n"


def test_names_main_fails_a_file_over_its_baseline_and_updates(repositories, capsys) -> None:
    write_tracked(repositories["substrate-ui"], {"m.py": NAMED_SOURCE, "n.py": CLEAN})
    write_tracked(repositories["substrate"], {"k.py": CLEAN})
    assert check_names.main([]) == 1
    lines = capsys.readouterr().out.splitlines()
    assert lines[0] == "substrate-ui/m.py: 6 abbreviated names, baseline 0"
    assert lines[1] == "  substrate-ui/m.py:1 num"
    assert check_names.main(["--update"]) == 0
    assert json.loads(check_names.BASELINE.read_text()) == {"substrate-ui/m.py": 6}
    assert capsys.readouterr().out == "check_names: 6 findings in 1 files held\n"


@pytest.mark.parametrize("module", [check_file_size, check_names, check_private_imports])
def test_a_baseline_entry_for_a_deleted_file_fails(repositories, capsys, module) -> None:
    write_tracked(repositories["substrate-ui"], {"m.py": CLEAN})
    write_tracked(repositories["substrate"], {"k.py": CLEAN})
    module.BASELINE.write_text(json.dumps({"substrate-ui/gone.py": 600}))
    assert module.main([]) == 1
    assert capsys.readouterr().out == (
        "substrate-ui/gone.py: in the baseline but the file is gone; drop its entry\n"
    )


@pytest.mark.parametrize("module", [check_file_size, check_names, check_private_imports])
def test_a_repository_with_no_source_file_fails(repositories, module) -> None:
    write_tracked(repositories["substrate-ui"], {"m.py": CLEAN})
    write_tracked(repositories["substrate"], {"notes.md": "text\n"})
    with pytest.raises(SystemExit, match="substrate gives no .* file to read"):
        module.main([])


@pytest.mark.parametrize("module", [check_file_size, check_names, check_private_imports])
def test_a_repository_that_is_gone_fails(repositories, module) -> None:
    write_tracked(repositories["substrate-ui"], {"m.py": CLEAN})
    with pytest.raises(SystemExit, match="substrate gives no .* file to read"):
        module.main([])


def test_private_imports_fails_a_repository_with_no_python(repositories) -> None:
    write_tracked(repositories["substrate-ui"], {"m.py": CLEAN})
    write_tracked(repositories["substrate"], {"w.ts": "export {};\n"})
    with pytest.raises(SystemExit, match=r"substrate gives no \*\.py file to read"):
        check_private_imports.main([])

#!/usr/bin/env python3
"""Structural checks for an Xcode project file.

A malformed project.pbxproj fails in the worst possible way: Xcode refuses to
open the project and says almost nothing about why. This parses the OpenStep
plist subset that pbxproj uses and checks the things that actually break --
unbalanced delimiters, objects missing an `isa`, and references pointing at
objects that do not exist.

Usage: Tools/validate-pbxproj.py [path/to/project.pbxproj]
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

OBJECT_ID = re.compile(r"^[0-9A-F]{24}$")


class ParseError(Exception):
    pass


class Parser:
    """A minimal parser for the OpenStep plist dialect pbxproj is written in."""

    def __init__(self, text: str) -> None:
        self.text = text
        self.pos = 0

    def error(self, message: str) -> ParseError:
        line = self.text.count("\n", 0, self.pos) + 1
        return ParseError(f"line {line}: {message}")

    def skip_trivia(self) -> None:
        while self.pos < len(self.text):
            char = self.text[self.pos]
            if char in " \t\r\n":
                self.pos += 1
            elif self.text.startswith("//", self.pos):
                end = self.text.find("\n", self.pos)
                self.pos = len(self.text) if end == -1 else end
            elif self.text.startswith("/*", self.pos):
                end = self.text.find("*/", self.pos + 2)
                if end == -1:
                    raise self.error("unterminated block comment")
                self.pos = end + 2
            else:
                return

    def parse_value(self):
        self.skip_trivia()
        if self.pos >= len(self.text):
            raise self.error("unexpected end of file")
        char = self.text[self.pos]
        if char == "{":
            return self.parse_dict()
        if char == "(":
            return self.parse_array()
        if char == '"':
            return self.parse_quoted()
        return self.parse_bare()

    def parse_dict(self) -> dict:
        self.pos += 1  # consume '{'
        result: dict[str, object] = {}
        while True:
            self.skip_trivia()
            if self.pos >= len(self.text):
                raise self.error("unterminated dictionary")
            if self.text[self.pos] == "}":
                self.pos += 1
                return result
            key = self.parse_value()
            self.skip_trivia()
            if self.pos >= len(self.text) or self.text[self.pos] != "=":
                raise self.error(f"expected '=' after key {key!r}")
            self.pos += 1
            value = self.parse_value()
            self.skip_trivia()
            if self.pos < len(self.text) and self.text[self.pos] == ";":
                self.pos += 1
            else:
                raise self.error(f"expected ';' after value for key {key!r}")
            result[str(key)] = value

    def parse_array(self) -> list:
        self.pos += 1  # consume '('
        result: list[object] = []
        while True:
            self.skip_trivia()
            if self.pos >= len(self.text):
                raise self.error("unterminated array")
            if self.text[self.pos] == ")":
                self.pos += 1
                return result
            result.append(self.parse_value())
            self.skip_trivia()
            if self.pos < len(self.text) and self.text[self.pos] == ",":
                self.pos += 1

    def parse_quoted(self) -> str:
        self.pos += 1  # consume opening quote
        chars: list[str] = []
        while self.pos < len(self.text):
            char = self.text[self.pos]
            if char == "\\":
                chars.append(self.text[self.pos + 1])
                self.pos += 2
                continue
            if char == '"':
                self.pos += 1
                return "".join(chars)
            chars.append(char)
            self.pos += 1
        raise self.error("unterminated string")

    def parse_bare(self) -> str:
        start = self.pos
        while self.pos < len(self.text) and self.text[self.pos] not in " \t\r\n;,=(){}\"":
            self.pos += 1
        if self.pos == start:
            raise self.error(f"unexpected character {self.text[self.pos]!r}")
        return self.text[start:self.pos]


def collect_references(value, found: set[str]) -> None:
    """Every 24-hex-character token anywhere in the tree is an object reference."""
    if isinstance(value, str):
        if OBJECT_ID.match(value):
            found.add(value)
    elif isinstance(value, list):
        for item in value:
            collect_references(item, found)
    elif isinstance(value, dict):
        for key, item in value.items():
            if OBJECT_ID.match(key):
                found.add(key)
            collect_references(item, found)


def validate(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    problems: list[str] = []

    if not text.lstrip().startswith("// !$*UTF8*$!"):
        problems.append("missing the '// !$*UTF8*$!' header Xcode writes")

    parser = Parser(text)
    root = parser.parse_value()
    parser.skip_trivia()
    if parser.pos != len(text):
        problems.append(f"trailing content after the root dictionary at offset {parser.pos}")

    if not isinstance(root, dict):
        return problems + ["root value is not a dictionary"]

    for key in ("archiveVersion", "objectVersion", "objects", "rootObject"):
        if key not in root:
            problems.append(f"missing required top-level key '{key}'")

    objects = root.get("objects")
    if not isinstance(objects, dict):
        return problems + ["'objects' is not a dictionary"]

    defined = set(objects.keys())

    for identifier, obj in objects.items():
        if not OBJECT_ID.match(identifier):
            problems.append(f"object id {identifier!r} is not 24 uppercase hex characters")
        if not isinstance(obj, dict):
            problems.append(f"object {identifier} is not a dictionary")
        elif "isa" not in obj:
            problems.append(f"object {identifier} has no 'isa'")

    referenced: set[str] = set()
    collect_references(root, referenced)

    for reference in sorted(referenced - defined):
        problems.append(f"reference to undefined object {reference}")

    root_object = root.get("rootObject")
    if isinstance(root_object, str) and root_object not in defined:
        problems.append(f"rootObject {root_object} is not defined")
    elif isinstance(root_object, str):
        project = objects[root_object]
        if project.get("isa") != "PBXProject":
            problems.append("rootObject does not point at a PBXProject")
        for key in ("mainGroup", "targets", "buildConfigurationList"):
            if key not in project:
                problems.append(f"PBXProject is missing '{key}'")

    targets = [o for o in objects.values() if isinstance(o, dict) and o.get("isa") == "PBXNativeTarget"]
    if not targets:
        problems.append("no PBXNativeTarget found")
    for target in targets:
        for key in ("buildPhases", "buildConfigurationList", "productReference", "productType"):
            if key not in target:
                problems.append(f"target {target.get('name', '?')} is missing '{key}'")

    unreachable = defined - referenced - {root_object if isinstance(root_object, str) else ""}
    for identifier in sorted(unreachable):
        isa = objects[identifier].get("isa", "?") if isinstance(objects[identifier], dict) else "?"
        problems.append(f"object {identifier} ({isa}) is defined but never referenced")

    return problems


def main() -> int:
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("Spoken.xcodeproj/project.pbxproj")
    if not path.exists():
        print(f"not found: {path}", file=sys.stderr)
        return 2

    try:
        problems = validate(path)
    except ParseError as error:
        print(f"{path}: parse error: {error}", file=sys.stderr)
        return 1

    if problems:
        print(f"{path}: {len(problems)} problem(s)", file=sys.stderr)
        for problem in problems:
            print(f"  - {problem}", file=sys.stderr)
        return 1

    print(f"{path}: OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())

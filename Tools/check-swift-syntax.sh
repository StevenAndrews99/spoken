#!/usr/bin/env bash
# Parse-checks every Swift source file in the app target.
#
# The app target cannot be compiled anywhere but macOS, since it needs SwiftUI,
# SwiftData and EventKit. Parsing is platform-independent, though, so a Swift
# toolchain on any host can still catch every syntax error before it reaches an
# Xcode build. SpokenKit is fully type-checked separately by `swift test`.
#
# Usage: Tools/check-swift-syntax.sh [path-to-swiftc]
set -uo pipefail

SWIFTC="${1:-$(command -v swiftc || true)}"
if [ -z "$SWIFTC" ]; then
    echo "No swiftc found. Pass a path: Tools/check-swift-syntax.sh /path/to/swiftc" >&2
    exit 2
fi

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
failures=0
checked=0

while IFS= read -r file; do
    checked=$((checked + 1))
    if ! output=$("$SWIFTC" -parse "$file" 2>&1) || [ -n "$output" ]; then
        echo "=== $file"
        echo "$output"
        failures=$((failures + 1))
    fi
done < <(find "$root/Spoken" -name '*.swift' | sort)

echo "parsed $checked file(s), $failures with problems"
[ "$failures" -eq 0 ]

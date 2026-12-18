#!/usr/bin/env bash
set -euo pipefail

DEMO=$(mktemp -d /tmp/nightguard-demo-XXXXXX)

git -C "$DEMO" init -q -b main
git -C "$DEMO" config user.name "NightGuard Demo"
git -C "$DEMO" config user.email "demo@example.invalid"
git -C "$DEMO" config commit.gpgsign false

mkdir -p "$DEMO/src" "$DEMO/tests"

cat > "$DEMO/src/calculator.js" <<'JS'
export function calculateTotal(price, quantity) {
  return price + quantity;
}
JS

cat > "$DEMO/tests/calculator.test.js" <<'JS'
import test from "node:test";
import assert from "node:assert/strict";
import { calculateTotal } from "../src/calculator.js";

test("Calculates total purchase price", () => {
  assert.equal(calculateTotal(10, 3), 30);
});

test("Handles zero quantity", () => {
  assert.equal(calculateTotal(10, 0), 0);
});
JS

printf '{"type":"module","scripts":{"test":"node --test"}}\n' \
  > "$DEMO/package.json"

git -C "$DEMO" add .
git -C "$DEMO" commit -qm "Create controlled repair fixture"

mkdir -p runs
printf '%s\n' "$DEMO" > runs/demo-path

echo "Demo repository: $DEMO"

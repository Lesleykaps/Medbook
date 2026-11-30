import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { paymentSummary } from "../lib/booking/types";

test("clinic and test-wallet return links use the stored payment state", () => {
  assert.equal(
    paymentSummary({ payment_method: "clinic", payment: "due" }),
    "Pay at the clinic when you arrive.",
  );
  assert.equal(
    paymentSummary({ payment_method: "clinic", payment: "void" }),
    "No payment is due at the clinic.",
  );
  assert.match(
    paymentSummary({ payment_method: "ecocash", payment: "pending" }),
    /EcoCash test payment.*Pending/i,
  );
  assert.match(
    paymentSummary({ payment_method: "onemoney", payment: "failed" }),
    /OneMoney test payment.*Failed/i,
  );
});

test("design-system text, focus indicators and control borders meet their contrast thresholds", () => {
  const css = readFileSync("app/tokens.css", "utf8");
  const colors = new Map(
    [...css.matchAll(/--([a-z0-9-]+):\s*(#[a-f0-9]{6});/gi)].map((match) => [
      match[1],
      match[2],
    ]),
  );
  function luminance(token: string) {
    const hex = colors.get(token);
    assert.ok(hex, token);
    const [r, g, b] = hex
      .slice(1)
      .match(/../g)!
      .map((pair) => {
        const x = parseInt(pair, 16) / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function check(text: string, background: string, minimum: number) {
    const a = luminance(text),
      b = luminance(background);
    assert.ok(
      (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= minimum,
      text + " on " + background,
    );
  }
  for (const bg of ["surface", "canvas"]) {
    for (const fg of [
      "text-primary",
      "text-secondary",
      "text-muted",
      "brand-700",
    ])
      check(fg, bg, 4.5);
    for (const fg of ["focus", "control-border"]) check(fg, bg, 3);
  }
  for (const tone of ["danger", "warning", "success", "info"])
    check(tone, tone + "-bg", 4.5);
  for (const bg of ["brand-50", "brand-200", "brand-400"])
    check("text-primary", bg, 4.5);
  for (const button of ["brand-700", "brand-800", "brand-900", "danger"])
    check("surface", button, 4.5);
});

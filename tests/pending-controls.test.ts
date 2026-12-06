import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Button, PendingIndicator } from "../components/ui/foundations";
import { NativePostButton, NativePostForm } from "../components/ui/native-post-form";

test("a pending action stays labeled, exposes busy status, and cannot be clicked again", () => {
  const busy = renderToStaticMarkup(
    createElement(Button, { type: "submit", pending: true, children: "Saving…" }),
  );
  assert.match(busy, /aria-busy="true"/);
  assert.match(busy, /disabled=""/);
  assert.match(busy, /aria-hidden="true"/);
  assert.match(busy, /ui-pending-indicator/);
  assert.match(busy, /Saving…/);
  const idle = renderToStaticMarkup(
    createElement(Button, { type: "submit", children: "Save" }),
  );
  assert.doesNotMatch(idle, /aria-busy|disabled|ui-pending-indicator/);
  assert.match(renderToStaticMarkup(createElement(PendingIndicator)), /aria-hidden="true"/);
});

test("the sign-in form retains a native POST and renders an enabled button without JS", () => {
  const markup = renderToStaticMarkup(
    createElement(NativePostForm, {
      action: "/access/session",
      children: [
        createElement("input", { key: "mode", type: "hidden", name: "mode", value: "login" }),
        createElement(NativePostButton, { key: "submit", children: "Sign in", pendingLabel: "Signing in…" }),
      ],
    }),
  );
  assert.match(markup, /<form(?=[^>]+action="\/access\/session")(?=[^>]+method="post")/);
  assert.match(markup, /name="mode" value="login"/);
  assert.match(markup, /type="submit"/);
  assert.match(markup, />Sign in<\/button>/);
  assert.doesNotMatch(markup, /aria-busy|disabled|ui-pending-indicator/);
});

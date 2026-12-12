import morph from "morphdom";
import { tabs } from "@ui-sdk/core/tabs";
import { createParts, wrappedButton } from "@ui-sdk/web";
import "@ui-sdk/web/button";
import "@ui-sdk/web/input";
import "@ui-sdk/web/field";

if (!customElements.get("pr-tabs")) {
  createParts(tabs, {
    root: { tag: "pr-tabs", display: "block" },
    list: { tag: "pr-tab-list", display: "block" },
    tab: { tag: "pr-tab", target: wrappedButton, display: "contents" },
    panel: { tag: "pr-tab-panel", display: "block" },
  });
}
export { morph };

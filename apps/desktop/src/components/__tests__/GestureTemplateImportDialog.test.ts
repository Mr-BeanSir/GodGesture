import { ConfigDocument } from "@godgesture/shared";
import { clearToasts, ToastViewport, useConfirmDialog } from "@godgesture/ui";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, disposePinia, type Pinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import type { Backend } from "../../api/backend";
import { createMockBackend } from "../../api/mock";
import { i18n, setLocale } from "../../locales";
import { useConfigStore } from "../../stores/config";
import GestureTemplateImportDialog from "../GestureTemplateImportDialog.vue";
import UiConfirmHost from "../UiConfirmHost.vue";

const { useBackend } = vi.hoisted(() => ({ useBackend: vi.fn<() => Backend>() }));
vi.mock("../../api/backend", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../api/backend")>(),
  useBackend,
}));

function createTemplatePackage(document: ConfigDocument) {
  const target = document.apps.find((app) => app.windows?.exeName === "weixin.exe");
  const existing = target?.intents ?? [];
  if (existing.length < 2) throw new Error("Expected seeded global gestures");
  return {
  formatVersion: 2,
  author: "Local author",
  title: "Local template",
  summary: "Imported locally",
  tags: [],
  plugins: [],
  targets: [{
    scope: "app",
    name: "WeChat",
    windows: { exeName: "weixin.exe", exactPath: "D:\\聊天软件\\Weixin\\Weixin.exe", matchByExactPath: false },
    intents: existing.map((intent, index) => ({
      name: index === 0 ? "Previous conversation" : "Next conversation",
      gesture: intent.gesture,
      command: { type: "hotKey", modifiers: [], keys: [index === 0 ? "up" : "down"] },
    })),
  }],
  };
}

let backend: Backend;
let pinia: Pinia;
let templatePackage: ReturnType<typeof createTemplatePackage>;
let unmount: (() => void) | undefined;

beforeEach(async () => {
  backend = createMockBackend();
  useBackend.mockReturnValue(backend);
  const document = await backend.configGet();
  const chrome = document.apps[0]!;
  document.apps.push({
    ...structuredClone(chrome),
    id: "10000000-0000-4000-8000-000000000010",
    name: "WeChat",
    windows: { exeName: "weixin.exe", exactPath: "D:\\聊天软件\\Weixin\\Weixin.exe", matchByExactPath: false },
    intents: ["wheelForward", "wheelBackward"].map((modifier, index) => ({
      id: `10000000-0000-4000-8000-00000000001${index + 1}`,
      name: `Existing wheel gesture ${index + 1}`,
      enabled: true,
      gesture: {
        trigger: "right" as const,
        strokes: [],
        inputs: [],
        modifier: modifier as "wheelForward" | "wheelBackward",
      },
      command: { type: "hotKey" as const, modifiers: [], keys: [index === 0 ? "up" : "down"] },
      order: index,
    })),
    order: document.apps.length,
  });
  await backend.configSet(ConfigDocument.parse(document));
  pinia = createPinia();
  const config = useConfigStore(pinia);
  await config.load();
  templatePackage = createTemplatePackage(config.doc!);
  setLocale("en");
});

afterEach(() => {
  unmount?.();
  if (pinia) disposePinia(pinia);
  useConfirmDialog().resolveConfirm(false);
  clearToasts();
});

async function importFile(contents = JSON.stringify(templatePackage)) {
  vi.spyOn(backend, "gestureTemplateOpen").mockResolvedValueOnce(contents);
  const wrapper = mount(defineComponent({
    setup() {
      const open = ref(true);
      return () => h("div", [
        h(GestureTemplateImportDialog, {
          modelValue: open.value,
          "onUpdate:modelValue": (value: boolean) => { open.value = value; },
        }),
        h(UiConfirmHost),
        h(ToastViewport, { closeLabel: "Close" }),
      ]);
    },
  }), { attachTo: document.body, global: { plugins: [pinia, i18n] } });
  unmount = () => wrapper.unmount();
  await flushPromises();
  return wrapper;
}

function click(selector: string, root: ParentNode = document) {
  const element = root.querySelector<HTMLButtonElement | HTMLInputElement>(selector);
  expect(element).not.toBeNull();
  element!.click();
  return nextTick();
}

describe("GestureTemplateImportDialog", () => {
  it("confirms conflicts in the same dialog and preserves the review when going back", async () => {
    const wrapper = await importFile();
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.querySelector("h2")?.textContent).toBe("Local template");
    expect(dialog.querySelector(".template-detail__workspace")).not.toBeNull();
    expect(backend.gestureTemplateOpen).toHaveBeenCalledOnce();

    await click('[data-tab-id="review"]', dialog);
    await click('[data-testid="templates-adopt"]', dialog);

    expect([...document.querySelectorAll('[role="dialog"]')]).toEqual([dialog]);
    expect(dialog.querySelector("h2")?.textContent).toBe("Adopt gesture template");
    expect(dialog.querySelector("transition-stub")?.getAttribute("name")).toBe("template-step-forward");
    expect(dialog.textContent).toContain("Gestures to skip2");
    await click('[data-testid="templates-adopt-back"]', dialog);
    expect(dialog.querySelector("transition-stub")?.getAttribute("name")).toBe("template-step-backward");
    expect(dialog.querySelector('[data-tab-id="review"]')?.getAttribute("aria-selected")).toBe("true");
    await click('[value="replaceExisting"]', dialog);
    await click('[data-testid="templates-adopt"]', dialog);
    expect(dialog.textContent).toContain("Gestures to replace2");
    await click('[data-testid="templates-adopt-confirm"]', dialog);
    await flushPromises();

    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(wrapper.text()).toContain("Gesture template adopted");
    const saved = await backend.configGet();
    const wechat = saved.apps.find((app) => app.windows?.exeName === "weixin.exe");
    expect(wechat?.intents.map((intent) => intent.name)).toContain("Previous conversation");
    expect(wechat?.intents.map((intent) => intent.name)).toContain("Next conversation");
  });

  it("keeps existing gestures and finishes when all conflicting gestures are skipped", async () => {
    const before = await backend.configGet();
    const existingNames = before.apps.find((app) => app.windows?.exeName === "weixin.exe")!.intents.map((intent) => intent.name);
    await importFile();
    await click('[data-testid="templates-adopt"]');
    await click('[data-testid="templates-adopt-confirm"]');
    await flushPromises();

    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const saved = await backend.configGet();
    expect(saved.apps.find((app) => app.windows?.exeName === "weixin.exe")?.intents.map((intent) => intent.name)).toEqual(existingNames);
  });

  it("reports a save failure on the confirmation page and lets the user retry", async () => {
    await importFile();
    vi.spyOn(backend, "configSet").mockRejectedValueOnce(new Error("write failed"));
    await click('[data-testid="templates-adopt"]');
    await click('[data-testid="templates-adopt-confirm"]');
    await flushPromises();

    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.querySelector("h2")?.textContent).toBe("Adopt gesture template");
    expect(dialog.querySelector('[role="alert"]')?.textContent).toBeTruthy();
    await click('[data-testid="templates-adopt-confirm"]', dialog);
    await flushPromises();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("shows a localized error when the selected JSON is invalid", async () => {
    await importFile("{}");
    expect(document.querySelector('[role="alert"]')?.textContent).toBeTruthy();
    expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe("Import gesture template");
  });
});

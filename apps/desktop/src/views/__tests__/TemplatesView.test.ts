import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, reactive } from "vue";
import { clearToasts, ToastViewport, useConfirmDialog } from "@godgesture/ui";
import UiConfirmHost from "../../components/UiConfirmHost.vue";
import { i18n, setLocale } from "../../locales";
import { useTemplatesStore } from "../../stores/templates";
import TemplatesView from "../TemplatesView.vue";

vi.mock("../../stores/templates", () => ({ useTemplatesStore: vi.fn() }));

const entry = {
  id: "10000000-0000-4000-8000-000000000001",
  versionNumber: 3,
  title: "Workspace navigation",
  summary: "Adds workspace navigation gestures.",
  author: "Template author",
  tags: ["workspace"],
  risks: [],
};

const templatePackage = {
  targets: [{
    scope: "global",
    name: "Global",
    intents: [{
      name: "Open workspace",
      gesture: { trigger: "right", inputs: [], modifier: "none" },
      command: { type: "doNothing" },
    }],
  }],
};

const multiTargetPackage = {
  targets: [
    ...templatePackage.targets,
    {
      scope: "app",
      name: "Browser",
      windows: { exeName: "browser.exe" },
      mac: { bundleId: "com.example.browser" },
      intents: [
        {
          name: "Search tab",
          gesture: { trigger: "right", inputs: [], modifier: "none" },
          command: { type: "doNothing" },
        },
        {
          name: "Open settings",
          gesture: { trigger: "left", inputs: [], modifier: "none" },
          command: { type: "doNothing" },
        },
      ],
    },
  ],
};

const templates = reactive<any>({
  entries: [entry],
  filteredEntries: [entry],
  loadingCatalog: false,
  catalogError: null,
  query: "",
  riskFilter: "all",
  selectedEntry: entry,
  selectedPackage: templatePackage,
  loadingPackage: false,
  packageError: null,
  conflictPolicy: "keepExisting",
  adoptionPlan: {
    conflicts: [],
    pluginSources: [],
    stats: { added: 1, replaced: 0, skipped: 0 },
  },
  adoptionError: null,
  adopting: false,
  loadCatalog: vi.fn(),
  openDetails: vi.fn(),
  closeDetails: vi.fn(),
  setConflictPolicy: vi.fn(),
  adopt: vi.fn(),
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

function resetTemplates(): void {
  templates.entries = [entry];
  templates.filteredEntries = [entry];
  templates.loadingCatalog = false;
  templates.catalogError = null;
  templates.query = "";
  templates.riskFilter = "all";
  templates.selectedEntry = entry;
  templates.selectedPackage = templatePackage;
  templates.loadingPackage = false;
  templates.packageError = null;
  templates.conflictPolicy = "keepExisting";
  templates.adoptionPlan = {
    conflicts: [],
    pluginSources: [],
    stats: { added: 1, replaced: 0, skipped: 0 },
  };
  templates.adoptionError = null;
  templates.adopting = false;
  templates.loadCatalog.mockReset().mockResolvedValue(undefined);
  templates.openDetails.mockReset().mockResolvedValue(undefined);
  templates.closeDetails.mockReset().mockImplementation(() => {
    templates.selectedEntry = null;
    templates.selectedPackage = null;
  });
  templates.setConflictPolicy.mockReset();
  templates.adopt.mockReset().mockResolvedValue(true);
  vi.mocked(useTemplatesStore).mockReturnValue(templates);
  setLocale("en");
}

async function mountTemplates() {
  const view = mount(TemplatesView, {
    attachTo: document.body,
    global: { plugins: [i18n] },
  });
  const confirmHost = mount(UiConfirmHost, {
    attachTo: document.body,
    global: { plugins: [i18n] },
  });
  const toasts = mount(ToastViewport, {
    attachTo: document.body,
    props: { closeLabel: "Close" },
  });
  await flushPromises();
  await nextTick();
  return { view, confirmHost, toasts };
}

beforeEach(resetTemplates);

afterEach(() => {
  const dialog = useConfirmDialog();
  if (dialog.pending.value) dialog.pending.value.busy = false;
  dialog.resolveConfirm(false);
  clearToasts();
  document.body.innerHTML = "";
});

describe("TemplatesView", () => {
  it("uses shared UI primitives and Lucide without legacy UI contracts", async () => {
    const source = await readFile(join(process.cwd(), "src", "views", "TemplatesView.vue"), "utf8");
    const adoptionSource = await readFile(join(process.cwd(), "src", "components", "GestureTemplateAdoptionDialog.vue"), "utf8");
    const forbiddenContracts = [
      ["element", "plus"].join("-"),
      ["@element", "plus/icons-vue"].join("-"),
      ["<", "el"].join("") + "-",
      ["El", "Message"].join(""),
      ["El", "Message", "Box"].join(""),
      ["", "", "el"].join("-") + "-",
      [".", "el"].join("") + "-",
    ];

    expect(source).toContain('from "@godgesture/ui"');
    expect(source).toContain('from "lucide-vue-next"');
    expect(source).toContain("AppAlert");
    expect(source).toContain("AppBadge");
    expect(source).toContain("AppButton");
    expect(source).toContain("GestureTemplateAdoptionDialog");
    expect(source).toContain("AppEmptyState");
    expect(source).toContain("AppSkeleton");
    expect(adoptionSource).toContain("AppDialog");
    expect(adoptionSource).toContain("pushToast");
    expect(adoptionSource).toContain("data-testid=\"templates-adopt-confirm\"");
    expect(adoptionSource).not.toContain("useConfirmDialog");
    expect(source).not.toMatch(new RegExp(forbiddenContracts.join("|"), "i"));
  });

  it("keeps the detail page as one gesture workspace beside the review tab", async () => {
    const { view, confirmHost, toasts } = await mountTemplates();

    try {
      expect(document.querySelectorAll(".template-detail__sections > .gg-tabs__list > [role=\"tab\"]")).toHaveLength(2);
      expect(document.querySelector('[role="tab"][data-tab-id="detail"]')).not.toBeNull();
      expect(document.querySelector('[role="tab"][data-tab-id="review"]')).not.toBeNull();
      expect(document.querySelector(".template-detail__workspace")).not.toBeNull();
      expect(document.querySelector(".template-detail__main")).not.toBeNull();
      expect(document.querySelector(".template-detail__tabs")).toBeNull();
      expect(document.querySelector('[data-action-key="0:0"]')).not.toBeNull();
      expect(document.querySelector(".template-detail__command-value")?.textContent).toContain("Recognize the gesture but do nothing");
    } finally {
      view.unmount();
      confirmHost.unmount();
      toasts.unmount();
    }
  });

  it("keeps catalog rows content-sized when the list has spare height", async () => {
    const { view, confirmHost, toasts } = await mountTemplates();

    try {
      expect(document.querySelector(".templates-view__list")).not.toBeNull();

      const source = await readFile(join(process.cwd(), "src", "views", "TemplatesView.vue"), "utf8");
      const listRuleStart = source.indexOf(".templates-view__list {");
      const listRuleEnd = source.indexOf("}", listRuleStart);
      const listRule = source.slice(listRuleStart, listRuleEnd);

      expect(listRule).toContain("grid-auto-rows: max-content;");
      expect(listRule).toContain("align-content: start;");
    } finally {
      view.unmount();
      confirmHost.unmount();
      toasts.unmount();
    }
  });

  it("moves the adoption conflict review to the second outer tab", async () => {
    templates.adoptionPlan.conflicts = [{
      gesture: { trigger: "left", inputs: [], modifier: "none" },
      templateName: "Open workspace",
      existingNames: ["Existing gesture"],
    }];
    const { view, confirmHost, toasts } = await mountTemplates();

    try {
      expect(document.querySelector('[role="tabpanel"]')?.textContent).not.toContain("Existing gesture");

      document.querySelector<HTMLButtonElement>('[role="tab"][data-tab-id="review"]')?.click();
      await nextTick();

      expect(document.querySelector('[role="tabpanel"]')?.textContent).toContain("Existing gesture");
      expect(document.querySelector('[role="tabpanel"]')?.textContent).toContain("Add 1");
      expect(document.querySelector(".template-detail__tabs")).toBeNull();
    } finally {
      view.unmount();
      confirmHost.unmount();
      toasts.unmount();
    }
  });

  it("keeps target, gesture, and preview selection synchronized", async () => {
    templates.selectedPackage = multiTargetPackage;
    const { view, confirmHost, toasts } = await mountTemplates();

    try {
      const targetButtons = document.querySelectorAll<HTMLButtonElement>(".template-detail__app-button");
      expect(targetButtons).toHaveLength(2);
      targetButtons[1]?.click();
      await nextTick();

      expect(document.querySelector(".template-detail__main")?.textContent).toContain("Search tab");
      expect(document.querySelector('[data-action-key="1:0"]')).not.toBeNull();
      expect(document.querySelector('[data-action-key="1:1"]')).not.toBeNull();

      document.querySelector<HTMLElement>('[data-action-key="1:1"]')?.click();
      await nextTick();
      expect(document.querySelector<HTMLElement>(".template-detail__editor-mnemonic")?.getAttribute("aria-label")).toBe("left");

      targetButtons[0]?.click();
      await nextTick();
      expect(document.querySelector(".template-detail__main")?.textContent).toContain("Open workspace");
      expect(document.querySelector('[data-action-key="0:0"]')).not.toBeNull();
      expect(document.querySelector('[data-action-key="1:1"]')).toBeNull();
    } finally {
      view.unmount();
      confirmHost.unmount();
      toasts.unmount();
    }
  });

  it("uses the requested fixed template detail dialog dimensions", async () => {
    const source = await readFile(join(process.cwd(), "src", "components", "GestureTemplateAdoptionDialog.vue"), "utf8");

    expect(source).toContain(":global(.template-detail)");
    expect(source).toContain(":global(.template-detail .gg-dialog__body)");
    expect(source).toContain("width: min(100%, 750px)");
    expect(source).toContain("height: min(720px, calc(100dvh - 60px))");
  });

  it("places elevated-risk confirmation directly in the dialog footer", async () => {
    templates.selectedPackage = {
      targets: [{
        scope: "global",
        name: "Global",
        intents: [{
          name: "Run command",
          gesture: { trigger: "right", inputs: [], modifier: "none" },
          command: { type: "cmd", code: "echo ready", showWindow: true, autoSetWorkingDir: true },
        }],
      }],
    };
    const { view, confirmHost, toasts } = await mountTemplates();

    try {
      const footer = document.querySelector<HTMLElement>(".template-detail .gg-dialog__footer");
      const confirmation = footer?.querySelector<HTMLElement>(":scope > .template-detail__risk-confirm");

      expect(confirmation).not.toBeNull();
      expect(confirmation?.querySelector('input[type="checkbox"]')).not.toBeNull();
      expect(document.querySelector(".template-detail__review .template-detail__risk-confirm")).toBeNull();
      expect(document.querySelector<HTMLButtonElement>("[data-testid='templates-adopt']")?.disabled).toBe(true);

      const source = await readFile(join(process.cwd(), "src", "components", "GestureTemplateAdoptionDialog.vue"), "utf8");
      const ruleStart = source.indexOf(".template-detail__risk-confirm {");
      const ruleEnd = source.indexOf("}", ruleStart);
      expect(source.slice(ruleStart, ruleEnd)).toContain("margin-right: auto;");
    } finally {
      view.unmount();
      confirmHost.unmount();
      toasts.unmount();
    }
  });

  it("keeps template adoption confirmed and non-dismissible while it is running", async () => {
    const adoption = deferred<boolean>();
    templates.adopt.mockImplementation(async () => {
      templates.adopting = true;
      try {
        return await adoption.promise;
      } finally {
        templates.adopting = false;
      }
    });
    const { view, confirmHost, toasts } = await mountTemplates();

    const apply = document.querySelector<HTMLButtonElement>("[data-testid='templates-adopt']");
    expect(apply).not.toBeNull();
    apply?.click();
    await flushPromises();

    const confirmButton = document.querySelector<HTMLButtonElement>("[data-testid='templates-adopt-confirm']");
    expect(confirmButton).not.toBeNull();
    expect(document.body.textContent).toContain("Adopt gesture template");
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);

    confirmButton?.click();
    await flushPromises();

    expect(templates.adopt).toHaveBeenCalledOnce();
    expect(confirmButton?.disabled).toBe(true);

    const confirmationDialog = confirmButton?.closest<HTMLElement>(".gg-dialog");
    const layer = confirmationDialog?.closest<HTMLElement>(".gg-dialog-layer");
    confirmationDialog?.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }));
    layer?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    await nextTick();

    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);

    adoption.resolve(true);
    await flushPromises();

    expect(templates.closeDetails).toHaveBeenCalledOnce();
    expect(document.querySelector("[data-testid='templates-adopt-confirm']")).toBeNull();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(toasts.text()).toContain("Gesture template adopted");

    view.unmount();
    confirmHost.unmount();
    toasts.unmount();
  });
});

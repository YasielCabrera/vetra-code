import {
  DEFAULT_CLIENT_SETTINGS,
  type PreviewSessionSnapshot,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as previewRuntime from "./browser/previewRuntime";
import { type ClosedViewEntry, useClosedViewStore } from "./closedViewStore";
import { __setClientSettingsForTests } from "./hooks/useSettings";
import {
  powerhousePanelProjectKey,
  powerhousePanelWorkspaceKey,
  usePowerhousePanelStore,
} from "./components/powerhouse/powerhousePanelStore";
import { readThreadPreviewState, resetPreviewStateForTests } from "./previewStateStore";
import { planNextReopen, type ReopenOwnerState, reopenClosedView } from "./reopenClosedView";
import {
  selectThreadRightPanelState,
  type ThreadRightPanelState,
  useRightPanelStore,
} from "./rightPanelStore";

const threadRef = {
  environmentId: "local" as ScopedThreadRef["environmentId"],
  threadId: "thread-1" as ScopedThreadRef["threadId"],
};
const snapshot: PreviewSessionSnapshot = {
  threadId: threadRef.threadId,
  tabId: "old-tab",
  navStatus: { _tag: "Success", url: "https://example.com", title: "Example" },
  canGoBack: false,
  canGoForward: false,
  viewport: { _tag: "freeform", width: 1200, height: 800 },
  profileId: "work",
  zoomFactor: 1.5,
  colorScheme: "dark",
  updatedAt: "2026-09-22T12:00:00.000Z",
};

beforeEach(() => {
  __setClientSettingsForTests(DEFAULT_CLIENT_SETTINGS);
  resetPreviewStateForTests();
  useClosedViewStore.setState({ entries: [] });
  useRightPanelStore.setState({ byThreadKey: {}, userActionRevisionByThreadKey: {} });
});

describe("reopenClosedView", () => {
  it.each([{ relativePath: "src/app.ts", line: 18, folderTrail: undefined }])(
    "restores the captured file or folder tab at '$relativePath'",
    async ({ relativePath, line, folderTrail }) => {
      const panels = useRightPanelStore.getState();
      if (folderTrail === undefined) panels.openFile(threadRef, relativePath, line ?? undefined);
      else {
        panels.openFile(threadRef, folderTrail);
        panels.navigateFolder(threadRef, `file:${folderTrail}`, relativePath, folderTrail);
      }
      const expected =
        relativePath === ""
          ? { kind: "files", id: "files", folderTrail }
          : {
              kind: "file",
              id: `file:${relativePath}`,
              relativePath,
              revealLine: line,
              revealRequestId: expect.any(Number),
              ...(folderTrail === undefined ? {} : { folderTrail }),
            };
      const before = selectThreadRightPanelState(
        useRightPanelStore.getState().byThreadKey,
        threadRef,
      );
      expect(before.surfaces).toEqual([expected]);
      panels.closeSurface(threadRef, expected.id);
      expect(
        selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, threadRef).surfaces,
      ).toEqual([]);
      const entries = useClosedViewStore.getState().entries;
      expect(entries).toEqual([
        { id: expect.any(String), kind: "panel-tab", threadRef, surface: expected },
      ]);
      const openPreview = vi.fn();
      const reopened = await reopenClosedView(entries[0]!, {
        openPreview,
        workspaceAvailable: true,
      });
      expect(reopened).toBe(true);
      const state = selectThreadRightPanelState(
        useRightPanelStore.getState().byThreadKey,
        threadRef,
      );
      expect(state.isOpen).toBe(true);
      expect(state.activeSurfaceId).toBe(expected.id);
      expect(state.surfaces).toEqual([expected]);
      expect(openPreview).not.toHaveBeenCalled();
    },
  );

  it.each([true, false])("restores a closed file's preview status (%s)", async (preview) => {
    const store = useRightPanelStore.getState();
    store.openFile(threadRef, "src/app.ts", 18, preview ? "preview" : "kept");
    store.closeSurface(threadRef, "file:src/app.ts");
    const closed = useClosedViewStore.getState().entries[0]!;
    // A restored preview replaces another preview, while a kept tab keeps it.
    store.openFile(threadRef, "src/other.ts", undefined, "preview");
    expect(await reopenClosedView(closed, { openPreview: vi.fn(), workspaceAvailable: true })).toBe(
      true,
    );
    const panel = selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, threadRef);
    expect(panel.activeSurfaceId).toBe("file:src/app.ts");
    expect(panel.surfaces.find((surface) => surface.id === "file:src/app.ts")).toEqual(
      closed.kind === "panel-tab" ? closed.surface : null,
    );
    expect(panel.surfaces).toHaveLength(preview ? 1 : 2);
  });

  it("restores a Powerhouse tab with its original project, path, and document", async () => {
    const store = useRightPanelStore.getState();
    store.openPowerhouse(threadRef, "powerhouse-explorer");
    const surface = selectThreadRightPanelState(
      useRightPanelStore.getState().byThreadKey,
      threadRef,
    ).surfaces[0]!;
    const workspaceKey = powerhousePanelWorkspaceKey(
      surface.id,
      threadRef.environmentId,
      "/workspace",
    );
    const projectKey = powerhousePanelProjectKey(
      surface.id,
      threadRef.environmentId,
      "/workspace",
      "apps/connect",
    );
    const powerhouse = usePowerhousePanelStore.getState();
    powerhouse.selectProject(workspaceKey, "apps/connect");
    powerhouse.selectDrive(projectKey, { id: "drive", name: "Drive" });
    powerhouse.enterFolder(projectKey, { id: "folder", name: "Folder" });
    powerhouse.selectDocument(projectKey, "document");
    const selection =
      usePowerhousePanelStore.getState().explorerSelectionByPanelProjectKey[projectKey];
    store.closeSurface(threadRef, surface.id);
    const closed = useClosedViewStore.getState().entries[0]!;
    expect(await reopenClosedView(closed, { openPreview: vi.fn(), workspaceAvailable: true })).toBe(
      true,
    );
    useClosedViewStore.getState().remove(closed.id);
    const panel = selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, threadRef);
    expect(panel.activeSurfaceId).toBe(surface.id);
    expect(panel.surfaces).toEqual([surface]);
    expect(usePowerhousePanelStore.getState().selectedProjectByPanelKey[workspaceKey]).toBe(
      "apps/connect",
    );
    expect(
      usePowerhousePanelStore.getState().explorerSelectionByPanelProjectKey[projectKey],
    ).toEqual(selection);
  });

  it("discards a closed Powerhouse tab's selection when it leaves the history limit", () => {
    const store = useRightPanelStore.getState();
    store.openPowerhouse(threadRef, "powerhouse-explorer");
    const surface = selectThreadRightPanelState(
      useRightPanelStore.getState().byThreadKey,
      threadRef,
    ).surfaces[0]!;
    const projectKey = powerhousePanelProjectKey(
      surface.id,
      threadRef.environmentId,
      "/workspace",
      "apps/connect",
    );
    usePowerhousePanelStore.getState().selectDocument(projectKey, "document");
    store.closeSurface(threadRef, surface.id);
    expect(
      usePowerhousePanelStore.getState().explorerSelectionByPanelProjectKey[projectKey]?.documentId,
    ).toBe("document");
    for (let index = 0; index < 20; index++) {
      store.openFile(threadRef, `file-${index}.ts`);
      store.closeSurface(threadRef, `file:file-${index}.ts`);
    }
    expect(useClosedViewStore.getState().entries).toHaveLength(20);
    expect(
      usePowerhousePanelStore.getState().explorerSelectionByPanelProjectKey[projectKey],
    ).toBeUndefined();
  });

  it("recreates a server browser tab with its saved URL, viewport, profile, zoom and appearance, then selects its new ID", async () => {
    using _runtime = vi.spyOn(previewRuntime, "previewRuntimeFor").mockReturnValue("server");
    const openPreview = vi.fn(async () => AsyncResult.success({ ...snapshot, tabId: "new-tab" }));
    const result = await reopenClosedView(
      { kind: "browser", threadRef, snapshot },
      { openPreview, workspaceAvailable: false },
    );
    expect(result).toBe(true);
    expect(openPreview).toHaveBeenCalledWith({
      environmentId: threadRef.environmentId,
      input: {
        threadId: threadRef.threadId,
        url: "https://example.com",
        viewport: snapshot.viewport,
        profileId: "work",
        runtime: "server",
        zoomFactor: 1.5,
        colorScheme: "dark",
      },
    });
    expect(readThreadPreviewState(threadRef).snapshot?.tabId).toBe("new-tab");
    expect(
      selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, threadRef)
        .activeSurfaceId,
    ).toBe("browser:new-tab");
  });
});

describe("planNextReopen", () => {
  const entries: ClosedViewEntry[] = [
    { id: "a", kind: "panel-tab", threadRef, surface: { kind: "diff", id: "diff" } },
    { id: "b", kind: "panel-tab", threadRef, surface: { kind: "files", id: "files" } },
  ];
  const known: ReopenOwnerState = {
    environmentKnown: true,
    catalogReady: true,
    ownerExists: true,
    sideChatExists: true,
    shellLive: true,
    panel: { isOpen: false, activeSurfaceId: null, surfaces: [] },
  };
  const openDiff: ThreadRightPanelState = {
    isOpen: true,
    activeSurfaceId: "diff",
    surfaces: [{ kind: "diff", id: "diff" }],
  };

  it.each([
    ["restores the newest entry", [known, known], [], "a"],
    ["drops a tab that is already open", [{ ...known, panel: openDiff }, known], ["a"], "b"],
  ] as const)("%s", (_name, owners, dropped, restored) => {
    const plan = planNextReopen(
      entries.slice(0, owners.length),
      (e) => owners[entries.indexOf(e)]!,
    );
    expect(plan.drop.map((e) => e.id)).toEqual(dropped);
    expect(plan.restore?.id ?? null).toBe(restored);
  });
});

import { expect, it, vi } from "vite-plus/test";

import { act, render } from "../../../test/render";
import { COMPOSER_MENTION_DRAG_TYPE } from "../chat/composerMentionDrag";
import { DiffFileTree } from "./DiffFileTree";

function findTreeRow(path: string): HTMLElement | null {
  for (const host of document.querySelectorAll("*")) {
    const row = host.shadowRoot?.querySelector<HTMLElement>(`[data-item-path="${path}"]`);
    if (row) return row;
  }
  return null;
}

const tree = (
  <div className="flex h-[400px] w-[300px]">
    <DiffFileTree
      ariaLabel="Files"
      expansionKey="pull-request"
      entries={[
        { path: "src/alpha/one.ts", status: "modified" },
        { path: "src/beta/two.ts", status: "modified" },
      ]}
      onSelectFile={() => {}}
    />
  </div>
);

it("comes back with the folders it left collapsed when remounted under the same key", async () => {
  {
    await using _screen = await render(tree);
    await vi.waitFor(() => expect(findTreeRow("src/beta/two.ts")).not.toBeNull());
    findTreeRow("src/beta/")!.click();
    await vi.waitFor(() => expect(findTreeRow("src/beta/two.ts")).toBeNull());
  }

  await using _screen = await render(tree);
  await vi.waitFor(() => expect(findTreeRow("src/alpha/one.ts")).not.toBeNull());
  expect(findTreeRow("src/beta/")).not.toBeNull();
  expect(findTreeRow("src/beta/two.ts")).toBeNull();
});

it("keeps a collapsed folder from a later page collapsed when that page loads again after a remount", async () => {
  const firstPage = [
    { path: "early/one.ts", status: "modified" as const },
    { path: "other/two.ts", status: "modified" as const },
  ];
  const allPages = [
    ...firstPage,
    { path: "late/a.ts", status: "modified" as const },
    { path: "late/b.ts", status: "modified" as const },
  ];
  const paged = (entries: typeof allPages) => (
    <div className="flex h-[400px] w-[300px]">
      <DiffFileTree
        ariaLabel="Files"
        expansionKey="paged-pull-request"
        entries={entries}
        onSelectFile={() => {}}
      />
    </div>
  );
  {
    await using screen = await render(paged(firstPage));
    await vi.waitFor(() => expect(findTreeRow("early/one.ts")).not.toBeNull());
    await screen.rerender(paged(allPages));
    await vi.waitFor(() => expect(findTreeRow("late/a.ts")).not.toBeNull());
    findTreeRow("late/")!.click();
    await vi.waitFor(() => expect(findTreeRow("late/a.ts")).toBeNull());
  }

  await using screen = await render(paged(firstPage));
  await vi.waitFor(() => expect(findTreeRow("early/one.ts")).not.toBeNull());
  await screen.rerender(paged(allPages));
  await vi.waitFor(() => expect(findTreeRow("late/")).not.toBeNull());
  expect(findTreeRow("late/a.ts")).toBeNull();
});

it("carries a dragged file to the composer without moving the diff off the open file", async () => {
  const onSelectFile = vi.fn();
  const container = document.createElement("div");
  container.style.cssText = "display: flex; flex-direction: column; width: 320px; height: 480px";
  await using screen = await render(
    <DiffFileTree
      entries={[
        { path: "01-tall.ts", status: "modified" },
        { path: "02-short.ts", status: "modified" },
      ]}
      ariaLabel="Working tree files"
      selectedPath="02-short.ts"
      onSelectFile={onSelectFile}
    />,
    { container },
  );
  const row = (path: string) => {
    const host = screen.container.querySelector("file-tree-container");
    const element = (host?.shadowRoot ?? screen.container).querySelector<HTMLElement>(
      `[data-item-path="${CSS.escape(path)}"]`,
    );
    if (!element) throw new Error(`Missing file row: ${path}`);
    return element;
  };
  const transfer = new DataTransfer();
  await act(() =>
    row("01-tall.ts").dispatchEvent(
      new DragEvent("dragstart", { bubbles: true, composed: true, dataTransfer: transfer }),
    ),
  );
  expect(transfer.getData(COMPOSER_MENTION_DRAG_TYPE)).toBe("[01-tall.ts](01-tall.ts)");
  expect(onSelectFile).not.toHaveBeenCalled();
  await act(() =>
    row("01-tall.ts").dispatchEvent(new DragEvent("dragend", { bubbles: true, composed: true })),
  );
  expect(row("02-short.ts").getAttribute("aria-selected")).toBe("true");
  expect(onSelectFile).not.toHaveBeenCalled();
});

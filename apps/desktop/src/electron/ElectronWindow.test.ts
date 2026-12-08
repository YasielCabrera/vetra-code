// @effect-diagnostics nodeBuiltinImport:off -- Native Electron events are simulated without launching a desktop app.

import * as NodeEvents from "node:events";

import { assert, describe, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import type * as Electron from "electron";
import { beforeEach, vi } from "vite-plus/test";

const {
  activateWindowsForegroundMock,
  appFocusMock,
  browserWindowMock,
  foregroundWindowMock,
  getAllWindowsMock,
  getFocusedWindowMock,
  loadWindowsForegroundApiMock,
  shellHostedForegroundMock,
  startWindowsForegroundFocusThreadMock,
  windowsForegroundFocusMock,
  windowsForegroundPrepareMock,
  windowsForegroundCloseMock,
} = vi.hoisted(() => ({
  activateWindowsForegroundMock: vi.fn(),
  appFocusMock: vi.fn(),
  browserWindowMock: vi.fn(function BrowserWindowMock() {}),
  foregroundWindowMock: vi.fn<() => bigint>(),
  getAllWindowsMock: vi.fn(),
  getFocusedWindowMock: vi.fn(),
  loadWindowsForegroundApiMock: vi.fn<() => Promise<{ getForegroundWindow: () => bigint }>>(),
  shellHostedForegroundMock: vi.fn(),
  startWindowsForegroundFocusThreadMock: vi.fn(),
  windowsForegroundFocusMock: vi.fn(),
  windowsForegroundPrepareMock: vi.fn(),
  windowsForegroundCloseMock: vi.fn(),
}));

vi.mock("./WindowsForeground.ts", () => ({
  activateWindowsForeground: activateWindowsForegroundMock,
  isWindowsShellHostedForeground: shellHostedForegroundMock,
  loadWindowsForegroundApi: loadWindowsForegroundApiMock,
}));

vi.mock("./WindowsForegroundFocusThread.ts", () => ({
  startWindowsForegroundFocusThread: startWindowsForegroundFocusThreadMock,
}));

vi.mock("electron", () => ({
  app: {
    focus: appFocusMock,
  },
  BrowserWindow: Object.assign(browserWindowMock, {
    getAllWindows: getAllWindowsMock,
    getFocusedWindow: getFocusedWindowMock,
  }),
  screen: {
    // A 200% display, so the focus target must carry converted bounds.
    dipToScreenRect: (_window: unknown, rect: Electron.Rectangle) => ({
      x: rect.x * 2,
      y: rect.y * 2,
      width: rect.width * 2,
      height: rect.height * 2,
    }),
  },
}));

import * as ElectronWindow from "./ElectronWindow.ts";

const layerTestFor = (platform: NodeJS.Platform) =>
  ElectronWindow.layer.pipe(Layer.provide(Layer.succeed(HostProcess.Platform, platform)));

const layerTest = layerTestFor("linux");

function makeClosableWindow(onClose: () => void) {
  const events = new NodeEvents.EventEmitter();
  const webContents = new NodeEvents.EventEmitter();
  const window = Object.assign(events, {
    id: 45,
    isDestroyed: () => false,
    webContents,
    close: onClose,
    setOpacity: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
  }) as unknown as Electron.BrowserWindow;
  return { window, events, webContents };
}

function makeUnloadEvent() {
  return {
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
  };
}

describe("ElectronWindow", () => {
  beforeEach(() => {
    activateWindowsForegroundMock.mockReset().mockResolvedValue(undefined);
    appFocusMock.mockReset();
    browserWindowMock.mockReset();
    foregroundWindowMock.mockReset().mockReturnValue(0n);
    getAllWindowsMock.mockReset();
    getFocusedWindowMock.mockReset();
    loadWindowsForegroundApiMock
      .mockReset()
      .mockImplementation(() => Promise.resolve({ getForegroundWindow: foregroundWindowMock }));
    shellHostedForegroundMock.mockReset().mockResolvedValue(false);
    startWindowsForegroundFocusThreadMock.mockReset().mockReturnValue({
      prepare: windowsForegroundPrepareMock,
      focus: windowsForegroundFocusMock,
      close: windowsForegroundCloseMock,
    });
    windowsForegroundFocusMock.mockReset().mockResolvedValue(false);
    windowsForegroundPrepareMock.mockReset().mockResolvedValue(false);
    windowsForegroundCloseMock.mockReset();
  });

  it.effect.each(["stay", "leave", "clean"])(
    "waits for the native close decision when the renderer chooses %s",
    (decision) =>
      Effect.gen(function* () {
        const closeRequested = Promise.withResolvers<void>();
        const { window, events, webContents } = makeClosableWindow(() => {
          closeRequested.resolve();
        });
        // The existing DesktopWindow dialog runs before the temporary observer.
        const dialog = (event: ReturnType<typeof makeUnloadEvent>) => {
          if (decision === "leave") event.preventDefault();
        };
        webContents.on("will-prevent-unload", dialog);
        const close = yield* ElectronWindow.requestClose({ window, platform: "linux" }).pipe(
          Effect.forkChild({ startImmediately: true }),
        );
        yield* Effect.promise(() => closeRequested.promise);
        assert.deepEqual(vi.mocked(window.setOpacity).mock.calls, [[1]]);
        if (decision !== "clean") {
          webContents.emit("will-prevent-unload", makeUnloadEvent());
        }
        if (decision !== "stay") {
          // Choosing Leave must still wait for Electron to finish closing.
          assert.isUndefined(close.pollUnsafe());
          events.emit("closed");
        }

        assert.equal(yield* Fiber.join(close), decision !== "stay");
        assert.equal(vi.mocked(window.show).mock.calls.length, decision === "stay" ? 1 : 0);
        assert.equal(vi.mocked(window.focus).mock.calls.length, decision === "stay" ? 1 : 0);
        assert.equal(events.listenerCount("close"), 0);
        assert.equal(events.listenerCount("closed"), 0);
        assert.deepEqual(webContents.listeners("will-prevent-unload"), [dialog]);
      }),
  );

  it.effect("honors a native close veto before renderer unload", () =>
    Effect.gen(function* () {
      const { window, events } = makeClosableWindow(() => {
        events.emit("close", makeUnloadEvent());
      });
      events.on("close", (event: ReturnType<typeof makeUnloadEvent>) => event.preventDefault());

      assert.isFalse(yield* ElectronWindow.requestClose({ window, platform: "darwin" }));
      assert.equal(events.listenerCount("closed"), 0);
      assert.equal(events.listenerCount("close"), 1);
    }),
  );

  it.effect("removes close observers when the request is interrupted", () =>
    Effect.gen(function* () {
      const closeRequested = Promise.withResolvers<void>();
      const { window, events, webContents } = makeClosableWindow(() => {
        closeRequested.resolve();
      });
      const close = yield* ElectronWindow.requestClose({ window, platform: "win32" }).pipe(
        Effect.forkChild({ startImmediately: true }),
      );
      yield* Effect.promise(() => closeRequested.promise);
      yield* Fiber.interrupt(close);

      assert.equal(events.listenerCount("close"), 0);
      assert.equal(events.listenerCount("closed"), 0);
      assert.equal(webContents.listenerCount("will-prevent-unload"), 0);
    }),
  );

  it.effect("preserves close failures without leaving event observers", () =>
    Effect.gen(function* () {
      const cause = new Error("native close failed");
      const { window, events, webContents } = makeClosableWindow(() => {
        throw cause;
      });
      const exit = yield* Effect.exit(ElectronWindow.requestClose({ window, platform: "linux" }));

      assert.equal(exit._tag, "Failure");
      if (exit._tag === "Failure") {
        const error = Cause.squash(exit.cause);
        assert.instanceOf(error, ElectronWindow.ElectronWindowOperationError);
        assert.equal(error.operation, "close-window");
        assert.equal(error.windowId, 45);
        assert.strictEqual(error.cause, cause);
      }
      assert.equal(events.listenerCount("close"), 0);
      assert.equal(events.listenerCount("closed"), 0);
      assert.equal(webContents.listenerCount("will-prevent-unload"), 0);
    }),
  );

  it.effect("never falls back to an auxiliary window as the main window", () =>
    Effect.gen(function* () {
      const electronWindow = yield* ElectronWindow.ElectronWindow;
      const auxiliary = yield* electronWindow.create({}, { auxiliary: true });
      const ordinary = { isDestroyed: () => false } as unknown as Electron.BrowserWindow;
      Object.assign(auxiliary, { isDestroyed: () => false });

      getAllWindowsMock.mockReturnValue([auxiliary]);
      assert.isTrue((yield* electronWindow.currentMainOrFirst)._tag === "None");

      getAllWindowsMock.mockReturnValue([auxiliary, ordinary]);
      const current = yield* electronWindow.currentMainOrFirst;
      assert.isTrue(current._tag === "Some" && current.value === ordinary);
    }).pipe(Effect.provide(layerTest)),
  );
});

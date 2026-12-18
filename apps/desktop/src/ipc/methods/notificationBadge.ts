import * as Electron from "electron";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { msg } from "gt-i18n";

import * as ElectronApp from "../../electron/ElectronApp.ts";
import { m } from "../../i18n/messages.ts";
import * as DesktopIpc from "../DesktopIpc.ts";
import { SET_NOTIFICATION_BADGE_CHANNEL } from "../channels.ts";

const NotificationBadge = Schema.Struct({
  kind: Schema.optional(Schema.Literal("inbox")),
  count: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2_147_483_647 })),
  image: Schema.NullOr(
    Schema.String.check(
      Schema.isMaxLength(16_384),
      Schema.isPattern(/^data:image\/png;base64,[a-z0-9+/]+={0,2}$/i),
    ),
  ),
});

type Badge = typeof NotificationBadge.Type;
const EMPTY_BADGE: Badge = { count: 0, image: null };

function applyNotificationBadge(platform: NodeJS.Platform, { count, image, kind }: Badge): void {
  try {
    if (platform === "win32") {
      const overlay = count > 0 && image ? Electron.nativeImage.createFromDataURL(image) : null;
      for (const window of Electron.BrowserWindow.getAllWindows()) {
        if (!window.isDestroyed()) {
          window.setOverlayIcon(
            overlay?.isEmpty() ? null : overlay,
            count === 0
              ? ""
              : kind === "inbox"
                ? m(msg`Inbox: ${{ count }}`)
                : `${count} threads with new notifications`,
          );
        }
      }
    } else if (platform === "darwin" && kind === "inbox") {
      Electron.app.dock?.setBadge(count === 0 ? "" : String(count));
    } else if (platform === "darwin" || platform === "linux") {
      Electron.app.setBadgeCount(count);
    }
  } catch (error) {
    Effect.runSync(Effect.logWarning("Could not update notification badge", error));
  }
}

export const installNotificationBadge = Effect.fn("desktop.ipc.installNotificationBadge")(
  function* () {
    const ipc = yield* DesktopIpc.DesktopIpc;
    const app = yield* ElectronApp.ElectronApp;
    const platform = yield* HostProcess.Platform;
    let inboxBadge: Badge | null = null;
    const clearNotifications = () => {
      for (const window of Electron.BrowserWindow.getAllWindows()) {
        if (!window.isDestroyed()) window.webContents.send(SET_NOTIFICATION_BADGE_CHANNEL);
      }
    };
    const clearBadge = () => {
      applyNotificationBadge(
        platform,
        inboxBadge ? { ...EMPTY_BADGE, kind: "inbox" } : EMPTY_BADGE,
      );
      inboxBadge = null;
    };
    const clear = () => {
      clearBadge();
      clearNotifications();
    };
    yield* ipc.handle(
      DesktopIpc.makeIpcMethod({
        channel: SET_NOTIFICATION_BADGE_CHANNEL,
        payload: NotificationBadge,
        result: Schema.Void,
        handler: (badge) =>
          Effect.sync(() => {
            inboxBadge = badge.kind === "inbox" ? badge : null;
            if (
              inboxBadge === null &&
              badge.count > 0 &&
              Electron.BrowserWindow.getFocusedWindow()
            ) {
              clear();
            } else {
              applyNotificationBadge(platform, badge);
            }
          }),
      }),
    );
    yield* app.on("browser-window-focus", () => {
      if (inboxBadge === null) clearBadge();
      else if (platform === "win32") applyNotificationBadge(platform, inboxBadge);
      clearNotifications();
    });
    yield* app.on("window-all-closed", clearBadge);
    yield* app.on("before-quit", clear);
    yield* Effect.addFinalizer(() => Effect.sync(clear));
  },
);

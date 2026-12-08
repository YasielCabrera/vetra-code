import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import { msg } from "gt-react";

import { m, type MessageResolver } from "~/i18n/messages";
import { resolveThreadStatusPill } from "../Sidebar.logic";

export function resolveTicketThreadStatus(
  thread: Parameters<typeof resolveThreadStatusPill>[0]["thread"],
  resolve: MessageResolver = m,
) {
  const sidebarStatus = resolveThreadListStatus({
    ...thread,
    blockedOnThreadWait: thread.blockedOnThreadWait ?? false,
  });
  if (sidebarStatus === "failed" || sidebarStatus === "limited") {
    return {
      kind: "error" as const,
      label: sidebarStatus === "limited" ? resolve(msg("Limited")) : resolve(msg("Failed")),
      colorClass: sidebarStatus === "limited" ? "text-warning" : "text-error",
      tooltip: thread.runtime?.lastError ?? resolve(msg("Error occurred")),
    };
  }
  const status = resolveThreadStatusPill({ thread });
  if (status === null) return null;
  const label = resolve(status.label);
  return { kind: "status" as const, ...status, label, pulse: false, tooltip: label };
}

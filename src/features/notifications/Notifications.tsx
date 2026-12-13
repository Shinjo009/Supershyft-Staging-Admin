import { useEffect, useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Plus, ScrollText } from "lucide-react";
import { HeaderActionButton, PageHeaderActions } from "../../layouts/PageHeaderActions";
import { PermissionGate, usePermissions } from "../../contexts/PermissionContext";
import { buildIntegrationLogsPath } from "../integration-logs/integrationSyncLogsUtils";
import { NotificationLogsTab } from "./NotificationLogsTab";
import { NotificationServicesTab } from "./NotificationServicesTab";
import { NotificationBindingsTab } from "./NotificationBindingsTab";

export type NotificationsTabKey = "logs" | "services" | "notifications";

const TAB_KEYS: NotificationsTabKey[] = ["logs", "notifications", "services"];

const TAB_LABELS: Record<NotificationsTabKey, string> = {
  logs: "Sent messages",
  notifications: "Automatic rules",
  services: "Message templates",
};

const TAB_HINTS: Record<NotificationsTabKey, string> = {
  logs: "Every WhatsApp and email the system sent, and whether it was delivered.",
  notifications: "When something happens (e.g. a test is booked), who gets which message.",
  services: "The wording of each message and the channel it goes out on.",
};

function normalizeTabParam(param: string | undefined): NotificationsTabKey | "redirect" {
  if (!param || param === "events") return "redirect";
  if (TAB_KEYS.includes(param as NotificationsTabKey)) return param as NotificationsTabKey;
  return "redirect";
}

export function Notifications() {
  const navigate = useNavigate();
  const { tab: tabParam } = useParams<{ tab?: string }>();
  const { canViewTask } = usePermissions();

  const mayViewLogs = canViewTask("notifications", "messages");
  const mayViewServices = canViewTask("notifications", "services");
  const mayViewBindings = canViewTask("notifications", "defaults");

  const visibleTabs = useMemo(
    () =>
      TAB_KEYS.filter((tab) => {
        if (tab === "logs") return mayViewLogs;
        if (tab === "services") return mayViewServices;
        return mayViewBindings;
      }),
    [mayViewBindings, mayViewLogs, mayViewServices]
  );

  const normalized = normalizeTabParam(tabParam);

  useEffect(() => {
    if (tabParam === "events") {
      navigate("/notifications/notifications", { replace: true });
      return;
    }
    if (normalized === "redirect") {
      navigate("/notifications/logs", { replace: true });
    }
  }, [navigate, normalized, tabParam]);

  const activeTab: NotificationsTabKey =
    normalized === "redirect"
      ? visibleTabs[0] ?? "logs"
      : visibleTabs.includes(normalized)
        ? normalized
        : visibleTabs[0] ?? "logs";

  useEffect(() => {
    if (normalized !== "redirect" && !visibleTabs.includes(normalized) && visibleTabs.length > 0) {
      navigate(`/notifications/${visibleTabs[0]}`, { replace: true });
    }
  }, [navigate, normalized, visibleTabs]);

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto">
      <PageHeaderActions>
        {activeTab === "logs" && (
          <HeaderActionButton
            label="WhatsApp provider logs"
            icon={ScrollText}
            variant="secondary"
            iconOnly
            onClick={() => navigate(buildIntegrationLogsPath({ provider: "whatapi" }))}
          />
        )}
        <PermissionGate category="notifications" taskKey="defaults" action="edit">
          <HeaderActionButton
            label="Set up automatic message"
            icon={Plus}
            onClick={() => navigate("/notifications/notifications/new")}
          />
        </PermissionGate>
      </PageHeaderActions>

      <div className="flex gap-1 mb-5 border-b border-zinc-200">
        {visibleTabs.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => navigate(`/notifications/${tab}`)}
            title={TAB_HINTS[tab]}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
              activeTab === tab
                ? "border-zinc-900 text-zinc-900"
                : "border-transparent text-zinc-500 hover:text-zinc-700"
            }`}
          >
            {TAB_LABELS[tab]}
          </button>
        ))}
      </div>

      {activeTab === "logs" && mayViewLogs && <NotificationLogsTab />}
      {activeTab === "services" && mayViewServices && <NotificationServicesTab />}
      {activeTab === "notifications" && mayViewBindings && <NotificationBindingsTab />}
    </div>
  );
}

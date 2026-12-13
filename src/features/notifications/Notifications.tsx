import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Plus, ScrollText, X } from "lucide-react";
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

const INTRO_KEY = "admin.notifications.introDismissed";

function HowItWorks({ onClose }: { onClose: () => void }) {
  const steps = [
    { n: 1, title: "Something happens", body: "e.g. a blood test is booked, a report is ready, it is the day before the camp." },
    { n: 2, title: "A rule picks who to tell", body: "Participant, camp crew, a department, or specific numbers. Set in Automatic rules." },
    { n: 3, title: "A template says what", body: "The message text and channel (WhatsApp or email). Set in Message templates." },
  ];
  return (
    <section className="relative mb-5 rounded-xl border border-zinc-200 bg-white p-4">
      <button
        type="button"
        onClick={onClose}
        className="absolute right-2 top-2 rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
        aria-label="Hide this explanation"
      >
        <X className="h-4 w-4" />
      </button>
      <h2 className="text-sm font-semibold text-zinc-900">How automatic messages work</h2>
      <ol className="mt-3 grid gap-3 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.n} className="relative flex gap-3 rounded-lg bg-zinc-50 p-3">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-zinc-900 text-xs font-semibold text-white">
              {s.n}
            </span>
            <span>
              <span className="block text-sm font-medium text-zinc-900">{s.title}</span>
              <span className="block text-xs text-zinc-600">{s.body}</span>
            </span>
            {i < steps.length - 1 ? (
              <ArrowRight className="absolute -right-3 top-1/2 hidden h-4 w-4 -translate-y-1/2 text-zinc-300 sm:block" aria-hidden />
            ) : null}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-zinc-600">
        <span className="font-medium text-zinc-800">Good to know:</span> each engagement gets its own copy of
        these rules when it is created. Changing a rule here affects engagements created afterwards. To change
        messages for one engagement, open it and go to its <span className="font-medium">Messages</span> tab.
      </p>
    </section>
  );
}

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
  const [showIntro, setShowIntro] = useState(() => window.localStorage.getItem(INTRO_KEY) !== "1");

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

      {showIntro ? (
        <HowItWorks
          onClose={() => {
            window.localStorage.setItem(INTRO_KEY, "1");
            setShowIntro(false);
          }}
        />
      ) : null}

      <div className="flex gap-1 mb-5 border-b border-zinc-200">
        {visibleTabs.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => navigate(`/notifications/${tab}`)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
              activeTab === tab
                ? "border-zinc-900 text-zinc-900"
                : "border-transparent text-zinc-500 hover:text-zinc-700"
            }`}
          >
            {TAB_LABELS[tab]}
          </button>
        ))}
        {!showIntro ? (
          <button
            type="button"
            onClick={() => {
              window.localStorage.removeItem(INTRO_KEY);
              setShowIntro(true);
            }}
            className="ml-auto self-center px-2 text-xs text-zinc-500 hover:text-zinc-800"
          >
            How does this work?
          </button>
        ) : null}
      </div>
      <p className="-mt-3 mb-5 text-xs text-zinc-500">{TAB_HINTS[activeTab]}</p>

      {activeTab === "logs" && mayViewLogs && <NotificationLogsTab />}
      {activeTab === "services" && mayViewServices && <NotificationServicesTab />}
      {activeTab === "notifications" && mayViewBindings && <NotificationBindingsTab />}
    </div>
  );
}

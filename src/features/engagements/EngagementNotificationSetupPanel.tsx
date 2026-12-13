import { useCallback, useEffect, useMemo, useState } from "react";
import { Callout, confirmDialog, toast } from "../../shared/ui/feedback";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronRight, Loader2 } from "lucide-react";

import {
  type EngagementNotificationSetup,
  type NotificationServiceItem,
  engagementNotificationsApi,
  getApiError,
  notificationsApi,
} from "../../lib/api";
import {
  chipLabelForEngagementEvent,
  engagementHasCustomNotificationSlots,
  flattenEngagementEventNotifications,
  formatPlainEngagementEventChannelSummary,
  type EngagementNotificationTriggerRow,
} from "../../lib/engagementNotificationTriggers";
import {
  ENGAGEMENT_NOTIFICATION_SECTION_ORDER,
  groupEngagementNotificationEventCodes,
} from "../../lib/engagementNotificationEventGroups";
import { buildEngagementNotificationPlainHeader } from "../../lib/engagementNotificationPlainHeader";
import { buildNotificationServicesByKey, normalizeRecipientTypeForWizard } from "../notifications/notificationsUiShared";
import { EngagementEventNotificationsModal } from "./EngagementEventNotificationsModal";

export type EngagementNotificationProfileParams = {
  engagement_kind: string;
  payment_type?: string;
  blood_collection_type?: string | null;
  consultation_mode?: string | null;
  auto_booking?: boolean | null;
};

type Props = {
  engagementId?: number | null;
  profileParams: EngagementNotificationProfileParams | null;
  returnTo: string;
  onSetupLoaded?: (setup: EngagementNotificationSetup) => void;
  notificationServices?: NotificationServiceItem[];
  readOnly?: boolean;
  diagnosticProvider?: string;
  needsBlood?: boolean;
  needsConsultation?: boolean;
  paymentType?: string | null;
  autoBooking?: boolean;
};

type LocationRestoreState = {
  engagementNotificationSelectedEvent?: string;
};

function coerceEngagementId(value: number | null | undefined): number | null {
  if (value == null) return null;
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
  return null;
}

export function EngagementNotificationSetupPanel({
  engagementId,
  profileParams,
  returnTo,
  onSetupLoaded,
  notificationServices: notificationServicesProp,
  readOnly = false,
  diagnosticProvider,
  needsBlood = false,
  needsConsultation = false,
  paymentType,
  autoBooking = false,
}: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [setup, setSetup] = useState<EngagementNotificationSetup | null>(null);
  const [addEventCode, setAddEventCode] = useState("");
  const [modalEventCode, setModalEventCode] = useState<string | null>(null);
  const [catalogServices, setCatalogServices] = useState<NotificationServiceItem[]>(
    () => notificationServicesProp ?? []
  );
  const resolvedEngagementId = coerceEngagementId(engagementId ?? null);
  const editable = !readOnly && resolvedEngagementId != null;

  const servicesByKey = useMemo(
    () => buildNotificationServicesByKey(catalogServices),
    [catalogServices]
  );

  useEffect(() => {
    const restore = (location.state as LocationRestoreState | null)?.engagementNotificationSelectedEvent;
    if (restore?.trim()) {
      setModalEventCode(restore.trim());
    }
  }, [location.state]);

  useEffect(() => {
    if (notificationServicesProp !== undefined) {
      setCatalogServices(notificationServicesProp);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await notificationsApi.listServices({ page: 1, limit: 100 });
        if (!cancelled) {
          setCatalogServices(res.data.data ?? []);
        }
      } catch {
        if (!cancelled) setCatalogServices([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [notificationServicesProp]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params =
        resolvedEngagementId != null
          ? { engagement_id: resolvedEngagementId }
          : profileParams?.engagement_kind
            ? {
                engagement_kind: profileParams.engagement_kind,
                payment_type: profileParams.payment_type,
                blood_collection_type: profileParams.blood_collection_type ?? undefined,
                consultation_mode: profileParams.consultation_mode ?? undefined,
                auto_booking: profileParams.auto_booking ?? undefined,
              }
            : null;
      if (!params) {
        setSetup(null);
        return;
      }
      const res = await engagementNotificationsApi.getSetup(params);
      const data = res.data.data;
      setSetup(data);
      onSetupLoaded?.(data);

      // No auto-seed on view: engagements are seeded on create, and re-seeding here brought
      // back bindings that staff had deleted (and ran even for read-only viewers). Seeding is
      // explicit via "Use recommended settings".
    } catch (err) {
      setError(getApiError(err));
      setSetup(null);
    } finally {
      setLoading(false);
    }
  }, [resolvedEngagementId, profileParams, onSetupLoaded]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!modalEventCode || !setup) return;
    if (!setup.events.some((e) => e.event_code === modalEventCode)) {
      setModalEventCode(null);
    }
  }, [modalEventCode, setup]);

  const modalEvent =
    modalEventCode != null ? setup?.events.find((e) => e.event_code === modalEventCode) ?? null : null;

  const engagementCustomized = useMemo(
    () => (setup ? engagementHasCustomNotificationSlots(setup.events) : false),
    [setup]
  );

  const modalRows = useMemo(() => {
    if (!modalEvent) return [];
    return flattenEngagementEventNotifications(modalEvent, servicesByKey, {
      engagementCustomized,
    });
  }, [modalEvent, servicesByKey, engagementCustomized]);

  const platformDefaultsOnly = Boolean(
    modalEvent &&
      !engagementCustomized &&
      modalEvent.engagement_bindings.length === 0 &&
      modalEvent.global_bindings.length > 0
  );

  const wizardLinkState = useMemo(
    () => ({
      returnTo,
      engagementNotificationSelectedEvent: modalEventCode ?? undefined,
    }),
    [returnTo, modalEventCode]
  );

  const wizardPath = useCallback(
    (
      eventCode: string,
      extra?: {
        engagementBindingId?: number;
        serviceKey?: string;
        step?: number;
        recipient_type?: string;
        delivery_channel?: string;
      }
    ) => {
      const q = new URLSearchParams({
        mode: "engagement",
        engagementId: String(resolvedEngagementId ?? ""),
        event_code: eventCode,
      });
      if (extra?.engagementBindingId) {
        q.set("engagementBindingId", String(extra.engagementBindingId));
      }
      if (extra?.serviceKey) {
        q.set("service_key", extra.serviceKey);
      }
      if (extra?.step) {
        q.set("step", String(extra.step));
      }
      const recipient = extra?.recipient_type?.trim();
      if (recipient) {
        const normalized = normalizeRecipientTypeForWizard(recipient);
        if (normalized) {
          q.set("recipient", normalized);
        }
      }
      const channel = extra?.delivery_channel?.trim().toLowerCase();
      if (channel === "whatsapp" || channel === "email") {
        q.set("channel", channel);
      }
      return `/notifications/notifications/new?${q.toString()}`;
    },
    [resolvedEngagementId]
  );

  const handleDeleteRow = async (row: EngagementNotificationTriggerRow) => {
    if (!resolvedEngagementId || readOnly) return;
    if (!row.bindingId) {
      setError("Cannot remove this notification: missing binding id.");
      return;
    }
    const label = row.notificationLabel;
    if (
      !(await confirmDialog({
        title: `Stop sending “${label}”?`,
        message: `${row.recipientLabel} will no longer get this message for this engagement.`,
        confirmLabel: "Stop sending",
        tone: "danger",
      }))
    )
      return;
    try {
      if (row.servicesOnBinding <= 1) {
        await engagementNotificationsApi.deleteBinding(resolvedEngagementId, row.bindingId);
      } else {
        await engagementNotificationsApi.removeBindingService(
          resolvedEngagementId,
          row.bindingId,
          row.serviceKey
        );
      }
      await load();
    } catch (err) {
      setError(getApiError(err));
    }
  };

  const handleEditRow = (row: EngagementNotificationTriggerRow) => {
    if (!row.bindingId) return;
    navigate(
      wizardPath(modalEventCode ?? row.eventCode, {
        engagementBindingId: row.bindingId,
        serviceKey: row.serviceKey,
        step: 2,
        recipient_type: row.binding.recipient_type,
        delivery_channel: row.binding.delivery_channel,
      }),
      { state: wizardLinkState }
    );
  };

  const ensureEngagementCopies = async (): Promise<EngagementNotificationSetup | null> => {
    if (!resolvedEngagementId) return null;
    setSeeding(true);
    try {
      const seedRes = await engagementNotificationsApi.seedFromDefaults(resolvedEngagementId);
      const next = seedRes.data.data;
      setSetup(next);
      onSetupLoaded?.(next);
      return next;
    } catch (err) {
      setError(getApiError(err));
      return null;
    } finally {
      setSeeding(false);
    }
  };

  const handleCustomizePlatformDefaults = async () => {
    if (!modalEventCode || !resolvedEngagementId || readOnly) return;
    await ensureEngagementCopies();
    await load();
  };

  const handleUseRecommendedSettings = async () => {
    if (!resolvedEngagementId || readOnly) return;
    const ok = await confirmDialog({
      title: "Apply the recommended messages?",
      message:
        "Turns on the standard messages for this kind of engagement. Messages you removed earlier will be added back. Messages you added yourself are kept.",
      confirmLabel: "Apply recommended",
    });
    if (!ok) return;
    await ensureEngagementCopies();
    await load();
    toast.success("Recommended messages applied");
  };

  const plainHeader = useMemo(
    () =>
      buildEngagementNotificationPlainHeader({
        bloodCollectionType: profileParams?.blood_collection_type,
        consultationMode: profileParams?.consultation_mode,
        paymentType: paymentType ?? profileParams?.payment_type,
        diagnosticProvider,
        autoBooking,
        needsBlood,
        needsConsultation,
      }),
    [autoBooking, diagnosticProvider, needsBlood, needsConsultation, paymentType, profileParams]
  );

  // A saved engagement sends only its own messages (strict mode is the platform default).
  // So "platform default" rows on a saved engagement are a recommendation, not something that is sent.
  const isLive = Boolean(resolvedEngagementId);
  const customized = setup ? engagementHasCustomNotificationSlots(setup.events) : false;

  const eventRowMeta = useMemo(() => {
    type Meta = { summary: string; chip: string; tone: "on" | "off" | "pending" };
    if (!setup) return new Map<string, Meta>();
    const map = new Map<string, Meta>();
    for (const event of setup.events) {
      const rows = flattenEngagementEventNotifications(event, servicesByKey, {
        engagementCustomized: customized,
      });
      const raw = chipLabelForEngagementEvent(rows);
      let chip = raw;
      let tone: Meta["tone"] = "off";
      if (raw === "Not sending") {
        chip = "Off";
      } else if (raw === "Using platform default") {
        chip = isLive ? "Recommended · not on" : "Will be on";
        tone = isLive ? "pending" : "on";
      } else {
        chip = "On";
        tone = "on";
      }
      map.set(event.event_code, { summary: formatPlainEngagementEventChannelSummary(rows), chip, tone });
    }
    return map;
  }, [setup, servicesByKey, customized, isLive]);

  const [listFilter, setListFilter] = useState<"all" | "on" | "off">("all");
  const onCount = useMemo(
    () => Array.from(eventRowMeta.values()).filter((m) => m.tone === "on").length,
    [eventRowMeta],
  );

  const groupedEvents = useMemo(() => {
    if (!setup) return null;
    return groupEngagementNotificationEventCodes(setup.events);
  }, [setup]);

  if (loading || seeding) {
    return (
      <div className="py-10 flex flex-col items-center gap-2 text-zinc-500">
        <Loader2 className="w-6 h-6 animate-spin" />
        {seeding ? (
          <p className="text-sm">Turning on recommended messages…</p>
        ) : null}
      </div>
    );
  }

  if (!profileParams?.engagement_kind && !resolvedEngagementId) {
    return <p className="text-sm text-zinc-500">Select an engagement type in Type & basics first.</p>;
  }

  if (!setup) {
    return (
      <div className="space-y-2">
        {error ? (
          <div className="text-sm text-red-600" role="alert">
            {error}
          </div>
        ) : null}
        <p className="text-sm text-zinc-500">Unable to load notification setup.</p>
      </div>
    );
  }

  const events = setup.events;

  return (
    <div className="space-y-4">
      {error ? (
        <div className="text-sm text-red-600" role="alert">
          {error}
        </div>
      ) : null}
      <p className="text-sm text-zinc-700" data-testid="engagement-notifications-plain-header">
        {plainHeader}
      </p>

      {isLive && !customized && events.length > 0 ? (
        <Callout
          tone="warning"
          title="No automatic messages are on for this engagement"
          action={
            editable ? (
              <button
                type="button"
                onClick={() => void handleUseRecommendedSettings()}
                className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
                data-testid="engagement-notifications-use-recommended"
              >
                Turn on recommended messages
              </button>
            ) : null
          }
        >
          Participants will not get reminders, booking updates or reports by WhatsApp or email until you turn
          messages on. The list below shows what we recommend.
        </Callout>
      ) : !isLive ? (
        <Callout tone="info">
          Messages marked “Will be on” are switched on automatically when this engagement is saved. You can
          change them afterwards.
        </Callout>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-zinc-600">
            <span className="font-semibold text-zinc-900">{onCount}</span> of {events.length} messages are on.
          </p>
          {editable ? (
            <button
              type="button"
              onClick={() => void handleUseRecommendedSettings()}
              className="text-sm font-medium text-zinc-700 underline-offset-2 hover:text-zinc-900 hover:underline"
              data-testid="engagement-notifications-use-recommended"
            >
              Reset to recommended
            </button>
          ) : null}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-zinc-500">
          {readOnly
            ? "Click a message to see who gets it and what it says."
            : "Click a message to see or change who gets it and what it says."}
        </p>
        {events.length > 6 ? (
          <div className="inline-flex rounded-lg border border-zinc-200 p-0.5 text-xs" role="group" aria-label="Show messages">
            {(["all", "on", "off"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setListFilter(f)}
                aria-pressed={listFilter === f}
                className={`px-2.5 py-1 rounded-md font-medium ${
                  listFilter === f ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-50"
                }`}
              >
                {f === "all" ? "All" : f === "on" ? "On" : "Not on"}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {events.length === 0 ? (
        <p className="text-sm text-zinc-500">
          No notification events apply to this engagement profile.
          {editable ? " You can add another message below." : ""}
        </p>
      ) : (
        <div className="space-y-4" data-testid="engagement-notifications-events-list">
          {ENGAGEMENT_NOTIFICATION_SECTION_ORDER.map((section) => {
            const allSectionEvents = groupedEvents?.get(section.id) ?? [];
            const sectionOn = allSectionEvents.filter(
              (e) => eventRowMeta.get(e.event_code)?.tone === "on"
            ).length;
            const sectionEvents = allSectionEvents.filter((e) => {
              if (listFilter === "all") return true;
              const isOn = eventRowMeta.get(e.event_code)?.tone === "on";
              return listFilter === "on" ? isOn : !isOn;
            });
            if (sectionEvents.length === 0) return null;
            return (
              <div key={section.id}>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-2 flex items-center gap-2">
                  {section.label}
                  <span className="normal-case tracking-normal font-normal text-zinc-400">
                    {sectionOn} of {allSectionEvents.length} on
                  </span>
                </h4>
                <div className="border border-zinc-200 rounded-xl overflow-hidden divide-y divide-zinc-100">
                  {sectionEvents.map((event) => {
                    const meta = eventRowMeta.get(event.event_code);
                    return (
                      <button
                        key={event.event_code}
                        type="button"
                        onClick={() => setModalEventCode(event.event_code)}
                        className="w-full rounded-none border-0 px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2"
                        data-testid="engagement-notifications-event-row"
                      >
                        <div className="min-w-0 text-left">
                          <div className="font-medium text-zinc-900">{event.name}</div>
                          <div className="text-xs text-zinc-600 mt-1">
                            {meta?.summary ?? "No messages configured"}
                          </div>
                          {event.is_extra ? (
                            <span
                              className="inline-block mt-1.5 text-[10px] uppercase tracking-wide text-violet-700 bg-violet-50 px-1.5 py-0.5 rounded"
                              title="Added by hand. Not part of the standard set for this kind of engagement."
                            >
                              Added manually
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                              meta?.tone === "on"
                                ? "bg-emerald-50 text-emerald-700"
                                : meta?.tone === "pending"
                                  ? "bg-amber-50 text-amber-800"
                                  : "bg-zinc-100 text-zinc-500"
                            }`}
                            data-testid="engagement-notifications-event-chip"
                          >
                            {meta?.chip ?? "Off"}
                          </span>
                          <ChevronRight className="w-5 h-5 text-zinc-400" aria-hidden />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editable && setup.addable_events?.length > 0 ? (
        <div className="flex flex-col sm:flex-row gap-2 sm:items-end border border-dashed border-zinc-300 rounded-lg p-4">
          <label className="flex-1 text-sm text-zinc-800">
            Add a message that is not in the list
            <select
              value={addEventCode}
              onChange={(e) => setAddEventCode(e.target.value)}
              className="mt-1 w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm"
            >
              <option value="">When should it be sent?</option>
              {setup.addable_events.map((ev) => (
                <option key={ev.code} value={ev.code}>
                  {ev.name}
                </option>
              ))}
            </select>
          </label>
          {addEventCode ? (
            <Link
              to={wizardPath(addEventCode, { step: 2 })}
              state={wizardLinkState}
              className="inline-flex justify-center px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800"
            >
              Configure
            </Link>
          ) : null}
        </div>
      ) : null}

      <EngagementEventNotificationsModal
        open={modalEventCode != null && modalEvent != null}
        onClose={() => setModalEventCode(null)}
        event={modalEvent}
        rows={modalRows}
        editable={editable}
        platformDefaultsOnly={platformDefaultsOnly}
        addNotificationTo={
          editable && modalEvent
            ? wizardPath(modalEvent.event_code, { step: 2 })
            : undefined
        }
        addNotificationState={wizardLinkState}
        onCustomizePlatformDefaults={
          editable && platformDefaultsOnly ? () => void handleCustomizePlatformDefaults() : undefined
        }
        onEditRow={editable ? handleEditRow : undefined}
        onDeleteRow={editable ? (row) => void handleDeleteRow(row) : undefined}
      />
    </div>
  );
}
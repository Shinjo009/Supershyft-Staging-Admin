import { useCallback, useEffect, useMemo, useState } from "react";
import { Callout } from "../../shared/ui/feedback";
import { Link, useNavigate, useParams, useSearchParams, useLocation } from "react-router-dom";
import { ArrowLeft, Check, ChevronDown, Copy, Eye, FilePlus2, Library, Loader2, Lock, Mail, Maximize2, MessageCircle, Pencil, Search } from "lucide-react";
import { Modal } from "../../shared/ui/Modal";
import {
  engagementNotificationsApi,
  notificationBindingsApi,
  notificationsApi,
  notificationsCatalogApi,
  type CatalogEventItem,
  type NotificationServiceItem,
  type WhatsappTemplateMeta,
  type EmitConditionOp,
  type WizardBindingPayload,
  getApiError,
} from "../../lib/api";
import {
  RECIPIENT_LABELS,
  applyWizardBindingRow,
  catalogEventForBinding,
  defaultRecipientForWizard,
  filterChipClass,
  normalizeRecipientTypeForWizard,
  recipientPayloadHint,
  recipientTypeFromEditLocation,
  selectableRowClass,
  wizardRecipientOptionsForEvent,
} from "./notificationsUiShared";
import { TemplateVariablePills, useTemplateVariableFields, type TemplateFieldBinding } from "./TemplateVariablePills";
import { isTeamRecipient, templateVariableFieldsForRecipient } from "./templateVariableFields";
import { WhatsappTemplateMessagePreview } from "./WhatsappTemplateMessagePreview";
import { resolvePreviewHeaderUrl } from "./whatsappTemplateHeaderPreview";
import { WhatsappTemplateMetaStatus } from "./WhatsappTemplateMetaStatus";
import {
  canonicalTemplateNameForLookup,
  renderPositionalTemplateBody,
} from "./whatsappTemplatePreviewUtils";
import { previewValuesForWizardSlots } from "./whatsappTemplateSlotPreviewValues";

type Step = 1 | 2 | 3;
type ServiceMode = "reuse" | "create";

function parseWizardStepParam(raw: string | null): Step | null {
  if (raw === "2") return 2;
  if (raw === "3") return 3;
  return null;
}

function applyServiceFromItem(
  svc: NotificationServiceItem,
  handlers: {
    setEditingServiceId: (id: number) => void;
    setChannel: (c: "whatsapp" | "email") => void;
    setDisplayName: (v: string) => void;
    setTemplateName: (v: string) => void;
    setEmailSubject: (v: string) => void;
    setEmailBody: (v: string) => void;
    setEmailHtml: (v: string) => void;
    setEmailMode: (m: "plain" | "html") => void;
    setSlotValues: (v: string[]) => void;
    setHeaderDocument: (v: string) => void;
    setHeaderDocumentFilename: (v: string) => void;
    setTemplateMeta: (m: WhatsappTemplateMeta | null) => void;
  }
) {
  handlers.setEditingServiceId(svc.notification_service_id);
  handlers.setChannel(svc.channel);
  handlers.setDisplayName(svc.display_name);
  handlers.setTemplateName(svc.template_name ?? "");
  handlers.setEmailSubject(svc.email_subject ?? "");
  handlers.setEmailBody(svc.email_body ?? "");
  handlers.setEmailHtml(svc.email_html ?? "");
  handlers.setEmailMode(svc.email_html ? "html" : "plain");
  handlers.setTemplateMeta(null);
  const tv = svc.template_variables;
  if (tv && typeof tv === "object" && !Array.isArray(tv) && Array.isArray((tv as { slots?: unknown }).slots)) {
    const slots = (tv as { slots: { index: number; source: string; value?: string }[] }).slots;
    const ordered = [...slots].sort((a, b) => a.index - b.index);
    handlers.setSlotValues(
      ordered.map((s) => (s.source === "literal" ? s.value ?? "" : `{{${s.source}}}`))
    );
  } else {
    handlers.setSlotValues([]);
  }
  handlers.setHeaderDocument("");
  handlers.setHeaderDocumentFilename("document.pdf");
  if (tv && typeof tv === "object" && !Array.isArray(tv)) {
    const header = (tv as {
      header?: {
        source?: string;
        value?: string;
        filename_source?: string;
        filename_value?: string;
      };
    }).header;
    if (header?.source === "literal" && header.value) {
      handlers.setHeaderDocument(header.value);
    } else if (header?.source) {
      handlers.setHeaderDocument(`{{${header.source}}}`);
    }
    if (header?.filename_source === "literal" && header.filename_value) {
      handlers.setHeaderDocumentFilename(header.filename_value);
    } else if (header?.filename_source) {
      handlers.setHeaderDocumentFilename(`{{${header.filename_source}}}`);
    }
  }
}

const KNOWN_HEADER_MEDIA_TEMPLATES = new Set([
  "camp15",
  "camp3",
  "3rd_message",
]);

function templateNeedsHeaderDocument(meta: WhatsappTemplateMeta | null, templateName = ""): boolean {
  if (meta?.requires_header_document === true) return true;
  const fmt = (meta?.header_format ?? "").toUpperCase();
  if (fmt === "DOCUMENT" || fmt === "IMAGE" || fmt === "VIDEO") return true;
  const types = (meta?.component_types ?? []).map((t) => t.toUpperCase());
  if (types.includes("HEADER")) return true;
  const name = (meta?.name || templateName || "").trim().toLowerCase();
  return KNOWN_HEADER_MEDIA_TEMPLATES.has(name);
}

/** Single {{path}} / [[path]] only — multi-token strings must stay literals. */
function matchSingleTemplateVar(raw: string): string | null {
  const trimmed = raw.trim();
  const mustache = /^\{\{([^{}]+)\}\}$/.exec(trimmed);
  if (mustache) return mustache[1].trim();
  const brackets = /^\[\[([^[\]]+)\]\]$/.exec(trimmed);
  if (brackets) return brackets[1].trim();
  return null;
}

function parseTemplateFieldPayload(
  raw: string
): { source: string; value?: string | null } | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const path = matchSingleTemplateVar(trimmed);
  if (path) {
    return { source: path };
  }
  return { source: "literal", value: trimmed };
}

function buildTemplateHeaderPayload(
  linkRaw: string,
  filenameRaw?: string
): {
  source: string;
  value?: string | null;
  filename_source?: string;
  filename_value?: string | null;
} | undefined {
  const link = parseTemplateFieldPayload(linkRaw);
  if (!link) return undefined;
  const out: {
    source: string;
    value?: string | null;
    filename_source?: string;
    filename_value?: string | null;
  } = { source: link.source, value: link.value ?? undefined };
  const filename = filenameRaw?.trim() ? parseTemplateFieldPayload(filenameRaw) : undefined;
  if (filename) {
    out.filename_source = filename.source;
    if (filename.value != null) {
      out.filename_value = filename.value;
    }
  }
  return out;
}

function templateSupportsHeaderFilename(meta: WhatsappTemplateMeta | null, templateName = ""): boolean {
  const primary = (meta?.name || templateName || "").trim().toLowerCase();
  const alt = (templateName || meta?.name || "").trim().toLowerCase();
  return (
    primary === "camp15" ||
    alt === "camp15" ||
    primary.startsWith("camp15") ||
    alt.startsWith("camp15")
  );
}

export function NotificationBindingWizard() {
  const navigate = useNavigate();
  const { bindingId } = useParams<{ bindingId?: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const mode = searchParams.get("mode") === "engagement" ? "engagement" : "global";
  const engagementId = Number(searchParams.get("engagementId") || 0) || 0;
  const engagementBindingId =
    Number(searchParams.get("engagementBindingId") || 0) || undefined;
  const engagementTypeId = Number(searchParams.get("engagementTypeId") || 0) || 0;
  const locationState = location.state as {
    returnTo?: string;
    editBinding?: { recipient_type?: string; event_code?: string };
  } | null;
  const returnTo = locationState?.returnTo ?? "/notifications/notifications";
  const prefilledRecipient = recipientTypeFromEditLocation(searchParams, locationState);
  const presetEventCode =
    searchParams.get("event_code") || locationState?.editBinding?.event_code || "";
  const presetServiceKey = (searchParams.get("service_key") ?? "").trim();
  const wizardStepParam = searchParams.get("step");

  const [step, setStep] = useState<Step>(() => {
    const fromUrl = parseWizardStepParam(wizardStepParam);
    if (fromUrl) return fromUrl;
    return presetEventCode ? 2 : 1;
  });
  const [events, setEvents] = useState<CatalogEventItem[]>([]);
  const [services, setServices] = useState<NotificationServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [eventSearch, setEventSearch] = useState("");
  const [serviceSearch, setServiceSearch] = useState("");
  const [serviceMode, setServiceMode] = useState<ServiceMode>("create");

  const [selectedEvent, setSelectedEvent] = useState<CatalogEventItem | null>(null);
  const [bindingEventCode, setBindingEventCode] = useState("");
  const [recipientType, setRecipientType] = useState(() =>
    bindingId ||
    (mode === "engagement" && engagementId > 0 && Boolean(engagementBindingId))
      ? prefilledRecipient
      : ""
  );
  const [customPhones, setCustomPhones] = useState("");
  const [customEmails, setCustomEmails] = useState("");
  const [payloadPath, setPayloadPath] = useState("");
  const [emitWhenMode, setEmitWhenMode] = useState<"always" | "conditional">("always");
  const [emitConditionOp, setEmitConditionOp] = useState<EmitConditionOp>("equals");
  const [emitConditionValue, setEmitConditionValue] = useState("");

  const [channel, setChannel] = useState<"whatsapp" | "email">("whatsapp");
  const [displayName, setDisplayName] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [templateMeta, setTemplateMeta] = useState<WhatsappTemplateMeta | null>(null);
  const [templateLookupLoading, setTemplateLookupLoading] = useState(false);
  const [slotValues, setSlotValues] = useState<string[]>([]);
  const [headerDocument, setHeaderDocument] = useState("");
  const [headerDocumentFilename, setHeaderDocumentFilename] = useState("document.pdf");

  const [emailSubject, setEmailSubject] = useState("");
  const [emailMode, setEmailMode] = useState<"plain" | "html">("plain");
  const [emailBody, setEmailBody] = useState("");
  const [emailHtml, setEmailHtml] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<number | null>(null);
  // A saved template is shown read-only until the user chooses to copy it or change it everywhere.
  const [templateLocked, setTemplateLocked] = useState(true);

  const isEdit = Boolean(bindingId);
  const isEngagementSlotEdit =
    mode === "engagement" && engagementId > 0 && Boolean(engagementBindingId);

  const filteredEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    return events.filter((e) => {
      if (!q) return true;
      const haystack = `${e.code} ${e.name} ${e.trigger_notes}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [eventSearch, events]);

  const filteredServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    return services.filter((s) => {
      if (!q) return true;
      return `${s.service_key} ${s.display_name} ${s.template_name ?? ""} ${s.channel}`.toLowerCase().includes(q);
    });
  }, [serviceSearch, services]);

  const variableFields = useMemo(
    () =>
      templateVariableFieldsForRecipient({
        event: selectedEvent,
        recipientType: recipientType || prefilledRecipient,
      }),
    [selectedEvent, recipientType, prefilledRecipient]
  );

  const variableFieldMeta = useMemo(() => {
    const rows = selectedEvent?.variable_field_meta;
    if (!rows?.length) return undefined;
    const map: Record<string, { label?: string; description?: string }> = {};
    for (const row of rows) {
      const path = row.path?.trim();
      if (!path) continue;
      map[path] = { label: row.label, description: row.description };
    }
    return map;
  }, [selectedEvent?.variable_field_meta]);

  const templateVariableHint = useMemo(() => {
    const base =
      "Click a pill to insert at the cursor in the focused field, or drag onto a field.";
    if (selectedEvent?.code !== "users.onboarded") return base;
    const rt = (recipientType || prefilledRecipient || "").trim();
    if (isTeamRecipient(rt)) {
      return `${base} For ops/assistant recipients use staff.* for who receives the message and participant.* for the enrolled user.`;
    }
    if (rt === "user") {
      return `${base} For the participant recipient, user.* and participant.* refer to the same person.`;
    }
    return base;
  }, [selectedEvent?.code, recipientType, prefilledRecipient]);

  const showHeaderAttachment = useMemo(
    () =>
      channel === "whatsapp" &&
      (templateNeedsHeaderDocument(templateMeta, templateName) || headerDocument.trim().length > 0),
    [channel, templateMeta, templateName, headerDocument]
  );

  const headerInsertFields = useMemo(() => {
    const extra = [
      "external_link",
      "gift.gift_card_url",
      "report.blood_report_url",
      "report.bio_ai_report_url",
      "report.face_scan_report_url",
    ];
    const seen = new Set(variableFields);
    return [...variableFields, ...extra.filter((f) => !seen.has(f))];
  }, [variableFields]);

  const recipientOptions = useMemo(
    () => wizardRecipientOptionsForEvent(selectedEvent, recipientType || prefilledRecipient),
    [recipientType, prefilledRecipient, selectedEvent]
  );

  const payloadFieldOptions = useMemo(() => {
    const fields = selectedEvent?.payload_contact_fields ?? [];
    const want = channel === "email" ? "email" : "phone";
    return fields.filter((f) => f.value_type === want);
  }, [selectedEvent, channel]);

  const selectedPayloadField = useMemo(
    () => payloadFieldOptions.find((f) => f.path === payloadPath) ?? null,
    [payloadFieldOptions, payloadPath]
  );

  const serviceHandlers = useMemo(
    () => ({
      setEditingServiceId,
      setChannel,
      setDisplayName,
      setTemplateName,
      setEmailSubject,
      setEmailBody,
      setEmailHtml,
      setEmailMode,
      setSlotValues,
      setHeaderDocument,
      setHeaderDocumentFilename,
      setTemplateMeta,
    }),
  []);

  const showHeaderFilename = useMemo(
    () => channel === "whatsapp" && templateSupportsHeaderFilename(templateMeta, templateName),
    [channel, templateMeta, templateName]
  );

  const templateFieldBindings = useMemo((): TemplateFieldBinding[] => {
    const list: TemplateFieldBinding[] = [
      {
        id: "email-subject",
        getValue: () => emailSubject,
        setValue: setEmailSubject,
      },
      {
        id: "email-body",
        getValue: () => (emailMode === "html" ? emailHtml : emailBody),
        setValue: (v) => (emailMode === "html" ? setEmailHtml(v) : setEmailBody(v)),
      },
    ];
    if (showHeaderAttachment) {
      list.push({
        id: "wa-header-doc",
        getValue: () => headerDocument,
        setValue: setHeaderDocument,
      });
      if (showHeaderFilename) {
        list.push({
          id: "wa-header-filename",
          getValue: () => headerDocumentFilename,
          setValue: setHeaderDocumentFilename,
        });
      }
    }
    for (let i = 0; i < slotValues.length; i += 1) {
      const idx = i;
      list.push({
        id: `wa-slot-${idx}`,
        getValue: () => slotValues[idx] ?? "",
        setValue: (v) =>
          setSlotValues((prev) => {
            const next = [...prev];
            next[idx] = v;
            return next;
          }),
      });
    }
    return list;
  }, [
    emailSubject,
    emailBody,
    emailHtml,
    emailMode,
    showHeaderAttachment,
    showHeaderFilename,
    headerDocument,
    headerDocumentFilename,
    slotValues,
  ]);

  const { insertVariable, fieldInputProps } = useTemplateVariableFields({
    bindings: templateFieldBindings,
  });

  const handleTemplateVariableInsert = useCallback(
    (field: string) => {
      insertVariable(field);
    },
    [insertVariable]
  );

  const applyTemplateMeta = useCallback((meta: WhatsappTemplateMeta, name: string) => {
    setTemplateMeta(meta);
    if (meta.found && meta.name) {
      setTemplateName(meta.name);
    }
    const count = meta.body_positional_count ?? 0;
    const examples = meta.body_example_values ?? [];
    if (count > 0) {
      setSlotValues((prev) => {
        if (prev.length === count) {
          return prev.map((p, i) => (p.trim() ? p : examples[i] ?? ""));
        }
        return Array.from({ length: count }, (_, i) => {
          const prior = prev[i]?.trim();
          return prior ? prev[i] : examples[i] ?? "";
        });
      });
    }
    if (!templateNeedsHeaderDocument(meta, name)) {
      setHeaderDocument("");
    }
  }, []);

  const lookupTemplateByName = useCallback(
    async (name: string, opts?: { showErrors?: boolean }) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setTemplateLookupLoading(true);
      if (opts?.showErrors !== false) setError(null);
      try {
        const res = await notificationsCatalogApi.getWhatsappTemplate(
          canonicalTemplateNameForLookup(trimmed)
        );
        applyTemplateMeta(res.data.data, trimmed);
      } catch (err) {
        if (opts?.showErrors !== false) {
          setError(getApiError(err));
        }
        setTemplateMeta(null);
      } finally {
        setTemplateLookupLoading(false);
      }
    },
    [applyTemplateMeta]
  );

  const selectServiceForReuse = useCallback(
    (svc: NotificationServiceItem) => {
      applyServiceFromItem(svc, serviceHandlers);
      setServiceMode("reuse");
      setTemplateLocked(true);
      const tn = (svc.template_name ?? "").trim();
      if (svc.channel === "whatsapp" && tn) {
        void lookupTemplateByName(tn, { showErrors: false });
      }
    },
    [serviceHandlers, lookupTemplateByName]
  );

  const resetCreateServiceForm = useCallback(() => {
    setEditingServiceId(null);
    setTemplateName("");
    setTemplateMeta(null);
    setSlotValues([]);
    setHeaderDocument("");
    setHeaderDocumentFilename("document.pdf");
    setEmailSubject("");
    setEmailBody("");
    setEmailHtml("");
    setEmailMode("plain");
    if (selectedEvent) setDisplayName(selectedEvent.name);
  }, [selectedEvent]);

  /** Turn the picked saved template into a brand-new one with the same wording, so edits stay local. */
  const copySelectedTemplate = useCallback(() => {
    setEditingServiceId(null);
    setServiceMode("create");
    setTemplateLocked(false);
    setDisplayName((prev) => {
      const base = prev.trim() || selectedEvent?.name || "Message";
      return /\(copy\)$/i.test(base) ? base : `${base} (copy)`;
    });
  }, [selectedEvent]);

  const pickEvent = useCallback(
    (ev: CatalogEventItem) => {
      setSelectedEvent(ev);
      setRecipientType(defaultRecipientForWizard(ev));
      setDisplayName(ev.name);
      setStep(2);
    },
    []
  );

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [evRes, svcRes] = await Promise.all([
        notificationsCatalogApi.getEvents(),
        notificationsApi.listServices({ page: 1, limit: 100 }),
      ]);
      const catalog = evRes.data.data;
      setEvents(catalog);
      setServices(svcRes.data.data);

      const hydrateCtx = {
        prefilledRecipient,
        services: svcRes.data.data,
        selectServiceForReuse,
        setServiceMode,
        setBindingEventCode,
        setRecipientType,
        setCustomPhones,
        setCustomEmails,
        setPayloadPath,
        setEmitWhenMode,
        setEmitConditionOp,
        setEmitConditionValue,
      };

      if (bindingId) {
        const row = await notificationBindingsApi.getForWizard(Number(bindingId));
        const ev = catalogEventForBinding(catalog, row);
        setSelectedEvent(ev);
        applyWizardBindingRow(row, hydrateCtx, presetServiceKey || undefined);
        setStep(parseWizardStepParam(wizardStepParam) ?? 2);
      } else if (mode === "engagement" && engagementId > 0 && engagementBindingId) {
        const row = await engagementNotificationsApi.getBindingForWizard(
          engagementId,
          engagementBindingId
        );
        const ev = catalogEventForBinding(catalog, row);
        setSelectedEvent(ev);
        if (ev) {
          setDisplayName(ev.name);
        }
        applyWizardBindingRow(row, hydrateCtx, presetServiceKey || undefined);
        setStep(parseWizardStepParam(wizardStepParam) ?? 2);
      } else if (presetEventCode) {
        const ev =
          catalogEventForBinding(catalog, {
            event_code: presetEventCode,
            event_name: "",
          }) ?? null;
        setSelectedEvent(ev);
        if (ev) {
          setRecipientType(defaultRecipientForWizard(ev));
          setDisplayName(ev.name);
        }
      }
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setLoading(false);
    }
  }, [
    bindingId,
    engagementBindingId,
    engagementId,
    mode,
    prefilledRecipient,
    presetEventCode,
    selectServiceForReuse,
    wizardStepParam,
  ]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    if (!prefilledRecipient) return;
    if (!isEdit && !isEngagementSlotEdit) return;
    setRecipientType((prev) => prev || prefilledRecipient);
  }, [isEdit, isEngagementSlotEdit, prefilledRecipient]);

  useEffect(() => {
    if (recipientType !== "payload") return;
    if (payloadPath && !payloadFieldOptions.some((f) => f.path === payloadPath)) {
      setPayloadPath("");
    }
  }, [channel, payloadFieldOptions, payloadPath, recipientType]);

  const lookupTemplate = () => lookupTemplateByName(templateName, { showErrors: true });

  const whatsappPreviewText = useMemo(() => {
    if (!templateMeta?.found || !templateMeta.body_text) return "";
    const values = previewValuesForWizardSlots(
      slotValues,
      templateMeta.body_example_values,
      templateMeta.body_positional_count ?? 0
    );
    return renderPositionalTemplateBody(templateMeta.body_text, values);
  }, [templateMeta, slotValues]);

  const whatsappPreviewHeaderUrl = useMemo(
    () => resolvePreviewHeaderUrl(templateMeta, headerDocument),
    [templateMeta, headerDocument]
  );

  const whatsappPreviewHeaderLabel = useMemo(() => {
    const fmt = (templateMeta?.header_format ?? "").toUpperCase();
    if (fmt === "DOCUMENT" && headerDocumentFilename.trim()) {
      return headerDocumentFilename.trim();
    }
    return null;
  }, [templateMeta?.header_format, headerDocumentFilename]);

  const buildSlots = () =>
    slotValues.map((val, i) => {
      const trimmed = val.trim();
      // Only a single {{path}} / [[path]] is a variable source.
      // Multi-token rows like {{a}}|{{b}} must stay literals (greedy .+ used to corrupt them).
      const path = matchSingleTemplateVar(trimmed);
      if (path) {
        return { index: i + 1, source: path };
      }
      return { index: i + 1, source: "literal", value: trimmed };
    });

  const buildPayload = (): WizardBindingPayload => {
    if (!selectedEvent) throw new Error("Select an event");
    const service = {
      notification_service_id: editingServiceId,
      display_name: displayName.trim() || undefined,
      channel,
      template_name: channel === "whatsapp" ? templateName.trim() || null : null,
      template_slots: channel === "whatsapp" ? buildSlots() : undefined,
      template_header:
        channel === "whatsapp" &&
        templateNeedsHeaderDocument(templateMeta, templateName)
          ? buildTemplateHeaderPayload(
              headerDocument,
              templateSupportsHeaderFilename(templateMeta, templateName)
                ? headerDocumentFilename
                : undefined
            )
          : undefined,
      email_subject: channel === "email" ? emailSubject.trim() || null : null,
      email_body: channel === "email" && emailMode === "plain" ? emailBody.trim() || null : null,
      email_html: channel === "email" && emailMode === "html" ? emailHtml.trim() || null : null,
      is_active: true,
    };
    const persistedEventCode =
      isEdit && bindingEventCode.trim()
        ? bindingEventCode.trim()
        : selectedEvent.code;
    const body: WizardBindingPayload = {
      event_code: persistedEventCode,
      recipient_type: recipientType,
      engagement_type_id: engagementTypeId > 0 ? engagementTypeId : null,
      service,
    };
    if (recipientType === "custom") {
      body.recipient_config = {
        phones: customPhones.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean),
        emails: customEmails.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean),
      };
    }
    if (recipientType === "payload" && selectedPayloadField) {
      body.recipient_config = {
        payload_path: selectedPayloadField.path,
        value_type: selectedPayloadField.value_type,
      };
    }
    if (
      selectedEvent.code === "payments.completed" &&
      mode === "global" &&
      emitWhenMode === "conditional"
    ) {
      body.emit_condition = {
        path: "payment.discount_code",
        op: emitConditionOp,
        ...((emitConditionOp === "equals" || emitConditionOp === "one_of") && emitConditionValue.trim()
          ? { value: emitConditionValue.trim() }
          : {}),
      };
    }
    return body;
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      if (serviceMode === "reuse" && editingServiceId == null) {
        throw new Error("Select an existing notification service to reuse.");
      }
      if (channel === "whatsapp" && templateMeta && templateMeta.status !== "APPROVED") {
        throw new Error("WhatsApp template must be APPROVED before saving.");
      }
      if (
        channel === "whatsapp" &&
        templateNeedsHeaderDocument(templateMeta, templateName) &&
        !headerDocument.trim()
      ) {
        throw new Error("This template requires a header document URL or variable.");
      }
      if (recipientType === "payload" && mode === "global" && !selectedPayloadField) {
        throw new Error("Select a payload contact field for this channel.");
      }
      if (
        selectedEvent?.code === "payments.completed" &&
        mode === "global" &&
        emitWhenMode === "conditional" &&
        (emitConditionOp === "equals" || emitConditionOp === "one_of") &&
        !emitConditionValue.trim()
      ) {
        throw new Error("Enter a discount code for the selected condition.");
      }
      const payload = buildPayload();
      if (mode === "engagement") {
        if (!recipientType.trim()) {
          throw new Error("Select a recipient for this notification.");
        }
        if (!(engagementId > 0)) {
          // Nothing reads a draft for an engagement that doesn't exist yet; saving it here was
          // silently discarded. Engagement notifications are seeded on create and edited after.
          throw new Error(
            "Save the engagement first, then configure its notifications from the engagement page."
          );
        }
        await engagementNotificationsApi.saveWizard(engagementId, {
          ...payload,
          engagement_type_id: null,
          engagement_binding_id: engagementBindingId ?? null,
        });
        navigate(returnTo);
        return;
      }
      if (isEdit && bindingId) {
        await notificationBindingsApi.updateWizard(Number(bindingId), payload);
      } else {
        await notificationBindingsApi.createWizard(payload);
      }
      const eventBackCode =
        (isEdit && bindingEventCode.trim()) || presetEventCode.trim() || "";
      const back =
        eventBackCode && mode === "global"
          ? `/notifications/notifications/events/${encodeURIComponent(eventBackCode)}`
          : "/notifications/notifications";
      navigate(back);
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setSaving(false);
    }
  };


  if (loading) {
    return (
      <div className="p-6 flex justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 w-full max-w-7xl mx-auto">
      <Link
        to={returnTo}
        className="inline-flex items-center gap-2 text-sm text-zinc-600 hover:text-zinc-900 mb-4"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </Link>

      <div className="bg-white rounded-xl border border-zinc-200 p-4 sm:p-6 lg:p-8">
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <header>
            <h1 className="text-xl font-semibold text-zinc-900">
              {isEdit ? "Change automatic message" : "Set up an automatic message"}
            </h1>
            <p className="mt-1 text-sm text-zinc-500">Step {step} of 3</p>
            <ol className="mt-2 flex flex-wrap items-center gap-1.5 text-xs" aria-label="Steps">
              {(["When", "Who gets it", "What it says"] as const).map((label, i) => (
                <li key={label} className="flex items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${
                      step === i + 1
                        ? "bg-zinc-900 text-white"
                        : step > i + 1
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-zinc-100 text-zinc-500"
                    }`}
                  >
                    {i + 1}. {label}
                  </span>
                  {i < 2 ? <span className="text-zinc-300">›</span> : null}
                </li>
              ))}
            </ol>
            {mode === "engagement" ? (
              <p className="mt-2 text-xs text-zinc-500">Applies only to this engagement.</p>
            ) : (
              <p className="mt-2 text-xs text-zinc-500">
                Applies to engagements created from now on. Existing engagements keep their own messages.
              </p>
            )}
          </header>
          {selectedEvent && step > 1 ? (
            <span className="inline-flex max-w-md items-center rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs text-zinc-700">
              <span className="font-medium truncate">{selectedEvent.name}</span>
              <span className="mx-1.5 text-zinc-400">·</span>
              <span className="font-mono truncate text-zinc-500">
                {bindingEventCode.trim() || selectedEvent.code}
              </span>
            </span>
          ) : null}
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm" role="alert">
            {error}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div className="relative max-w-2xl">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
              <input
                type="search"
                value={eventSearch}
                onChange={(e) => setEventSearch(e.target.value)}
                placeholder="When should the message go out? e.g. “booked”, “report”, “reminder”"
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3 max-h-[min(32rem,70vh)] overflow-y-auto pr-1">
              {filteredEvents.map((ev) => {
                const selected = selectedEvent?.code === ev.code;
                return (
                  <button
                    key={ev.code}
                    type="button"
                    onClick={() => pickEvent(ev)}
                    className={selectableRowClass(selected)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 text-left">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-zinc-900">{ev.name}</span>
                          {ev.status && ev.status !== "current" ? (
                            <span
                              className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-amber-800"
                              title="The system does not trigger this event yet, so a rule on it will not send anything for now."
                            >
                              Not live yet
                            </span>
                          ) : null}
                        </div>
                        {ev.trigger_notes ? (
                          <p className="text-xs text-zinc-500 mt-2 line-clamp-2">{ev.trigger_notes}</p>
                        ) : null}
                      </div>
                      {selected ? <Check className="w-5 h-5 text-zinc-900 shrink-0" aria-hidden /> : null}
                    </div>
                  </button>
                );
              })}
            </div>
            {filteredEvents.length === 0 ? (
              <p className="text-sm text-zinc-500 py-8 text-center">No events match your search.</p>
            ) : null}
          </div>
        )}

        {step === 2 && selectedEvent && (
          <div className="space-y-5">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {recipientOptions.map((rt) => {
                  const hint = recipientPayloadHint(rt, selectedEvent);
                  const selected =
                    normalizeRecipientTypeForWizard(recipientType) ===
                    normalizeRecipientTypeForWizard(rt);
                  return (
                    <button
                      key={rt}
                      type="button"
                      onClick={() => setRecipientType(rt)}
                      className={selectableRowClass(selected)}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-left min-w-0">
                          <p className="text-sm font-medium text-zinc-900">
                            {RECIPIENT_LABELS[rt] ?? rt}
                          </p>
                          {hint ? (
                            <p className="text-xs text-zinc-500 mt-1 font-mono leading-snug">{hint}</p>
                          ) : null}
                        </div>
                        {selected ? <Check className="w-4 h-4 text-zinc-900 shrink-0 mt-0.5" /> : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            {recipientType === "custom" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm text-zinc-800">
                  Phone numbers (one per line)
                  <textarea
                    value={customPhones}
                    onChange={(e) => setCustomPhones(e.target.value)}
                    className="mt-1 w-full border border-zinc-300 rounded-lg p-2 text-sm min-h-[80px] focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </label>
                <label className="block text-sm text-zinc-800">
                  Email addresses (one per line)
                  <textarea
                    value={customEmails}
                    onChange={(e) => setCustomEmails(e.target.value)}
                    className="mt-1 w-full border border-zinc-300 rounded-lg p-2 text-sm min-h-[80px] focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </label>
              </div>
            )}
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-4 py-2 border border-zinc-300 rounded-lg text-sm hover:bg-zinc-50"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                disabled={!recipientType}
                className="px-4 py-2 bg-zinc-900 text-white rounded-lg text-sm disabled:opacity-50"
              >
                Continue
              </button>
            </div>
          </div>
        )}

        {step === 3 && !selectedEvent && (
          <p className="text-sm text-zinc-600">
            This binding’s event could not be matched to the catalog. Use Back and pick the event again,
            or contact engineering if the event code in the database is wrong.
          </p>
        )}

        {step === 3 && selectedEvent && (
          <div className="space-y-5">
            {recipientType === "payload" ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4 space-y-3">
                <div>
                  <p className="text-sm font-medium text-zinc-900">Payload contact field</p>
                  <p className="text-xs text-zinc-600 mt-1">
                    {channel === "whatsapp"
                      ? "Choose a phone field from the API emit context."
                      : "Choose an email field from the API emit context."}
                    {selectedPayloadField?.cardinality === "array"
                      ? " One message is sent per entry (e.g. each member)."
                      : null}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1">
                    If the field is missing at runtime, delivery is skipped silently.
                  </p>
                </div>
                <label className="block text-sm text-zinc-800 max-w-xl">
                  Contact path
                  <select
                    value={payloadPath}
                    onChange={(e) => setPayloadPath(e.target.value)}
                    className="mt-1 w-full border border-zinc-300 rounded-lg p-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  >
                    <option value="">Select field…</option>
                    {payloadFieldOptions.map((field) => (
                      <option key={field.path} value={field.path}>
                        {field.group}: {field.label} ({field.path})
                        {field.cardinality === "array" ? " ×N" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                {selectedPayloadField?.description ? (
                  <p className="text-xs text-zinc-600">{selectedPayloadField.description}</p>
                ) : null}
              </div>
            ) : null}
            {selectedEvent.code === "payments.completed" && mode === "global" ? (
              <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-4 space-y-3 max-w-xl">
                <div>
                  <p className="text-sm font-medium text-zinc-900">When to send</p>
                  <p className="text-xs text-zinc-600 mt-1">
                    Optional. Use separate bindings for each discount code or template. If no discount
                    should trigger a message, do not create an unconditional binding.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setEmitWhenMode("always")}
                    className={filterChipClass(emitWhenMode === "always")}
                  >
                    Always
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmitWhenMode("conditional")}
                    className={filterChipClass(emitWhenMode === "conditional")}
                  >
                    Only when discount code…
                  </button>
                </div>
                {emitWhenMode === "conditional" ? (
                  <div className="space-y-3">
                    <label className="block text-sm text-zinc-800">
                      Condition
                      <select
                        value={emitConditionOp}
                        onChange={(e) => setEmitConditionOp(e.target.value as EmitConditionOp)}
                        className="mt-1 w-full border border-zinc-300 rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                      >
                        <option value="equals">Equals specific code</option>
                        <option value="one_of">Is one of (comma-separated)</option>
                        <option value="is_empty">No discount applied</option>
                        <option value="is_not_empty">Any discount applied</option>
                      </select>
                    </label>
                    {emitConditionOp === "equals" || emitConditionOp === "one_of" ? (
                      <label className="block text-sm text-zinc-800">
                        {emitConditionOp === "equals" ? "Discount code" : "Discount codes"}
                        <input
                          type="text"
                          value={emitConditionValue}
                          onChange={(e) => setEmitConditionValue(e.target.value)}
                          placeholder={emitConditionOp === "equals" ? "e.g. CAMP50" : "e.g. VIP, STAFF"}
                          className="mt-1 w-full border border-zinc-300 rounded-lg p-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
                        />
                      </label>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
            <div>
              <p className="text-sm font-medium text-zinc-900">Which message should go out?</p>
              <p className="text-xs text-zinc-500 mt-0.5">
                A template is the wording of the message. Saved templates can be shared by many rules.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 max-w-3xl">
              <button
                type="button"
                onClick={() => {
                  setServiceMode("reuse");
                  setTemplateLocked(true);
                }}
                className={selectableRowClass(serviceMode === "reuse")}
              >
                <span className="flex items-start gap-3">
                  <Library className="w-5 h-5 mt-0.5 shrink-0 text-zinc-500" aria-hidden />
                  <span>
                    <span className="block text-sm font-medium text-zinc-900">Use an existing template</span>
                    <span className="block text-xs text-zinc-500 mt-0.5">
                      Pick a saved message. Best when the wording already fits.
                    </span>
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setServiceMode("create");
                  resetCreateServiceForm();
                  setTemplateLocked(false);
                }}
                className={selectableRowClass(serviceMode === "create")}
              >
                <span className="flex items-start gap-3">
                  <FilePlus2 className="w-5 h-5 mt-0.5 shrink-0 text-zinc-500" aria-hidden />
                  <span>
                    <span className="block text-sm font-medium text-zinc-900">Write a new template</span>
                    <span className="block text-xs text-zinc-500 mt-0.5">
                      Start fresh. Only this rule will use it.
                    </span>
                  </span>
                </span>
              </button>
            </div>

            {serviceMode === "reuse" ? (
              <div className="space-y-3">
                <div className="relative max-w-xl">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
                  <input
                    type="search"
                    value={serviceSearch}
                    onChange={(e) => setServiceSearch(e.target.value)}
                    placeholder="Search templates…"
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </div>
                {filteredServices.length === 0 ? (
                  <p className="text-sm text-zinc-500">
                    No saved templates match. Try another word, or choose “Write a new template”.
                  </p>
                ) : null}
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 max-h-64 overflow-y-auto">
                  {filteredServices.map((svc) => {
                    const selected = editingServiceId === svc.notification_service_id;
                    return (
                      <button
                        key={svc.notification_service_id}
                        type="button"
                        onClick={() => selectServiceForReuse(svc)}
                        className={selectableRowClass(selected)}
                      >
                        <div className="flex items-start justify-between gap-2 text-left w-full">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-zinc-900">{svc.display_name}</p>
                            <p className="text-xs font-mono text-zinc-500 mt-0.5 truncate">{svc.service_key}</p>
                            <p className="text-xs text-zinc-500 mt-1 inline-flex items-center gap-1">
                              {svc.channel === "email" ? (
                                <Mail className="w-3 h-3" aria-hidden />
                              ) : (
                                <MessageCircle className="w-3 h-3" aria-hidden />
                              )}
                              {svc.channel === "email" ? "Email" : "WhatsApp"}
                              {!svc.is_active ? <span className="ml-1 text-amber-700">· paused</span> : null}
                            </p>
                          </div>
                          {selected ? <Check className="w-4 h-4 shrink-0 text-zinc-900" /> : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
                {editingServiceId == null ? (
                  <p className="text-xs text-zinc-500">Pick the template to send.</p>
                ) : templateLocked ? null : (
                  <Callout tone="warning" title="You are changing this template everywhere">
                    Other rules and engagements that use it will send the new wording too. Want a change only
                    here?{" "}
                    <button type="button" onClick={copySelectedTemplate} className="underline font-medium">
                      Make a copy instead
                    </button>
                    .
                  </Callout>
                )}
              </div>
            ) : null}

            {(serviceMode === "create" || editingServiceId != null) && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-6 items-start">
                {serviceMode === "reuse" && editingServiceId != null && templateLocked ? (
                  <div className="space-y-4 min-w-0" data-testid="wizard-template-locked">
                    <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3">
                      <div className="flex items-center gap-2 text-xs text-zinc-500">
                        <Lock className="w-3.5 h-3.5" aria-hidden /> Saved template · used as it is
                      </div>
                      <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-2 text-sm">
                        <dt className="text-zinc-500">Name</dt>
                        <dd className="text-zinc-900 font-medium">{displayName || "—"}</dd>
                        <dt className="text-zinc-500">Sent by</dt>
                        <dd className="text-zinc-900">{channel === "email" ? "Email" : "WhatsApp"}</dd>
                        {channel === "whatsapp" ? (
                          <>
                            <dt className="text-zinc-500">WhatsApp template</dt>
                            <dd className="text-zinc-900 font-mono text-xs pt-0.5">{templateName || "—"}</dd>
                            {slotValues.length > 0 ? (
                              <>
                                <dt className="text-zinc-500">Fills in</dt>
                                <dd className="text-zinc-700 text-xs space-y-0.5">
                                  {slotValues.map((v, i) => (
                                    <div key={i}>
                                      <span className="text-zinc-400">{i + 1}.</span>{" "}
                                      <span className="font-mono">{v || "—"}</span>
                                    </div>
                                  ))}
                                </dd>
                              </>
                            ) : null}
                          </>
                        ) : (
                          <>
                            <dt className="text-zinc-500">Subject</dt>
                            <dd className="text-zinc-900">{emailSubject || "—"}</dd>
                          </>
                        )}
                      </dl>
                      {templateMeta && channel === "whatsapp" ? <WhatsappTemplateMetaStatus meta={templateMeta} /> : null}
                    </div>
                    <div className="space-y-2">
                      <p className="text-xs text-zinc-500">Need different wording?</p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={copySelectedTemplate}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-300 text-sm hover:bg-zinc-50"
                        >
                          <Copy className="w-4 h-4" aria-hidden /> Make a copy to change
                        </button>
                        <button
                          type="button"
                          onClick={() => setTemplateLocked(false)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 text-amber-900 text-sm hover:bg-amber-50"
                        >
                          <Pencil className="w-4 h-4" aria-hidden /> Change it everywhere
                        </button>
                      </div>
                      <p className="text-xs text-zinc-500">
                        A copy only affects this rule. “Change it everywhere” also updates every other rule using
                        this template.
                      </p>
                    </div>
                  </div>
                ) : (
                <div className="space-y-4 min-w-0">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setChannel("whatsapp")}
                      className={filterChipClass(channel === "whatsapp")}
                    >
                      WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => setChannel("email")}
                      className={filterChipClass(channel === "email")}
                    >
                      Email
                    </button>
                  </div>

                  <label className="block text-sm text-zinc-800">
                    Display name
                    <span className="block text-xs text-zinc-500 font-normal">Only your team sees this name.</span>
                    <input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="mt-1 w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </label>

                  {channel === "whatsapp" && (
                    <>
                      <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
                        <label className="flex-1 text-sm text-zinc-800">
                          Template name
                          <input
                            value={templateName}
                            onChange={(e) => setTemplateName(e.target.value)}
                            className="mt-1 w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={lookupTemplate}
                          disabled={templateLookupLoading}
                          className="px-3 py-2 border border-zinc-300 rounded-lg text-sm shrink-0 hover:bg-zinc-50"
                        >
                          {templateLookupLoading ? "Looking up…" : "Look up"}
                        </button>
                      </div>
                      {templateMeta && <WhatsappTemplateMetaStatus meta={templateMeta} />}
                      <details open className="group space-y-1.5">
                        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-zinc-800">
                          Variables
                          <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
                        </summary>
                        <TemplateVariablePills
                          fields={headerInsertFields}
                          legend=""
                          hint={templateVariableHint}
                          fieldMeta={variableFieldMeta}
                          onInsert={handleTemplateVariableInsert}
                        />
                      </details>
                      {showHeaderAttachment && !templateMeta?.found && templateName.trim() && (
                        <p className="text-xs text-amber-800">
                          This template name uses a document/image header — use Look up to confirm with Meta, then
                          fill the amber attachment box below the status card.
                        </p>
                      )}
                      {showHeaderAttachment && (
                        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/80 p-3">
                          <p className="text-sm font-medium text-zinc-900">Header attachment (PDF / image)</p>
                          <p className="text-xs text-zinc-600">
                            Required for this Meta template. Paste a public HTTPS link or use{" "}
                            {"{{variable}}"} (not one of the numbered body slots below).
                          </p>
                          <input
                            {...fieldInputProps("wa-header-doc")}
                            value={headerDocument}
                            onChange={(e) => setHeaderDocument(e.target.value)}
                            aria-label="Header PDF or image URL"
                            placeholder="https://…/guidelines.pdf or {{gift.gift_card_url}}"
                            className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm"
                          />
                          {showHeaderFilename && (
                            <div className="space-y-1 pt-1">
                              <p className="text-xs text-zinc-600">
                                Document filename (camp15 only) — literal name or {"{{variable}}"} sent to WhatsApp
                                with the header link.
                              </p>
                              <input
                                {...fieldInputProps("wa-header-filename")}
                                value={headerDocumentFilename}
                                onChange={(e) => setHeaderDocumentFilename(e.target.value)}
                                aria-label="Header document filename"
                                placeholder="document.pdf or {{report.filename}}"
                                className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm"
                              />
                            </div>
                          )}
                        </div>
                      )}
                      {slotValues.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs text-zinc-500">
                            Template variables (use {"{{field}}"} or literal text)
                          </p>
                          {slotValues.map((val, i) => (
                            <div key={i} className="flex gap-2">
                              <span className="text-xs text-zinc-500 w-8 pt-2">{i + 1}</span>
                              <input
                                {...fieldInputProps(`wa-slot-${i}`)}
                                value={val}
                                onChange={(e) => {
                                  const next = [...slotValues];
                                  next[i] = e.target.value;
                                  setSlotValues(next);
                                }}
                                className="flex-1 border border-zinc-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}

                  {channel === "email" && (
                    <div className="space-y-3">
                      <details open className="group space-y-1.5">
                        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-zinc-800">
                          Variables
                          <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180" />
                        </summary>
                        <TemplateVariablePills
                          fields={variableFields}
                          legend=""
                          hint={templateVariableHint}
                          fieldMeta={variableFieldMeta}
                          onInsert={handleTemplateVariableInsert}
                        />
                      </details>
                      <label className="block text-sm text-zinc-800">
                        Subject
                        <input
                          {...fieldInputProps("email-subject")}
                          value={emailSubject}
                          onChange={(e) => setEmailSubject(e.target.value)}
                          className="mt-1 w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                        />
                      </label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setEmailMode("plain")}
                          className={filterChipClass(emailMode === "plain")}
                        >
                          Plain text
                        </button>
                        <button
                          type="button"
                          onClick={() => setEmailMode("html")}
                          className={filterChipClass(emailMode === "html")}
                        >
                          HTML
                        </button>
                      </div>
                      <textarea
                        {...fieldInputProps("email-body")}
                        value={emailMode === "html" ? emailHtml : emailBody}
                        onChange={(e) =>
                          emailMode === "html" ? setEmailHtml(e.target.value) : setEmailBody(e.target.value)
                        }
                        className="w-full border border-zinc-300 rounded-lg p-3 text-sm min-h-[160px] font-mono focus:outline-none focus:ring-2 focus:ring-zinc-900"
                      />
                    </div>
                  )}
                </div>
                )}

                <div className="lg:sticky lg:top-4 min-w-0">
                  {channel === "whatsapp" ? (
                    <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3">
                      <div className="flex items-center gap-2">
                        <Eye className="w-4 h-4 text-zinc-500" aria-hidden />
                        <h3 className="text-sm font-semibold text-zinc-900">Message Preview</h3>
                      </div>
                      {whatsappPreviewText ? (
                        <WhatsappTemplateMessagePreview
                          bodyText={whatsappPreviewText}
                          headerFormat={templateMeta?.header_format}
                          headerUrl={whatsappPreviewHeaderUrl}
                          headerLabel={whatsappPreviewHeaderLabel}
                          className="max-w-none"
                          showCaption={false}
                        />
                      ) : (
                        <p className="text-sm text-zinc-500">
                          {templateName.trim()
                            ? templateLookupLoading
                              ? "Loading preview…"
                              : "Look up the template to see a message preview."
                            : "Enter a template name and look it up to preview."}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Mail className="w-4 h-4 text-zinc-500" aria-hidden />
                          <h3 className="text-sm font-semibold text-zinc-900">Email Preview</h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewOpen(true)}
                          className="inline-flex items-center gap-1 text-xs text-zinc-600 hover:text-zinc-900"
                          aria-label="Expand email preview"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                          Expand
                        </button>
                      </div>
                      <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-800">
                        <span className="text-zinc-500">Subject:</span>{" "}
                        {emailSubject.trim() || "(no subject)"}
                      </div>
                      <div className="rounded-lg border border-zinc-200 p-3 min-h-[180px] max-h-[28rem] overflow-y-auto">
                        {emailMode === "html" ? (
                          <div
                            className="prose prose-sm max-w-none text-zinc-900"
                            dangerouslySetInnerHTML={{
                              __html: emailHtml.trim() || "<p>(empty)</p>",
                            }}
                          />
                        ) : (
                          <pre className="whitespace-pre-wrap text-sm text-zinc-900 font-sans">
                            {emailBody.trim() || "(empty)"}
                          </pre>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-4 py-2 border border-zinc-300 rounded-lg text-sm hover:bg-zinc-50"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 bg-zinc-900 text-white rounded-lg text-sm disabled:opacity-50"
              >
                {saving
                  ? "Saving…"
                  : serviceMode === "reuse" && editingServiceId != null && !templateLocked
                    ? "Save (updates the template everywhere)"
                    : "Save notification"}
              </button>
            </div>
          </div>
        )}
      </div>

      <Modal open={previewOpen} onClose={() => setPreviewOpen(false)} title="Email preview">
        <div className="prose prose-sm max-w-none">
          <p className="font-medium">{emailSubject || "(no subject)"}</p>
          {emailMode === "html" ? (
            <div dangerouslySetInnerHTML={{ __html: emailHtml || "<p>(empty)</p>" }} />
          ) : (
            <pre className="whitespace-pre-wrap text-sm">{emailBody || "(empty)"}</pre>
          )}
        </div>
      </Modal>
    </div>
  );
}


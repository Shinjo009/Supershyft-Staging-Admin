import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Building2, CalendarDays, Check, ChevronDown, Info, Loader2, Sparkles } from "lucide-react";
import {
  engagementsApi,
  getApiError,
  organizationsApi,
  type CampListItem,
  type EngagementCreate,
  type EngagementListItem,
  type EngagementTypeItem,
  type OrganizationListItem,
} from "../../lib/api";
import { fetchAllPages } from "../../lib/fetchAllPages";
import { usePageHeader } from "../../layouts/PageHeaderActions";
import { Callout, FieldLabel, toast } from "../../shared/ui/feedback";
import { EntityLink, entityPath } from "../../shared/ui/links";
import { buildDefaultEngagementCreate } from "./engagementFormData";
import { buildEngagementCreatePayload } from "./engagementFormSubmit";
import { getTypeConfig, getTypeHint } from "./engagementTypeConfig";
import { computeCampNo } from "./campNo";
import { pickCampReportCandidates } from "./campReportCandidates";
import { formatEngagementStatusLabel } from "./engagementViewShared";

const inputClass =
  "w-full px-3 py-2 rounded-lg border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 bg-white";

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDay(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function monthLabel(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
}

/** Mirror of the wizard's type switch: only keep fields this type uses. */
function applyTypeDefaults(data: EngagementCreate, type: EngagementTypeItem | undefined): EngagementCreate {
  const c = getTypeConfig(type?.code ?? null);
  return {
    ...data,
    engagement_type: type?.id ?? 0,
    assessment_package_id: c.needsAssessment ? data.assessment_package_id : undefined,
    diagnostic_package_id: undefined,
    diagnostic_package_id_male: undefined,
    diagnostic_package_id_female: undefined,
    consultations: undefined,
    consultation_mode: c.needsConsultation ? (data.consultation_mode ?? "offline") : undefined,
    blood_collection_type: undefined,
    external_camp_id: undefined,
    healthians_zone_id: undefined,
    metsights_engagement_id: c.needsMetsights ? data.metsights_engagement_id : undefined,
    create_profile_on_metsights: false,
    enroll_for_fitprint_full: false,
    load_prev_assessment_questionnaires: false,
  };
}

/**
 * New engagement, one screen. Asks only what is needed to create it, warns about nearby camps of the
 * same organisation, then hands over to the step-by-step setup.
 */
export function EngagementCreatePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const preset = useMemo(
    () => (location.state as { createPreset?: Partial<EngagementCreate> | null } | null)?.createPreset ?? null,
    // Read once: later state-carrying navigations must not reset the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [types, setTypes] = useState<EngagementTypeItem[]>([]);
  const [organizations, setOrganizations] = useState<OrganizationListItem[]>([]);
  const [base, setBase] = useState<EngagementCreate | null>(null);

  const [typeId, setTypeId] = useState<number>(Number(preset?.engagement_type) || 0);
  const [orgId, setOrgId] = useState<number>(preset?.organization_id ?? 0);
  const [orgSearch, setOrgSearch] = useState("");
  const [name, setName] = useState(preset?.engagement_name ?? "");
  const [nameTouched, setNameTouched] = useState(Boolean(preset?.engagement_name));
  const [code, setCode] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [orgCamps, setOrgCamps] = useState<CampListItem[] | null>(null);
  const [orgRecent, setOrgRecent] = useState<EngagementListItem[] | null>(null);

  const headerConfig = useMemo(
    () => ({
      title: "New engagement",
      subtitle: "Takes a minute. You can change all of it later.",
      backTo: "/engagements",
    }),
    [],
  );
  usePageHeader(headerConfig);

  useEffect(() => {
    let cancelled = false;
    engagementsApi
      .formBootstrapCached()
      .then((res) => {
        if (cancelled) return;
        const b = res.data.data;
        setTypes((b.engagement_types ?? []).filter((t) => t.is_active));
        setOrganizations(b.organizations ?? []);
        const defaults = buildDefaultEngagementCreate(preset ?? undefined, {
          organizations: b.organizations,
          assessment_packages: b.assessment_packages,
        });
        setBase(defaults);
        setStartDate(defaults.start_date);
        setEndDate(defaults.end_date);
      })
      .catch((err) => !cancelled && setError(getApiError(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [preset]);

  const selectedType = types.find((t) => t.id === typeId);
  const selectedOrg = organizations.find((o) => o.organization_id === orgId);

  // Suggest a name until the user types their own.
  const suggestedName = useMemo(() => {
    const parts = [selectedOrg?.name, selectedType?.display_name, startDate ? monthLabel(startDate) : ""];
    return parts.filter(Boolean).join(" · ");
  }, [selectedOrg, selectedType, startDate]);
  const effectiveName = nameTouched ? name : suggestedName;

  // Load what we know about this organisation: its camps and latest engagements.
  useEffect(() => {
    if (!orgId) {
      setOrgCamps(null);
      setOrgRecent(null);
      return;
    }
    let cancelled = false;
    setOrgCamps(null);
    setOrgRecent(null);
    fetchAllPages((page, limit) =>
      organizationsApi
        .listCampsByOrganization(orgId, { page, limit, initialized_only: false })
        .then((r) => ({ data: r.data })),
    )
      .then((rows) => !cancelled && setOrgCamps(rows))
      .catch(() => !cancelled && setOrgCamps([]));
    engagementsApi
      .list({ org_id: orgId, page: 1, limit: 5, sort_by: "start_date", sort_dir: "desc" })
      .then((r) => !cancelled && setOrgRecent(r.data.data ?? []))
      .catch(() => !cancelled && setOrgRecent([]));
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  const campInsight = useMemo(() => {
    if (!orgId || !startDate || !orgCamps) return null;
    const ownCampNo = computeCampNo(orgId, startDate);
    const sameDay = orgCamps.find((c) => c.camp_no === ownCampNo) ?? null;
    const nearby = pickCampReportCandidates(orgCamps, ownCampNo, startDate).filter((c) => c.near);
    return { sameDay, nearby };
  }, [orgId, startDate, orgCamps]);

  const filteredOrgs = useMemo(() => {
    const q = orgSearch.trim().toLowerCase();
    const list = q ? organizations.filter((o) => (o.name ?? "").toLowerCase().includes(q)) : organizations;
    return list.slice(0, 200);
  }, [organizations, orgSearch]);

  const problems: string[] = [];
  if (!typeId) problems.push("Pick the kind of engagement.");
  if (!orgId) problems.push("Pick the organisation.");
  if (!startDate || !endDate) problems.push("Add the dates.");
  else if (endDate < startDate) problems.push("The end date is before the start date.");

  const submit = async () => {
    if (!base || problems.length > 0) return;
    setSaving(true);
    setError(null);
    try {
      const data = applyTypeDefaults(
        {
          ...base,
          organization_id: orgId,
          engagement_name: effectiveName.trim(),
          engagement_code: code.trim(),
          start_date: startDate,
          end_date: endDate,
        },
        selectedType,
      );
      const res = await engagementsApi.create(buildEngagementCreatePayload(data));
      const created = res.data.data as { engagement_id: number; engagement_code?: string };
      let createdCode = (created.engagement_code ?? "").trim();
      if (!createdCode && created.engagement_id) {
        const fresh = await engagementsApi.get(created.engagement_id).catch(() => null);
        createdCode = String(fresh?.data.data.engagement_code ?? "").trim();
      }
      if (!createdCode) {
        navigate("/engagements");
        return;
      }
      toast.success({
        title: `Engagement ${createdCode} created`,
        description: "Next: the venue, tests and camp days. Everything saves as you go.",
        actions: [{ label: "Open overview instead", to: entityPath.engagement(createdCode) }],
      });
      navigate(`/engagements/${encodeURIComponent(createdCode)}/edit?step=location`);
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 flex justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  const typeCfg = getTypeConfig(selectedType?.code ?? null);

  return (
    <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-[1fr_20rem] gap-6 items-start">
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        data-testid="engagement-create-form"
      >
        {error ? <Callout tone="danger">{error}</Callout> : null}

        {/* 1. Type */}
        <section className="bg-white border border-zinc-200 rounded-xl p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-semibold text-zinc-900">1. What kind of engagement?</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {types.map((t) => {
              const active = t.id === typeId;
              const hint = getTypeHint(t.code);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTypeId(t.id)}
                  aria-pressed={active}
                  className={`text-left rounded-lg border px-3 py-2.5 transition-colors ${
                    active ? "border-zinc-900 bg-zinc-50 shadow-sm" : "border-zinc-200 hover:border-zinc-400"
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-zinc-900">{t.display_name}</span>
                    {active ? <Check className="w-4 h-4 text-zinc-900" /> : null}
                  </span>
                  {hint ? <span className="block text-xs text-zinc-500 mt-0.5">{hint}</span> : null}
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Organisation */}
        <section className="bg-white border border-zinc-200 rounded-xl p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-semibold text-zinc-900">2. Which company is it for?</h2>
          {selectedOrg ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-zinc-900 bg-zinc-50 px-3 py-2">
              <span className="inline-flex items-center gap-2 text-sm font-medium text-zinc-900">
                <Building2 className="w-4 h-4 text-zinc-500" /> {selectedOrg.name}
              </span>
              <button type="button" onClick={() => setOrgId(0)} className="text-xs text-zinc-600 hover:text-zinc-900 underline">
                Change
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <input
                type="search"
                value={orgSearch}
                onChange={(e) => setOrgSearch(e.target.value)}
                placeholder="Search companies…"
                aria-label="Search organisations"
                className={inputClass}
              />
              <div className="max-h-56 overflow-y-auto rounded-lg border border-zinc-200 divide-y divide-zinc-100">
                {filteredOrgs.length === 0 ? (
                  <p className="px-3 py-3 text-sm text-zinc-500">No company matches. Add it under Organisations first.</p>
                ) : (
                  filteredOrgs.map((o) => (
                    <button
                      key={o.organization_id}
                      type="button"
                      onClick={() => setOrgId(o.organization_id)}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-zinc-50"
                    >
                      {o.name ?? `#${o.organization_id}`}
                    </button>
                  ))
                )}
              </div>
              <p className="text-xs text-zinc-500">
                Individual (B2C) bookings are created by people themselves on the website or app.
              </p>
            </div>
          )}
        </section>

        {/* 3. Dates + name */}
        <section className="bg-white border border-zinc-200 rounded-xl p-4 sm:p-5 space-y-4">
          <h2 className="text-sm font-semibold text-zinc-900">3. When, and what should we call it?</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="create-start" required help="Engagements of the same company that start on the same day form one camp.">
                Start date
              </FieldLabel>
              <input
                id="create-start"
                type="date"
                value={startDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setStartDate(next);
                  if (!endDate || endDate < next) setEndDate(next);
                }}
                className={inputClass}
                required
              />
            </div>
            <div>
              <FieldLabel htmlFor="create-end" required>
                End date
              </FieldLabel>
              <input
                id="create-end"
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => setEndDate(e.target.value)}
                className={inputClass}
                required
              />
              {startDate ? (
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {[
                    { label: "1 day", days: 0 },
                    { label: "2 days", days: 1 },
                    { label: "1 week", days: 6 },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setEndDate(addDays(startDate, p.days))}
                      className="px-2 py-0.5 rounded-full border border-zinc-300 text-xs text-zinc-600 hover:bg-zinc-50"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="create-name" hint="Shown to your team and in reports.">
                Name
              </FieldLabel>
              <input
                id="create-name"
                type="text"
                value={effectiveName}
                onChange={(e) => {
                  setNameTouched(true);
                  setName(e.target.value);
                }}
                placeholder="e.g. Acme Health Camp · Mar 2026"
                className={inputClass}
              />
            </div>
          </div>
          <div>
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 hover:text-zinc-900"
              aria-expanded={moreOpen}
            >
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${moreOpen ? "rotate-180" : ""}`} />
              More options
            </button>
            {moreOpen ? (
              <div className="mt-2 max-w-sm">
                <FieldLabel htmlFor="create-code" optional help="A short code used in links and the console. Leave empty and we make one.">
                  Engagement code
                </FieldLabel>
                <input
                  id="create-code"
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Auto-generated if left empty"
                  className={inputClass}
                />
              </div>
            ) : null}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-zinc-500">
            {problems.length > 0 ? problems[0] : "Next you'll add the venue, tests and camp days."}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => navigate("/engagements")}
              className="px-4 py-2 rounded-lg border border-zinc-300 text-sm hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || problems.length > 0}
              className="px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-50"
            >
              {saving ? "Creating…" : "Create and continue"}
            </button>
          </div>
        </div>
      </form>

      {/* Smart side panel */}
      <aside className="space-y-4 lg:sticky lg:top-4" aria-label="Suggestions">
        <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3 text-sm">
          <h3 className="flex items-center gap-1.5 font-semibold text-zinc-900">
            <Sparkles className="w-4 h-4 text-amber-500" /> Good to know
          </h3>
          {!orgId ? (
            <p className="text-zinc-500 text-xs">Pick a company to see its camps and past engagements.</p>
          ) : orgCamps == null ? (
            <p className="flex items-center gap-2 text-xs text-zinc-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Checking this company's camps…
            </p>
          ) : (
            <>
              {campInsight?.sameDay ? (
                <Callout tone="info" title="Joins an existing camp">
                  {selectedOrg?.name} already has{" "}
                  <EntityLink to={entityPath.camp(campInsight.sameDay.camp_no)}>{campInsight.sameDay.camp_name}</EntityLink>{" "}
                  starting that day. This engagement becomes part of it
                  {campInsight.sameDay.report_initialized ? " and shares its report." : "."}
                </Callout>
              ) : campInsight && campInsight.nearby.length > 0 ? (
                <Callout tone="tip" title="A camp is close to these dates">
                  <ul className="space-y-1">
                    {campInsight.nearby.slice(0, 3).map((c) => (
                      <li key={c.camp_no}>
                        <EntityLink to={entityPath.camp(c.camp_no)}>{c.camp_name}</EntityLink> ·{" "}
                        {formatDay(c.start_date)} ({c.gapDays} days apart)
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1">
                    If it is the same camp, you can add this engagement to it after creating, so they share one
                    report.
                  </p>
                </Callout>
              ) : (
                <p className="text-xs text-zinc-500 flex items-start gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  No other camps of this company within 2 months. This will be a new camp.
                </p>
              )}
              {orgRecent && orgRecent.length > 0 ? (
                <div>
                  <p className="text-xs font-medium text-zinc-500 mb-1">Recent engagements</p>
                  <ul className="space-y-1">
                    {orgRecent.map((e) => (
                      <li key={e.engagement_id} className="text-xs text-zinc-700">
                        <EntityLink to={e.engagement_code ? entityPath.engagement(e.engagement_code) : null}>
                          {e.engagement_name || e.engagement_code}
                        </EntityLink>{" "}
                        <span className="text-zinc-400">
                          · {formatDay(e.start_date as string | null | undefined)} ·{" "}
                          {formatEngagementStatusLabel(e.status as string | null | undefined)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          )}
        </div>

        <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 space-y-2 text-xs text-zinc-600">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-900">
            <Info className="w-4 h-4 text-zinc-500" /> What happens after you create it
          </h3>
          <ul className="list-disc pl-4 space-y-1">
            <li>The standard camp crew is assigned automatically.</li>
            <li>The recommended WhatsApp and email messages are switched on.</li>
            {typeCfg.needsDiagnostic ? <li>You pick the lab test package and how blood is collected.</li> : null}
            {typeCfg.needsConsultation ? <li>You choose how consultations happen (at the camp or online).</li> : null}
            <li>A checklist on the engagement page shows what is left, like the camp report.</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}

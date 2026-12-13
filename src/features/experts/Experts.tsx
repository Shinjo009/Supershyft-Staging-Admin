import { useCallback, useEffect, useRef, useState } from "react";
import { confirmDialog } from "../../shared/ui/feedback";
import { Loader2, Plus, Search, Trash2 } from "lucide-react";
import { DataTable, type Column } from "../../shared/ui/DataTable";
import { PermissionGate, usePermissions } from "../../contexts/PermissionContext";
import { Modal } from "../../shared/ui/Modal";
import {
  expertsApi,
  expertTypesApi,
  getApiError,
  partnersApi,
  uploadsApi,
  type ExpertConsultationMode,
  type ExpertDetail,
  type ExpertListItem,
  type ExpertPayload,
  type ExpertTag,
  type ExpertTypeItem,
  type PartnerListItem,
} from "../../lib/api";
import { HeaderActionButton, PageHeaderActions } from "../../layouts/PageHeaderActions";

const MODES: ExpertConsultationMode[] = ["offline", "online"];

function formatPartnerLabel(p: PartnerListItem): string {
  const bits = [p.name?.trim() || `Partner #${p.partner_id}`];
  if (p.phone) bits.push(p.phone);
  return bits.join(" · ");
}

function formatAmountPaise(paise: number | null | undefined): string {
  if (paise == null) return "—";
  const rupees = paise / 100;
  return `₹${rupees.toLocaleString("en-IN", { maximumFractionDigits: rupees % 1 === 0 ? 0 : 2 })}`;
}

function formatAvailabilitySummary(
  availability: ExpertListItem["availability"] | undefined | null,
): string {
  if (!availability) return "—";
  const parts: string[] = [];
  if (availability.day_label) parts.push(availability.day_label);
  if (availability.hours_label) parts.push(availability.hours_label);
  return parts.length ? parts.join(" · ") : "—";
}

const emptyPayload = (): ExpertPayload => ({
  partner_id: 0,
  expert_type: "",
  specialization: "",
  profile_photo: "",
  experience_years: undefined,
  qualifications: "",
  about_text: "",
  consultation_modes: [],
  languages: [],
  session_duration_mins: undefined,
  appointment_fee_paise: undefined,
  original_fee_paise: undefined,
  patient_count: 0,
  effective_from: undefined,
  effective_until: undefined,
});

// ─── Expert Types Tab ──────────────────────────────────────────────────────────

function ExpertTypesTab() {
  const { canEditTask } = usePermissions();
  const mayEditExpertTypes = canEditTask("experts", "expert_types");
  const [items, setItems] = useState<ExpertTypeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"add" | "edit">("add");
  const [editItem, setEditItem] = useState<ExpertTypeItem | null>(null);
  const [formTypeKey, setFormTypeKey] = useState("");
  const [formType, setFormType] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const fetchList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await expertTypesApi.list();
      setItems(res.data.data);
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const openAdd = () => {
    setEditItem(null);
    setFormTypeKey("");
    setFormType("");
    setModalMode("add");
    setModalOpen(true);
    setError(null);
  };

  const openEdit = (item: ExpertTypeItem) => {
    setEditItem(item);
    setFormTypeKey(item.type_key);
    setFormType(item.type);
    setModalMode("edit");
    setModalOpen(true);
    setError(null);
  };

  const handleSubmit = async () => {
    if (!formTypeKey.trim() || !formType.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      if (modalMode === "add") {
        await expertTypesApi.create({ type_key: formTypeKey.trim().toLowerCase(), type: formType.trim() });
      } else if (editItem) {
        await expertTypesApi.update(editItem.id, { type_key: formTypeKey.trim().toLowerCase(), type: formType.trim() });
      }
      setModalOpen(false);
      fetchList();
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (item: ExpertTypeItem) => {
    if (!(await confirmDialog({ title: `Delete expert type "${item.type}"?`, tone: "danger" }))) return;
    setError(null);
    try {
      await expertTypesApi.delete(item.id);
      fetchList();
    } catch (err) {
      setError(getApiError(err));
    }
  };

  return (
    <div>
      <PageHeaderActions>
        <PermissionGate category="experts" taskKey="expert_types" action="edit">
          <HeaderActionButton label="Add type" icon={Plus} onClick={openAdd} />
        </PermissionGate>
      </PageHeaderActions>

      {error && <div className="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}

      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
        </div>
      ) : items.length === 0 ? (
        <div className="py-12 text-center text-zinc-500 text-sm">No expert types configured yet.</div>
      ) : (
        <div className="bg-white rounded-xl border border-zinc-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-100 bg-zinc-50/60">
                <th className="px-4 py-3 text-left font-medium text-zinc-600">ID</th>
                <th className="px-4 py-3 text-left font-medium text-zinc-600">Key</th>
                <th className="px-4 py-3 text-left font-medium text-zinc-600">Display Name</th>
                <th className="px-4 py-3 text-right font-medium text-zinc-600">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-b border-zinc-50 hover:bg-zinc-50/50">
                  <td className="px-4 py-3 text-zinc-700">{item.id}</td>
                  <td className="px-4 py-3 text-zinc-700 font-mono text-xs">{item.type_key}</td>
                  <td className="px-4 py-3 text-zinc-900">{item.type}</td>
                  <td className="px-4 py-3 text-right">
                    {mayEditExpertTypes ? <>
                    <button
                      type="button"
                      onClick={() => openEdit(item)}
                      className="px-2 py-1 rounded text-xs text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 mr-1"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      className="px-2 py-1 rounded text-xs text-red-600 hover:text-red-800 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5 inline" />
                    </button>
                    </> : <span className="text-zinc-400">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={modalMode === "add" ? "Add Expert Type" : "Edit Expert Type"}
        maxWidthClassName="max-w-md"
      >
        <div className="space-y-4 text-sm">
          <label className="block">
            <span className="text-zinc-600 text-xs">Type Key *</span>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300"
              value={formTypeKey}
              onChange={(e) => setFormTypeKey(e.target.value)}
              placeholder="e.g. doctor"
            />
            <p className="text-xs text-zinc-400 mt-1">Lowercase slug, used as identifier</p>
          </label>
          <label className="block">
            <span className="text-zinc-600 text-xs">Display Name *</span>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300"
              value={formType}
              onChange={(e) => setFormType(e.target.value)}
              placeholder="e.g. Doctor"
            />
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-zinc-300 text-sm">
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm hover:bg-zinc-800 disabled:opacity-50"
            >
              {submitting ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ─── Experts List Tab ──────────────────────────────────────────────────────────

function ExpertsListTab({
  expertTypes,
  onExpertTypesLoaded,
}: {
  expertTypes: ExpertTypeItem[];
  onExpertTypesLoaded: (types: ExpertTypeItem[]) => void;
}) {
  const { canEditTask } = usePermissions();
  const mayEditExperts = canEditTask("experts", "experts");
  const [data, setData] = useState<ExpertListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(10);
  const [search, setSearch] = useState("");
  const [expertTypeFilter, setExpertTypeFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [sortKey, setSortKey] = useState<string>("expert_id");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"view" | "add" | "edit">("view");
  const [selected, setSelected] = useState<ExpertDetail | null>(null);
  const [formData, setFormData] = useState<ExpertPayload>(emptyPayload());
  const [languagesText, setLanguagesText] = useState("");
  const [modeOffline, setModeOffline] = useState(false);
  const [modeOnline, setModeOnline] = useState(false);
  const [tags, setTags] = useState<ExpertTag[]>([]);
  const [newTagName, setNewTagName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [viewPartner, setViewPartner] = useState<PartnerListItem | null>(null);
  const [expertPartners, setExpertPartners] = useState<PartnerListItem[]>([]);
  const [partnersLoading, setPartnersLoading] = useState(false);
  const [partnerSearch, setPartnerSearch] = useState("");
  const [partnerPickerOpen, setPartnerPickerOpen] = useState(false);
  const [creatingPartner, setCreatingPartner] = useState(false);
  const [newPartnerName, setNewPartnerName] = useState("");
  const [newPartnerPhone, setNewPartnerPhone] = useState("");
  const [newPartnerEmail, setNewPartnerEmail] = useState("");
  const [selectedPartnerLabel, setSelectedPartnerLabel] = useState("");
  const partnerPickerRef = useRef<HTMLDivElement | null>(null);

  const syncModesFromPayload = (modes: ExpertConsultationMode[] | string[] | null | undefined) => {
    const set = new Set((modes ?? []).map((m) => String(m).toLowerCase()));
    setModeOffline(set.has("offline"));
    setModeOnline(
      set.has("online") || set.has("video") || set.has("voice") || set.has("chat"),
    );
  };

  const modesFromCheckboxes = (): ExpertConsultationMode[] | null => {
    const out: ExpertConsultationMode[] = [];
    if (modeOffline) out.push("offline");
    if (modeOnline) out.push("online");
    return out.length ? out : null;
  };

  const parseLanguages = (): string[] | null => {
    const parts = languagesText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return parts.length ? parts : null;
  };

  const fetchList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await expertsApi.list({
        page,
        limit,
        expert_type: expertTypeFilter || undefined,
        status: statusFilter || undefined,
        search: search.trim() || undefined,
        sort_by: sortKey,
        sort_dir: sortDir,
        consultation_mode: "all",
      });
      setData(res.data.data);
      setTotal(res.data.meta.total);
      if (Array.isArray(res.data.meta.expert_types)) {
        onExpertTypesLoaded(res.data.meta.expert_types);
      }
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setLoading(false);
    }
  }, [page, limit, expertTypeFilter, statusFilter, search, sortKey, sortDir, onExpertTypesLoaded]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  useEffect(() => {
    setPage(1);
  }, [search, expertTypeFilter, statusFilter]);

  const searchExpertPartners = useCallback(async (query: string) => {
    setPartnersLoading(true);
    try {
      const res = await partnersApi.list({
        role: "expert",
        status: "active",
        search: query.trim() || undefined,
        limit: 100,
      });
      setExpertPartners(res.data.data);
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setPartnersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!modalOpen || modalMode === "view" || creatingPartner) return;
    const timer = window.setTimeout(() => {
      void searchExpertPartners(partnerSearch);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [modalOpen, modalMode, partnerSearch, creatingPartner, searchExpertPartners]);

  useEffect(() => {
    if (!partnerPickerOpen) return;
    const onDocClick = (event: MouseEvent) => {
      if (!partnerPickerRef.current?.contains(event.target as Node)) {
        setPartnerPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [partnerPickerOpen]);

  const resetPartnerPickerState = () => {
    setPartnerSearch("");
    setPartnerPickerOpen(false);
    setCreatingPartner(false);
    setNewPartnerName("");
    setNewPartnerPhone("");
    setNewPartnerEmail("");
    setSelectedPartnerLabel("");
    setExpertPartners([]);
  };

  const selectPartner = (partner: PartnerListItem) => {
    setFormData((p) => ({ ...p, partner_id: partner.partner_id }));
    setSelectedPartnerLabel(formatPartnerLabel(partner));
    setPartnerPickerOpen(false);
    setCreatingPartner(false);
  };

  useEffect(() => {
    const partnerId = selected?.partner_id;
    if (modalMode !== "view" || partnerId == null || partnerId <= 0) {
      setViewPartner(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await partnersApi.get(partnerId);
        if (!cancelled) setViewPartner(res.data.data);
      } catch {
        if (!cancelled) setViewPartner(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [modalMode, selected?.partner_id]);

  const openView = (row: ExpertListItem) => {
    expertsApi
      .get(row.expert_id)
      .then((res) => {
        const detail = res.data.data;
        setSelected(detail);
        setModalMode("view");
        setModalOpen(true);
      })
      .catch((err) => setError(getApiError(err)));
  };

  const openAdd = () => {
    setError(null);
    setSelected(null);
    const payload = emptyPayload();
    payload.expert_type = expertTypes[0]?.type_key ?? "";
    setFormData(payload);
    setLanguagesText("");
    syncModesFromPayload([]);
    setTags([]);
    setNewTagName("");
    resetPartnerPickerState();
    setModalMode("add");
    setModalOpen(true);
    void searchExpertPartners("");
  };

  const openEdit = (row: ExpertListItem) => {
    setError(null);
    expertsApi
      .get(row.expert_id)
      .then((res) => {
        const e = res.data.data;
        setSelected(e);
        setFormData({
          partner_id: e.partner_id && e.partner_id > 0 ? e.partner_id : 0,
          expert_type: e.expert_type || expertTypes[0]?.type_key || "",
          specialization: e.specialization ?? "",
          profile_photo: e.profile_photo ?? "",
          experience_years: e.experience_years ?? undefined,
          qualifications: e.qualifications ?? "",
          about_text: e.about_text ?? "",
          consultation_modes: (e.consultation_modes as ExpertConsultationMode[] | null) ?? null,
          languages: (e.languages as string[] | null) ?? null,
          session_duration_mins: e.session_duration_mins ?? undefined,
          appointment_fee_paise: e.appointment_fee_paise ?? undefined,
          original_fee_paise: e.original_fee_paise ?? undefined,
          patient_count: e.patient_count ?? 0,
          effective_from: e.effective_from ?? undefined,
          effective_until: e.effective_until ?? undefined,
        });
        setLanguagesText((e.languages as string[] | undefined)?.join(", ") ?? "");
        syncModesFromPayload(e.consultation_modes as ExpertConsultationMode[] | null);
        setTags(e.expertise_tags ?? []);
        setNewTagName("");
        resetPartnerPickerState();
        setModalMode("edit");
        setModalOpen(true);
        if (e.partner_id && e.partner_id > 0) {
          void partnersApi.get(e.partner_id).then((res) => {
            setSelectedPartnerLabel(formatPartnerLabel(res.data.data));
          }).catch(() => {
            setSelectedPartnerLabel(`Partner #${e.partner_id}`);
          });
        }
        void searchExpertPartners("");
      })
      .catch((err) => setError(getApiError(err)));
  };

  const handleDeleteExpert = async (row: ExpertListItem) => {
    if (
      !await confirmDialog(
        `Delete expert profile for ${row.name?.trim() || row.specialization}? This cannot be undone.`
      )
    ) {
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await expertsApi.delete(row.expert_id);
      if (selected?.expert_id === row.expert_id) {
        setModalOpen(false);
        setSelected(null);
      }
      fetchList();
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async () => {
    if (!formData.specialization.trim()) return;
    if (!formData.expert_type.trim()) {
      setError("Expert type is required");
      return;
    }
    if (!creatingPartner && (!formData.partner_id || formData.partner_id <= 0)) {
      setError("Partner is required");
      return;
    }
    if (creatingPartner) {
      const name = newPartnerName.trim();
      const phone = newPartnerPhone.trim();
      const email = newPartnerEmail.trim();
      if (!name) {
        setError("Partner name is required");
        return;
      }
      if (!phone && !email) {
        setError("Provide partner phone or email");
        return;
      }
    }
    setSubmitting(true);
    setError(null);
    try {
      let partnerId = formData.partner_id;
      let stubExpertId: number | undefined;

      if (creatingPartner && modalMode === "add") {
        const partnerRes = await partnersApi.create({
          name: newPartnerName.trim(),
          phone: newPartnerPhone.trim() || null,
          email: newPartnerEmail.trim() || null,
          role: "expert",
          status: "active",
          expert_profile: {
            expert_type: formData.expert_type,
            specialization: formData.specialization.trim(),
          },
        });
        partnerId = partnerRes.data.data.partner_id;
        stubExpertId = partnerRes.data.data.expert_id;
      }

      const payload: ExpertPayload = {
        ...formData,
        partner_id: partnerId,
        consultation_modes: modesFromCheckboxes(),
        languages: parseLanguages(),
      };
      if (modalMode === "add") {
        if (stubExpertId) {
          await expertsApi.update(stubExpertId, payload);
        } else {
          await expertsApi.create(payload);
        }
      } else if (selected) {
        await expertsApi.update(selected.expert_id, payload);
      }
      setModalOpen(false);
      fetchList();
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePhotoUpload = async (file?: File) => {
    if (!file) return;
    setPhotoUploading(true);
    setError(null);
    try {
      const res = await uploadsApi.uploadExpertProfilePhoto(file);
      setFormData((prev) => ({ ...prev, profile_photo: res.data.data.url }));
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleAddTag = async () => {
    if (!selected || !newTagName.trim()) return;
    setSubmitting(true);
    try {
      await expertsApi.addTag(selected.expert_id, { tag_name: newTagName.trim() });
      const res = await expertsApi.get(selected.expert_id);
      setTags(res.data.data.expertise_tags ?? []);
      setNewTagName("");
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTag = async (tag: ExpertTag) => {
    if (!selected) return;
    setSubmitting(true);
    try {
      await expertsApi.deleteTag(selected.expert_id, tag.tag_id);
      setTags((prev) => prev.filter((t) => t.tag_id !== tag.tag_id));
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const columns: Column<ExpertListItem>[] = [
    {
      key: "name",
      label: "Name",
      sortable: true,
      render: (row) => row.name?.trim() || "—",
    },
    { key: "specialization", label: "Specialization", sortable: true },
    {
      key: "qualifications",
      label: "Qualifications",
      sortable: false,
      hideOnMobile: true,
      render: (row) => row.qualifications?.trim() || "—",
    },
    { key: "expert_type", label: "Type", sortable: true, hideOnMobile: true },
    {
      key: "rating",
      label: "Rating",
      sortable: true,
      hideOnMobile: true,
      render: (row) => (row.rating != null ? Number(row.rating).toFixed(2) : "—"),
    },
    { key: "review_count", label: "Reviews", sortable: true, hideOnTablet: true },
    {
      key: "status",
      label: "Status",
      sortable: true,
      render: (row) => {
        const isActive = (row.status ?? "").toLowerCase() === "active";
        if (!mayEditExperts) {
          return (
            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
              isActive ? "bg-emerald-50 text-emerald-700" : "bg-zinc-100 text-zinc-600"
            }`}>
              {isActive ? "Active" : "Inactive"}
            </span>
          );
        }
        return (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              const nextStatus = isActive ? "inactive" : "active";
              expertsApi
                .updateStatus(row.expert_id, nextStatus)
                .then(() => fetchList())
                .catch((err) => setError(getApiError(err)));
            }}
            className={`inline-flex items-center w-12 h-6 rounded-full transition ${
              isActive ? "bg-emerald-500" : "bg-zinc-300"
            }`}
            aria-pressed={isActive}
            aria-label={`Set ${row.name?.trim() || row.specialization} ${isActive ? "inactive" : "active"}`}
          >
            <span
              className={`h-5 w-5 bg-white rounded-full shadow transform transition translate-x-0.5 ${
                isActive ? "translate-x-6" : "translate-x-0.5"
              }`}
            />
          </button>
        );
      },
    },
  ];

  const handleSort = (key: string) => {
    setSortDir((d) => (sortKey === key ? (d === "asc" ? "desc" : "asc") : "asc"));
    setSortKey(key);
    setPage(1);
  };

  return (
    <div>
      <PageHeaderActions>
        <PermissionGate category="experts" taskKey="experts" action="edit">
          <HeaderActionButton label="Add expert" icon={Plus} onClick={openAdd} />
        </PermissionGate>
      </PageHeaderActions>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>
      )}

      <div className="mb-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
          <input
            type="search"
            placeholder="Search by name, specialization, or qualifications..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-lg border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:border-transparent"
          />
        </div>
        <div className="flex flex-row gap-3 flex-wrap sm:flex-nowrap">
          <select
            value={expertTypeFilter}
            onChange={(e) => setExpertTypeFilter(e.target.value)}
            className="flex-1 sm:flex-none sm:w-auto px-3 py-2 rounded-lg border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
          >
            <option value="">All types</option>
            {expertTypes.map((et) => (
              <option key={et.type_key} value={et.type_key}>{et.type}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="flex-1 sm:flex-none sm:w-auto px-3 py-2 rounded-lg border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-zinc-200 overflow-hidden">
        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
          </div>
        ) : (
          <DataTable
            columns={columns}
            data={data}
            keyExtractor={(r) => r.expert_id}
            mutationCategory="experts"
            mutationTaskKey="experts"
            sortKey={sortKey}
            sortDir={sortDir}
            onSort={handleSort}
            onView={openView}
            onEdit={mayEditExperts ? openEdit : undefined}
            onDelete={mayEditExperts ? handleDeleteExpert : undefined}
            pagination={{
              page,
              limit,
              total,
              onPageChange: setPage,
            }}
          />
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          modalMode === "add" ? "Add expert" : modalMode === "edit" ? "Edit expert" : "Expert details"
        }
        maxWidthClassName={modalMode === "view" ? "max-w-xl" : "max-w-2xl"}
      >
        {modalMode === "view" && selected ? (
          <div className="space-y-3 text-sm">
            <div>
              <div className="font-medium text-zinc-900">
                {selected.name?.trim() || "—"}
              </div>
              <div className="text-zinc-600">{selected.specialization}</div>
            </div>
            <div className="text-zinc-600">
              <span className="text-zinc-500">Contact:</span>{" "}
              {viewPartner ? (
                <>
                  {viewPartner.phone ? (
                    <span>{viewPartner.phone}</span>
                  ) : null}
                  {viewPartner.phone && viewPartner.email ? " · " : null}
                  {viewPartner.email ? <span>{viewPartner.email}</span> : null}
                  {!viewPartner.phone && !viewPartner.email ? "—" : null}
                </>
              ) : selected.partner_id ? (
                <span className="text-zinc-400">Loading…</span>
              ) : (
                "—"
              )}
            </div>
            {viewPartner ? (
              <div className="text-zinc-600">
                <span className="text-zinc-500">Partner role:</span> {viewPartner.role || "—"}
              </div>
            ) : null}
            {viewPartner && String(viewPartner.role || "").toLowerCase() !== "expert" ? (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                Partner role is not Expert. Delete this profile or correct the partner role on the
                Partners page.
              </p>
            ) : null}
            <div className="text-zinc-600">
              <span className="text-zinc-500">Type:</span> {selected.expert_type}
            </div>
            {selected.qualifications ? (
              <div className="text-zinc-600">
                <span className="text-zinc-500">Qualifications:</span> {selected.qualifications}
              </div>
            ) : null}
            {selected.experience_years != null ? (
              <div className="text-zinc-600">
                <span className="text-zinc-500">Experience:</span> {selected.experience_years} years
              </div>
            ) : null}
            {selected.languages?.length ? (
              <div className="text-zinc-600">
                <span className="text-zinc-500">Languages:</span> {selected.languages.join(", ")}
              </div>
            ) : null}
            {selected.consultation_modes?.length ? (
              <div className="text-zinc-600">
                <span className="text-zinc-500">Consultation modes:</span>{" "}
                {selected.consultation_modes.join(", ")}
              </div>
            ) : null}
            <div className="text-zinc-600">
              <span className="text-zinc-500">Appointment fee:</span>{" "}
              {formatAmountPaise(selected.appointment_fee_paise)}
              {selected.original_fee_paise != null &&
              selected.appointment_fee_paise != null &&
              selected.original_fee_paise > selected.appointment_fee_paise ? (
                <span className="text-zinc-400 line-through ml-2">
                  {formatAmountPaise(selected.original_fee_paise)}
                </span>
              ) : null}
            </div>
            <div className="text-zinc-600">
              <span className="text-zinc-500">Availability:</span>{" "}
              {formatAvailabilitySummary(selected.availability)}
            </div>
            <div className="text-zinc-600">
              <span className="text-zinc-500">Status:</span> {selected.status}
            </div>
            <div className="text-zinc-600">
              <span className="text-zinc-500">Rating:</span>{" "}
              {selected.rating != null ? Number(selected.rating).toFixed(2) : "—"} (
              {selected.review_count ?? 0} reviews)
            </div>
            <div className="text-zinc-600">
              <span className="text-zinc-500">Effective from:</span>{" "}
              {selected.effective_from ?? "—"}
            </div>
            <div className="text-zinc-600">
              <span className="text-zinc-500">Effective until:</span>{" "}
              {selected.effective_until ?? "No end date"}
            </div>
            {selected.about_text ? (
              <div className="text-zinc-700 whitespace-pre-wrap">{selected.about_text}</div>
            ) : null}
            {selected.expertise_tags?.length ? (
              <div>
                <div className="text-zinc-500 mb-1">Expertise</div>
                <div className="flex flex-wrap gap-1">
                  {selected.expertise_tags.map((t) => (
                    <span
                      key={t.tag_id}
                      className="px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-800 text-xs"
                    >
                      {t.tag_name}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
            {mayEditExperts && selected ? (
              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200">
                <button
                  type="button"
                  onClick={() =>
                    void handleDeleteExpert({
                      expert_id: selected.expert_id,
                      name: selected.name,
                      specialization: selected.specialization,
                    } as ExpertListItem)
                  }
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg border border-red-200 text-red-700 text-sm hover:bg-red-50 disabled:opacity-50"
                >
                  Delete expert
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="block sm:col-span-2" ref={partnerPickerRef}>
                <span className="text-zinc-600 text-xs">Partner (expert) *</span>
                {creatingPartner ? (
                  <div className="mt-2 space-y-2 rounded-lg border border-zinc-200 p-3 bg-zinc-50">
                    <label className="block">
                      <span className="text-zinc-600 text-xs">Name *</span>
                      <input
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300 bg-white"
                        value={newPartnerName}
                        onChange={(e) => setNewPartnerName(e.target.value)}
                      />
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-zinc-600 text-xs">Phone</span>
                        <input
                          className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300 bg-white"
                          value={newPartnerPhone}
                          onChange={(e) => setNewPartnerPhone(e.target.value)}
                        />
                      </label>
                      <label className="block">
                        <span className="text-zinc-600 text-xs">Email</span>
                        <input
                          type="email"
                          className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300 bg-white"
                          value={newPartnerEmail}
                          onChange={(e) => setNewPartnerEmail(e.target.value)}
                        />
                      </label>
                    </div>
                    <p className="text-xs text-zinc-500">Provide at least one of phone or email.</p>
                    <button
                      type="button"
                      className="text-xs text-zinc-700 underline"
                      onClick={() => {
                        setCreatingPartner(false);
                        setNewPartnerName("");
                        setNewPartnerPhone("");
                        setNewPartnerEmail("");
                      }}
                    >
                      Search existing partner instead
                    </button>
                  </div>
                ) : (
                  <div className="mt-1 relative">
                    <input
                      type="search"
                      className="w-full px-3 py-2 rounded-lg border border-zinc-300"
                      placeholder={
                        selectedPartnerLabel || "Search partner by name, phone, or email…"
                      }
                      value={partnerSearch}
                      onChange={(e) => {
                        setPartnerSearch(e.target.value);
                        setPartnerPickerOpen(true);
                      }}
                      onFocus={() => setPartnerPickerOpen(true)}
                    />
                    {formData.partner_id > 0 && selectedPartnerLabel ? (
                      <p className="text-xs text-zinc-600 mt-1">
                        Selected: {selectedPartnerLabel}
                      </p>
                    ) : null}
                    {partnerPickerOpen ? (
                      <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto rounded-lg border border-zinc-200 bg-white shadow-lg">
                        {partnersLoading ? (
                          <div className="p-3 text-xs text-zinc-500">Searching…</div>
                        ) : expertPartners.length === 0 ? (
                          <div className="p-3 text-xs text-zinc-500">No partners found.</div>
                        ) : (
                          <ul className="divide-y divide-zinc-100">
                            {expertPartners.map((p) => (
                              <li key={p.partner_id}>
                                <button
                                  type="button"
                                  className="w-full text-left px-3 py-2 text-sm hover:bg-zinc-50"
                                  onClick={() => selectPartner(p)}
                                >
                                  {formatPartnerLabel(p)}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ) : null}
                    {modalMode === "add" ? (
                      <button
                        type="button"
                        className="mt-2 text-xs font-medium text-zinc-800 underline"
                        onClick={() => {
                          setCreatingPartner(true);
                          setPartnerPickerOpen(false);
                          setFormData((p) => ({ ...p, partner_id: 0 }));
                          setSelectedPartnerLabel("");
                        }}
                      >
                        Create new partner
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
              <label className="block">
                <span className="text-zinc-600 text-xs">Specialization *</span>
                <input
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300"
                  value={formData.specialization}
                  onChange={(e) => setFormData((p) => ({ ...p, specialization: e.target.value }))}
                />
              </label>
              <label className="block">
                <span className="text-zinc-600 text-xs">Expert type *</span>
                <select
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300"
                  value={formData.expert_type}
                  onChange={(e) =>
                    setFormData((p) => ({ ...p, expert_type: e.target.value }))
                  }
                >
                  {expertTypes.length === 0 && <option value="">No types available</option>}
                  {expertTypes.map((et) => (
                    <option key={et.type_key} value={et.type_key}>{et.type}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-zinc-600 text-xs">Profile photo</span>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="text-xs"
                    disabled={photoUploading}
                    onChange={(e) => handlePhotoUpload(e.target.files?.[0])}
                  />
                  {photoUploading && <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />}
                </div>
                {formData.profile_photo ? (
                  <p className="text-xs text-zinc-500 mt-1 truncate">{formData.profile_photo}</p>
                ) : null}
              </label>
            </div>

            <div>
              <span className="text-zinc-600 text-xs">Consultation modes</span>
              <div className="mt-1 flex flex-wrap gap-4">
                {MODES.map((m) => (
                  <label key={m} className="inline-flex items-center gap-2 capitalize">
                    <input
                      type="checkbox"
                      checked={m === "offline" ? modeOffline : modeOnline}
                      onChange={(e) => {
                        if (m === "offline") setModeOffline(e.target.checked);
                        else setModeOnline(e.target.checked);
                      }}
                    />
                    {m}
                  </label>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="text-zinc-600 text-xs">Languages (comma-separated)</span>
              <input
                className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300"
                value={languagesText}
                onChange={(e) => setLanguagesText(e.target.value)}
                placeholder="English, Hindi"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-zinc-600 text-xs">Experience (years)</span>
                <input
                  type="number"
                  min={0}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300"
                  value={formData.experience_years ?? ""}
                  onChange={(e) =>
                    setFormData((p) => ({
                      ...p,
                      experience_years: e.target.value ? Number(e.target.value) : undefined,
                    }))
                  }
                />
              </label>
              <label className="block">
                <span className="text-zinc-600 text-xs">Session duration (minutes)</span>
                <input
                  type="number"
                  min={5}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300"
                  value={formData.session_duration_mins ?? ""}
                  onChange={(e) =>
                    setFormData((p) => ({
                      ...p,
                      session_duration_mins: e.target.value ? Number(e.target.value) : undefined,
                    }))
                  }
                />
              </label>
              <label className="block">
                <span className="text-zinc-600 text-xs">Appointment fee (paise)</span>
                <input
                  type="number"
                  min={0}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300"
                  value={formData.appointment_fee_paise ?? ""}
                  onChange={(e) =>
                    setFormData((p) => ({
                      ...p,
                      appointment_fee_paise: e.target.value ? Number(e.target.value) : undefined,
                    }))
                  }
                />
              </label>
              <label className="block">
                <span className="text-zinc-600 text-xs">Original fee (paise)</span>
                <input
                  type="number"
                  min={0}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300"
                  value={formData.original_fee_paise ?? ""}
                  onChange={(e) =>
                    setFormData((p) => ({
                      ...p,
                      original_fee_paise: e.target.value ? Number(e.target.value) : undefined,
                    }))
                  }
                />
              </label>
              <label className="block">
                <span className="text-zinc-600 text-xs">Patient count</span>
                <input
                  type="number"
                  min={0}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300"
                  value={formData.patient_count ?? 0}
                  onChange={(e) =>
                    setFormData((p) => ({
                      ...p,
                      patient_count: e.target.value === "" ? 0 : Number(e.target.value),
                    }))
                  }
                />
              </label>
              <label className="block">
                <span className="text-zinc-600 text-xs">Effective from</span>
                <input
                  type="date"
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300"
                  value={formData.effective_from ?? ""}
                  onChange={(e) =>
                    setFormData((p) => ({
                      ...p,
                      effective_from: e.target.value || undefined,
                    }))
                  }
                />
              </label>
              <label className="block">
                <span className="text-zinc-600 text-xs">Effective until</span>
                <input
                  type="date"
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300"
                  value={formData.effective_until ?? ""}
                  onChange={(e) =>
                    setFormData((p) => ({
                      ...p,
                      effective_until: e.target.value || undefined,
                    }))
                  }
                />
                <p className="text-xs text-zinc-400 mt-1">Leave empty for no end date (permanent)</p>
              </label>
            </div>

            <label className="block">
              <span className="text-zinc-600 text-xs">Qualifications</span>
              <input
                className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300"
                value={formData.qualifications ?? ""}
                onChange={(e) => setFormData((p) => ({ ...p, qualifications: e.target.value }))}
              />
            </label>

            <label className="block">
              <span className="text-zinc-600 text-xs">About</span>
              <textarea
                rows={4}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-zinc-300"
                value={formData.about_text ?? ""}
                onChange={(e) => setFormData((p) => ({ ...p, about_text: e.target.value }))}
              />
            </label>

            {modalMode === "edit" && selected ? (
              <div className="border-t border-zinc-200 pt-4">
                <div className="text-xs font-medium text-zinc-700 mb-2">Expertise tags</div>
                <div className="flex flex-wrap gap-2 mb-2">
                  {tags.map((t) => (
                    <span
                      key={t.tag_id}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-100 text-xs"
                    >
                      {t.tag_name}
                      <button
                        type="button"
                        className="text-zinc-500 hover:text-red-600"
                        onClick={() => handleDeleteTag(t)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    className="flex-1 px-3 py-2 rounded-lg border border-zinc-300"
                    placeholder="New tag"
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={handleAddTag}
                    disabled={submitting}
                    className="px-3 py-2 rounded-lg bg-zinc-200 text-zinc-900 text-sm hover:bg-zinc-300 disabled:opacity-50"
                  >
                    Add
                  </button>
                </div>
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-zinc-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm hover:bg-zinc-800 disabled:opacity-50"
              >
                {submitting ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ─── Main Experts Page ─────────────────────────────────────────────────────────

type TabId = "experts" | "expert-types";

export function Experts() {
  const [activeTab, setActiveTab] = useState<TabId>("experts");
  const [expertTypes, setExpertTypes] = useState<ExpertTypeItem[]>([]);

  const fetchExpertTypes = useCallback(async () => {
    try {
      const res = await expertTypesApi.list();
      setExpertTypes(res.data.data);
    } catch {
      /* ignore — tab will show its own errors */
    }
  }, []);

  useEffect(() => {
    if (activeTab === "expert-types") {
      void fetchExpertTypes();
    }
  }, [activeTab, fetchExpertTypes]);

  const tabs: { id: TabId; label: string }[] = [
    { id: "experts", label: "Experts" },
    { id: "expert-types", label: "Expert Types" },
  ];

  return (
    <div>
      <div className="flex gap-1 mb-6 border-b border-zinc-200">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === tab.id
                ? "border-zinc-900 text-zinc-900"
                : "border-transparent text-zinc-500 hover:text-zinc-700 hover:border-zinc-300"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "experts" && (
        <ExpertsListTab
          expertTypes={expertTypes}
          onExpertTypesLoaded={setExpertTypes}
        />
      )}
      {activeTab === "expert-types" && <ExpertTypesTab />}
    </div>
  );
}

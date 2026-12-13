import { useState, type ComponentType, type ReactNode } from "react";
import { FieldLabel } from "../../shared/ui/feedback";
import {
  ChevronDown,
  FileText,
  FlaskConical,
  Package,
  Tag,
  UploadCloud,
  Users,
} from "lucide-react";
import type { ExpertTypeItem } from "../../lib/api";
import {
  diagnosticProviderDisplayLabel,
  isOrangeHealthProvider,
} from "./providerParameterKeys";
import { UserSearchPicker } from "../../shared/ui/UserSearchPicker";
import { toNumberOrNull, type PackageFormState } from "./diagnosticPackageFormData";

type Props = {
  mode: "add" | "edit";
  form: PackageFormState;
  setForm: React.Dispatch<React.SetStateAction<PackageFormState>>;
  expertTypes: ExpertTypeItem[];
  imageUploading: boolean;
  onImageUpload: (file?: File) => void;
};

type SectionKey = "basic" | "lab" | "pricing" | "consultations" | "content";

function FormSection({
  sectionKey,
  title,
  subtitle,
  icon: Icon,
  open,
  onToggle,
  children,
}: {
  sectionKey: SectionKey;
  title: string;
  subtitle: string;
  icon: ComponentType<{ className?: string }>;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section
      className="bg-white border border-zinc-200 rounded-xl overflow-hidden"
      data-testid={`diag-package-form-section-${sectionKey}`}
    >
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 text-left hover:bg-zinc-50"
        aria-expanded={open}
        data-testid={`diag-package-form-section-${sectionKey}-toggle`}
      >
        <span className="inline-flex items-start gap-3 min-w-0">
          <span
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 shrink-0"
            data-testid={`diag-package-form-section-${sectionKey}-icon`}
          >
            <Icon className="w-4 h-4 text-blue-600" />
          </span>
          <span className="min-w-0">
            <h2 className="text-sm font-semibold text-zinc-900">{title}</h2>
            <p className="text-xs text-zinc-500 mt-0.5">{subtitle}</p>
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-blue-600 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open ? <div className="px-4 sm:px-5 pb-4 sm:pb-5 border-t border-zinc-100 pt-4 space-y-4">{children}</div> : null}
    </section>
  );
}

export function DiagnosticPackageFormFields({
  mode,
  form,
  setForm,
  expertTypes,
  imageUploading,
  onImageUpload,
}: Props) {
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>({
    basic: true,
    lab: true,
    pricing: true,
    consultations: true,
    content: true,
  });

  const toggleSection = (key: SectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const basicFields = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="sm:col-span-2">
        <label className="block text-sm font-medium text-zinc-700 mb-1">Package name *</label>
        <input
          type="text"
          value={form.package_name}
          onChange={(e) => setForm((prev) => ({ ...prev, package_name: e.target.value }))}
          className="w-full border border-zinc-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-zinc-900"
          required
        />
      </div>
      <div className="sm:col-span-2">
        <label className="block text-sm font-medium text-zinc-700 mb-1">Upload package image</label>
        <label
          className={`flex items-center justify-center gap-2 w-full border border-dashed border-zinc-300 rounded-lg px-3 py-2 text-sm text-zinc-700 bg-zinc-50 hover:bg-zinc-100 cursor-pointer ${
            imageUploading ? "opacity-60 pointer-events-none" : ""
          }`}
        >
          <UploadCloud className="w-4 h-4 text-blue-600" />
          <span>{imageUploading ? "Uploading…" : "Upload package image"}</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => onImageUpload(e.target.files?.[0])}
            className="sr-only"
            disabled={imageUploading}
          />
        </label>
        {imageUploading && <p className="mt-1 text-xs text-zinc-500">Uploading image...</p>}
      </div>
      {form.package_image ? (
        <div className="sm:col-span-2">
          <img
            src={form.package_image}
            alt="Package preview"
            className="h-20 w-20 rounded-lg object-cover border border-zinc-200"
          />
        </div>
      ) : null}
      <div>
        <label className="block text-sm font-medium text-zinc-700 mb-1">Collection type</label>
        <select
          value={form.collection_type ?? ""}
          onChange={(e) => setForm((prev) => ({ ...prev, collection_type: e.target.value }))}
          className="w-full border border-zinc-300 rounded-lg px-3 py-2 bg-white focus:ring-2 focus:ring-zinc-900"
        >
          <option value="">Select</option>
          <option value="home_collection">Home collection</option>
          <option value="centre_visit">Visit a lab centre</option>
        </select>
      </div>
      <div>
        <label className="block text-sm font-medium text-zinc-700 mb-1">Gender suitability</label>
        <select
          value={form.gender_suitability ?? ""}
          onChange={(e) => setForm((prev) => ({ ...prev, gender_suitability: e.target.value }))}
          className="w-full border border-zinc-300 rounded-lg px-3 py-2 bg-white focus:ring-2 focus:ring-zinc-900"
        >
          <option value="">Select</option>
          <option value="male">Men only</option>
          <option value="female">Women only</option>
          <option value="both">Everyone</option>
        </select>
      </div>
      <div>
        <label className="block text-sm font-medium text-zinc-700 mb-1">Package for</label>
        <select
          value={form.package_for ?? "public"}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, package_for: e.target.value as "public" | "camp" | "both" }))
          }
          className="w-full border border-zinc-300 rounded-lg px-3 py-2 bg-white focus:ring-2 focus:ring-zinc-900"
        >
          <option value="public">Individuals (website/app, B2C)</option>
          <option value="camp">Company camps (B2B)</option>
          <option value="both">Both</option>
        </select>
      </div>
      <div>
        <label className="block text-sm font-medium text-zinc-700 mb-1">Report ready in (hours)</label>
        <input
          type="number"
          value={form.report_duration_hours ?? ""}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, report_duration_hours: toNumberOrNull(e.target.value) }))
          }
          className="w-full border border-zinc-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-zinc-900"
        />
      </div>
    </div>
  );

  const labFields = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <FieldLabel help="The lab that collects samples and does the tests. It decides which lab code is needed next.">
          Lab partner
        </FieldLabel>
        <select
          value={form.diagnostic_provider ?? ""}
          onChange={(e) => setForm((prev) => ({ ...prev, diagnostic_provider: e.target.value }))}
          className="w-full border border-zinc-300 rounded-lg px-3 py-2 bg-white focus:ring-2 focus:ring-zinc-900"
        >
          <option value="">Select</option>
          <option value="Healthians">Healthians</option>
          <option value="orange_health">Orange Health</option>
          <option value="redcliffe">Redcliffe</option>
        </select>
      </div>
      <div>
        <FieldLabel
          help="The ID of this package in the lab's own catalogue. Bookings fail without it. Ask the lab's account manager if unsure."
          hint={form.diagnostic_provider ? undefined : "Choose the lab partner first."}
        >
          {form.diagnostic_provider
            ? `${diagnosticProviderDisplayLabel(form.diagnostic_provider)} package code`
            : "Lab package code"}
        </FieldLabel>
        <input
          type="text"
          value={form.external_package_code ?? ""}
          onChange={(e) =>
            setForm((prev) => ({
              ...prev,
              external_package_code: e.target.value.trim() ? e.target.value.trim() : null,
            }))
          }
          disabled={!form.diagnostic_provider}
          placeholder={
            !form.diagnostic_provider
              ? "Choose the lab partner first"
              : isOrangeHealthProvider(form.diagnostic_provider)
              ? `${diagnosticProviderDisplayLabel(form.diagnostic_provider)} package_id`
              : `${diagnosticProviderDisplayLabel(form.diagnostic_provider)} numeric package id`
          }
          className="w-full border border-zinc-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-zinc-900"
        />
      </div>
    </div>
  );

  const pricingFields = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label className="block text-sm font-medium text-zinc-700 mb-1">Price</label>
        <input
          type="number"
          value={form.price ?? ""}
          onChange={(e) => setForm((prev) => ({ ...prev, price: toNumberOrNull(e.target.value) }))}
          className="w-full border border-zinc-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-zinc-900"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-zinc-700 mb-1">Original price</label>
        <input
          type="number"
          value={form.original_price ?? ""}
          onChange={(e) => setForm((prev) => ({ ...prev, original_price: toNumberOrNull(e.target.value) }))}
          className="w-full border border-zinc-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-zinc-900"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-zinc-700 mb-1">Minimum price</label>
        <input
          type="number"
          value={form.min_price ?? ""}
          onChange={(e) => setForm((prev) => ({ ...prev, min_price: toNumberOrNull(e.target.value) }))}
          className="w-full border border-zinc-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-zinc-900"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-zinc-700 mb-1">Bookings count</label>
        <input
          type="number"
          value={form.bookings_count ?? ""}
          onChange={(e) => setForm((prev) => ({ ...prev, bookings_count: toNumberOrNull(e.target.value) }))}
          className="w-full border border-zinc-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-zinc-900"
        />
      </div>
      <div className="flex flex-col gap-2 self-stretch justify-center">
        <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-700">
          <input
            type="checkbox"
            checked={!!form.is_most_popular}
            onChange={(e) => setForm((prev) => ({ ...prev, is_most_popular: e.target.checked }))}
          />
          Most popular
        </label>
      </div>
    </div>
  );

  const consultationsFields = (
    <div className="space-y-2">
      {expertTypes.map((et) => (
        <label
          key={et.type_key}
          className="flex items-center gap-2 px-3 py-3 rounded-lg border border-zinc-300 bg-zinc-50 text-sm font-medium text-zinc-900 cursor-pointer hover:bg-zinc-100"
        >
          <input
            type="checkbox"
            checked={!!(form.complementary_consultation ?? {})[et.type_key]}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                complementary_consultation: {
                  ...(prev.complementary_consultation ?? {}),
                  [et.type_key]: e.target.checked,
                },
              }))
            }
            className="w-4 h-4"
          />
          {et.type} consultation
        </label>
      ))}
    </div>
  );

  const contentFields = (
    <div className="space-y-3">
      <div>
        <label className="block text-sm font-medium text-zinc-700 mb-1">Health areas covered</label>
        <textarea
          value={form.health_areas_covered ?? ""}
          onChange={(e) => setForm((prev) => ({ ...prev, health_areas_covered: e.target.value }))}
          className="w-full border border-zinc-300 rounded-lg px-3 py-2 min-h-24 focus:ring-2 focus:ring-zinc-900"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-zinc-700 mb-1">About</label>
        <textarea
          value={form.about_text ?? ""}
          onChange={(e) => setForm((prev) => ({ ...prev, about_text: e.target.value }))}
          className="w-full border border-zinc-300 rounded-lg px-3 py-2 min-h-24 focus:ring-2 focus:ring-zinc-900"
        />
      </div>
    </div>
  );

  return (
    <div className="space-y-5" data-testid="diag-package-form-fields">
      {mode === "add" ? (
        <section
          className="bg-white border border-zinc-200 rounded-xl px-4 sm:px-5 py-4 space-y-3"
          data-testid="diag-package-form-package-type"
        >
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Package type</h2>
            <p className="text-xs text-zinc-500 mt-0.5">SuperShyft (public) or custom for a user</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <label className="inline-flex items-center gap-2 text-sm text-zinc-800 cursor-pointer">
              <input
                type="radio"
                name="packageKind"
                checked={form.packageKind === "supershyft"}
                onChange={() =>
                  setForm((prev) => ({
                    ...prev,
                    packageKind: "supershyft",
                    ownerUserId: 0,
                  }))
                }
                className="text-zinc-900 focus:ring-zinc-900"
              />
              SuperShyft package
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-zinc-800 cursor-pointer">
              <input
                type="radio"
                name="packageKind"
                checked={form.packageKind === "custom_for_user"}
                onChange={() => setForm((prev) => ({ ...prev, packageKind: "custom_for_user" }))}
                className="text-zinc-900 focus:ring-zinc-900"
              />
              Custom package for a user
            </label>
          </div>
          {form.packageKind === "custom_for_user" ? (
            <UserSearchPicker
              value={form.ownerUserId}
              onChange={(userId) => setForm((prev) => ({ ...prev, ownerUserId: userId }))}
              label="Package owner"
              required
            />
          ) : null}
        </section>
      ) : null}
      <FormSection
        sectionKey="basic"
        title="Basic Information"
        subtitle="Package name, lab and provider details"
        icon={Package}
        open={openSections.basic}
        onToggle={() => toggleSection("basic")}
      >
        {basicFields}
      </FormSection>

      <FormSection
        sectionKey="lab"
        title="Lab"
        subtitle="Provider and lab package code"
        icon={FlaskConical}
        open={openSections.lab}
        onToggle={() => toggleSection("lab")}
      >
        {labFields}
      </FormSection>

      <FormSection
        sectionKey="pricing"
        title="Pricing"
        subtitle="Set package pricing and limits"
        icon={Tag}
        open={openSections.pricing}
        onToggle={() => toggleSection("pricing")}
      >
        {pricingFields}
      </FormSection>

      {expertTypes.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <FormSection
            sectionKey="consultations"
            title="Consultations"
            subtitle="Available consultation options"
            icon={Users}
            open={openSections.consultations}
            onToggle={() => toggleSection("consultations")}
          >
            {consultationsFields}
          </FormSection>
          <FormSection
            sectionKey="content"
            title="Content"
            subtitle="Package description and details"
            icon={FileText}
            open={openSections.content}
            onToggle={() => toggleSection("content")}
          >
            {contentFields}
          </FormSection>
        </div>
      ) : (
        <FormSection
          sectionKey="content"
          title="Content"
          subtitle="Package description and details"
          icon={FileText}
          open={openSections.content}
          onToggle={() => toggleSection("content")}
        >
          {contentFields}
        </FormSection>
      )}
    </div>
  );
}

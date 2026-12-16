import { useEffect, useMemo, useRef, useState } from "react";
import type { DiagnosticPackageBootstrapOption, DiagnosticPackageGroupListItem } from "../../lib/api";
import { catalogProductOptionLabel } from "./diagnosticPackageFormData";
import {
  defaultProviderForGroup,
  filterGroupsByGender,
  findGroupAndProviderForPackageId,
  groupRowKey,
  hasExternalPackageCode,
  isEngagementLabProviderSelectable,
  providersForGroup,
  resolvePackageId,
  rowForGroupKey,
} from "./diagnosticPackageGroupPicker";
import { diagnosticProviderDisplayLabel } from "./providerParameterKeys";

const selectClass =
  "w-full px-3 py-2 rounded-lg border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900";

type Props = {
  groups: DiagnosticPackageGroupListItem[];
  value: number | null | undefined;
  onChange: (packageId: number | null) => void;
  bootstrapById?: Map<number, DiagnosticPackageBootstrapOption>;
  genderFilter?: "male" | "female" | null;
  disabled?: boolean;
  groupLabel?: string;
  providerLabel?: string;
  emptyGroupLabel?: string;
  emptyProviderLabel?: string;
  className?: string;
  /** `row` places package + provider side-by-side. */
  layout?: "stack" | "row";
};

export function DiagnosticPackageGroupProviderSelect({
  groups,
  value,
  onChange,
  bootstrapById,
  genderFilter = null,
  disabled = false,
  groupLabel = "Product",
  providerLabel = "Provider",
  emptyGroupLabel = "Select product",
  emptyProviderLabel = "Select provider",
  className,
  layout = "stack",
}: Props) {
  const filteredGroups = useMemo(
    () => filterGroupsByGender(groups, genderFilter),
    [groups, genderFilter]
  );

  const [groupKey, setGroupKey] = useState<number | "">("");
  const [providerKey, setProviderKey] = useState<string>("");
  const groupKeyRef = useRef(groupKey);
  const providerKeyRef = useRef(providerKey);
  groupKeyRef.current = groupKey;
  providerKeyRef.current = providerKey;

  useEffect(() => {
    const match = findGroupAndProviderForPackageId(filteredGroups, value ?? null);
    if (match) {
      setGroupKey(match.groupKey);
      setProviderKey(match.providerKey);
      return;
    }
    // Parent cleared the package id after a full selection — reset local product/provider.
    if (
      (value == null || value <= 0) &&
      groupKeyRef.current !== "" &&
      providerKeyRef.current
    ) {
      setGroupKey("");
      setProviderKey("");
    }
  }, [value, filteredGroups]);

  const selectedRow = groupKey === "" ? undefined : rowForGroupKey(filteredGroups, groupKey);
  const providerKeys = selectedRow ? providersForGroup(selectedRow) : [];

  const handleGroupChange = (nextKey: number | "") => {
    setGroupKey(nextKey);
    if (nextKey === "") {
      setProviderKey("");
      onChange(null);
      return;
    }
    const nextRow = rowForGroupKey(filteredGroups, nextKey);
    if (!nextRow) {
      setProviderKey("");
      onChange(null);
      return;
    }
    const nextProvider = defaultProviderForGroup(nextRow);
    setProviderKey(nextProvider);
    if (!nextProvider) {
      onChange(null);
      return;
    }
    onChange(resolvePackageId(nextRow, nextProvider) ?? null);
  };

  const handleProviderChange = (nextProvider: string) => {
    setProviderKey(nextProvider);
    if (!selectedRow || !nextProvider) {
      onChange(null);
      return;
    }
    const packageId = resolvePackageId(selectedRow, nextProvider);
    onChange(packageId ?? null);
  };

  const productOptionLabel = (row: DiagnosticPackageGroupListItem) => {
    const base = catalogProductOptionLabel(row);
    if (row.created_by_user_id != null) {
      return `${base} (Custom)`;
    }
    return base;
  };

  const layoutClass =
    layout === "row" ? "grid grid-cols-1 sm:grid-cols-2 gap-4" : "space-y-3";
  // `contents` lets package + provider cells join a parent CSS grid row.
  const rootClass =
    className === "contents"
      ? "contents"
      : className
        ? `${className} ${layoutClass}`
        : layoutClass;

  return (
    <div className={rootClass}>
      <div>
        <label className="block text-sm font-medium text-zinc-700 mb-1">{groupLabel}</label>
        <select
          value={groupKey === "" ? "" : String(groupKey)}
          disabled={disabled}
          onChange={(e) => {
            const raw = e.target.value;
            handleGroupChange(raw ? Number(raw) : "");
          }}
          className={selectClass}
        >
          <option value="">{emptyGroupLabel}</option>
          {filteredGroups.map((row) => (
            <option key={groupRowKey(row)} value={groupRowKey(row)}>
              {productOptionLabel(row)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="block text-sm font-medium text-zinc-700 mb-1">{providerLabel}</label>
        <select
          value={providerKey}
          disabled={disabled || !selectedRow || providerKeys.length === 0}
          onChange={(e) => handleProviderChange(e.target.value)}
          className={selectClass}
        >
          <option value="">{emptyProviderLabel}</option>
          {providerKeys.map((key) => {
            const packageId = resolvePackageId(selectedRow!, key);
            const selectable =
              packageId != null &&
              isEngagementLabProviderSelectable(packageId, key, bootstrapById, {
                isCustomPackage: selectedRow?.created_by_user_id != null,
              });
            const noPackageCode =
              packageId != null && !hasExternalPackageCode(packageId, bootstrapById);
            return (
              <option key={key} value={key} disabled={!selectable}>
                {diagnosticProviderDisplayLabel(key)}
                {!selectable
                  ? " (no external package code)"
                  : noPackageCode
                    ? " (via test groups)"
                    : ""}
              </option>
            );
          })}
        </select>
      </div>
    </div>
  );
}

import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import type { DiagnosticPackageGroupListItem } from "../../lib/api";
import { DiagnosticPackageGroupProviderSelect } from "./DiagnosticPackageGroupProviderSelect";
import { groupRowKey } from "./diagnosticPackageGroupPicker";

const groups: DiagnosticPackageGroupListItem[] = [
  {
    diagnostic_package_id: 1,
    package_group_id: 99,
    package_name: "Core Panel",
    package_group: {
      healthians: { package_id: 1 },
      orange_health: { package_id: 2 },
    },
  },
];

function Harness({ initialValue = null as number | null }) {
  const [value, setValue] = useState<number | null>(initialValue);
  return (
    <div>
      <DiagnosticPackageGroupProviderSelect
        groups={groups}
        value={value}
        onChange={setValue}
        emptyGroupLabel="None"
        emptyProviderLabel="Select provider"
      />
      <output data-testid="package-id">{value == null ? "null" : String(value)}</output>
      <button type="button" onClick={() => setValue(null)}>
        Clear parent value
      </button>
    </div>
  );
}

function productAndProviderSelects() {
  const selects = screen.getAllByRole("combobox") as HTMLSelectElement[];
  return { productSelect: selects[0], providerSelect: selects[1] };
}

describe("DiagnosticPackageGroupProviderSelect", () => {
  it("keeps the selected product when package id is cleared while waiting for provider", () => {
    render(<Harness />);

    const { productSelect, providerSelect } = productAndProviderSelects();
    fireEvent.change(productSelect, { target: { value: String(groupRowKey(groups[0])) } });

    expect(productSelect.value).toBe(String(groupRowKey(groups[0])));
    expect(screen.getByTestId("package-id")).toHaveTextContent("null");
    expect(providerSelect).not.toBeDisabled();
  });

  it("resets to empty when parent clears a full package selection", () => {
    render(<Harness initialValue={2} />);

    const { productSelect, providerSelect } = productAndProviderSelects();
    expect(productSelect.value).toBe(String(groupRowKey(groups[0])));
    expect(providerSelect.value).toBe("orange_health");
    expect(screen.getByTestId("package-id")).toHaveTextContent("2");

    fireEvent.click(screen.getByRole("button", { name: "Clear parent value" }));

    expect(productSelect.value).toBe("");
    expect(providerSelect.value).toBe("");
    expect(screen.getByTestId("package-id")).toHaveTextContent("null");
  });
});

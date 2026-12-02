import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearEmployeeMeCache,
  EMPLOYEE_ME_CACHE_TTL_MS,
  getFreshEmployeeMe,
  setEmployeeMeCache,
} from "./employeeMeCache";

describe("employeeMeCache", () => {
  beforeEach(() => {
    clearEmployeeMeCache();
    sessionStorage.clear();
  });

  afterEach(() => {
    clearEmployeeMeCache();
    sessionStorage.clear();
    vi.useRealTimers();
  });

  it("returns fresh cache within TTL and misses after TTL", () => {
    const token = "access-token-abc";
    setEmployeeMeCache(token, {
      employee_id: 7,
      name: "Ada",
      role: "admin",
      permissions: { categories: {} },
      pending_task_count: 2,
    });

    expect(getFreshEmployeeMe(token)?.employee_id).toBe(7);

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + EMPLOYEE_ME_CACHE_TTL_MS + 1);
    expect(getFreshEmployeeMe(token)).toBeNull();
  });

  it("does not store the raw token in the cached value", () => {
    const token = "super-secret-token";
    setEmployeeMeCache(token, {
      employee_id: 1,
      name: "Bob",
      role: "admin",
      permissions: null,
      pending_task_count: null,
    });
    const raw = sessionStorage.getItem("dev-admin:employee-me-cache-v1") || "";
    expect(raw).not.toContain(token);
    expect(JSON.parse(raw).data.employee_id).toBe(1);
  });

  it("clearEmployeeMeCache drops memory and session entries", () => {
    const token = "tok";
    setEmployeeMeCache(token, {
      employee_id: 3,
      name: "C",
      role: "admin",
      permissions: null,
      pending_task_count: null,
    });
    clearEmployeeMeCache();
    expect(getFreshEmployeeMe(token)).toBeNull();
  });
});

import type { components } from "@/types/api";
import { api } from "./apiClient";

export type AdminOverview = components["schemas"]["OverviewOut"];
export type AdminUser = components["schemas"]["AdminUserOut"];
export type AdminUserPage = components["schemas"]["UserPageOut"];
export type AdminAuditPage = components["schemas"]["AuditPageOut"];
export type AdminAction = "suspend" | "reactivate" | "delete";

export const adminService = {
  overview: () => api.get<AdminOverview>("/admin/overview"),
  users: (q: string, offset: number, limit: number) => {
    const query = new URLSearchParams({ offset: String(offset), limit: String(limit) });
    if (q.trim()) query.set("q", q.trim());
    return api.get<AdminUserPage>(`/admin/users?${query}`);
  },
  audit: (offset: number) => api.get<AdminAuditPage>(`/admin/audit?offset=${offset}&limit=50`),
  /** Every change is confirmed with the admin's own password. */
  act: (userId: string, action: AdminAction, password: string) =>
    api.post<unknown>(`/admin/users/${userId}/${action}`, { password }),
};

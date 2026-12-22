import type { FieldErrors } from "./schemas";

export type AppRole = "student" | "seller" | "admin";

export type FormState = {
  status: "idle" | "error" | "success";
  message?: string;
  fields?: FieldErrors;
  values?: Record<string, string>;
  /** Machine-readable reason, for follow-up actions (e.g. "email_not_confirmed"). */
  code?: string;
};

export const initialFormState: FormState = { status: "idle" };

export type Viewer = {
  id: string;
  email: string;
  fullName: string | null;
  phone: string | null;
  marketId: string | null;
  roles: AppRole[];
  lastWorkspace: AppRole | null;
};

export function initialsOf(viewer: Pick<Viewer, "fullName" | "email">): string {
  const source = viewer.fullName?.trim() || viewer.email.split("@")[0];
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : source.slice(0, 2);
  return letters.toUpperCase();
}

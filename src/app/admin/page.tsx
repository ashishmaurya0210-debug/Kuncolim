import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";

export const metadata: Metadata = { title: "Admin workspace" };

// Market setup, exceptions and money queues arrive in Phase 7.
export default function AdminHomePage() {
  return (
    <EmptyState title="Admin workspace">
      Market setup, exceptions, refunds and audit history will appear here.
    </EmptyState>
  );
}

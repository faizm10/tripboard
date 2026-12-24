import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin/admin-shell";
import { AiDashboard } from "@/components/admin/ai-dashboard";
import { getAdminViewer } from "@/lib/admin";
import { getRunStats } from "@/lib/agent/run-stats";
import { envValue } from "@/lib/env";
import { disabledFeatures, FEATURES, FEATURE_LABELS } from "@/lib/flags";

export const metadata: Metadata = { title: "Admin · AI" };
export const dynamic = "force-dynamic";

const RANGES = [1, 7, 30, 90];

export default async function AdminAiPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const admin = await getAdminViewer();
  if (!admin) notFound();
  const requested = Number((await searchParams).days);
  const days = RANGES.includes(requested) ? requested : 30;
  const stats = await getRunStats(days).catch(() => null);
  const off = disabledFeatures(envValue("TRIPBOARD_DISABLE"));
  const features = FEATURES.map((feature) => ({ feature, label: FEATURE_LABELS[feature], enabled: !off.has(feature) }));
  return <AdminShell active="ai" admin={admin}>
    <AiDashboard days={days} features={features} ranges={RANGES} stats={stats} />
  </AdminShell>;
}

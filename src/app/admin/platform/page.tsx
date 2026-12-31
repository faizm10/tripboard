import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin/admin-shell";
import { PlatformDashboard } from "@/components/admin/platform-dashboard";
import { getAdminViewer, getDatabaseStats } from "@/lib/admin";
import { getGcpAnalytics } from "@/lib/gcp-analytics";
import { getGoogleCosts } from "@/lib/google-costs";
import { getUptimeReport } from "@/lib/gcp-monitoring";
import { getWebAnalytics } from "@/lib/vercel-analytics";
import { getVercelReport, runtimeDeployment } from "@/lib/vercel-api";

export const metadata: Metadata = { title: "Admin · Platform" };
export const dynamic = "force-dynamic";

export default async function AdminPlatformPage() {
  const admin = await getAdminViewer();
  if (!admin) notFound();
  const [gcp, costs, uptime, vercel, analytics, database] = await Promise.all([
    getGcpAnalytics(),
    getGoogleCosts(),
    getUptimeReport(),
    getVercelReport(),
    getWebAnalytics(),
    getDatabaseStats().catch(() => null),
  ]);
  return <AdminShell active="platform" admin={admin}>
    <PlatformDashboard analytics={analytics} costs={costs} database={database} gcp={gcp} runtime={runtimeDeployment()} uptime={uptime} vercel={vercel} />
  </AdminShell>;
}

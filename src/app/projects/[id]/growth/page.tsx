import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/auth-server";
import { getAnonymousOwnerId } from "@/lib/anonymous-owner";
import { getBrandProjectWorkspace } from "@/lib/brand-store";
import { GrowthDashboard } from "@/components/growth-dashboard";

export default async function GrowthPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const workspace = await getBrandProjectWorkspace(id, user?.id, await getAnonymousOwnerId());
  if (!workspace) notFound();
  return <main className="workspace-home"><section className="workspace-home-shell">
    <nav className="nav-link-row"><Link href={`/projects/${id}/workspace`}>Workspace</Link><Link href={`/projects/${id}/leads-finder`}>Leads Finder</Link><Link href={`/projects/${id}/assets`}>Brand &amp; Audience Definition</Link><Link href={`/projects/${id}/modules/loro`}>LORO</Link></nav>
    <p className="eyebrow">DistroNow / {workspace.project.domain}</p><h1>Native Growth Suite</h1>
    <GrowthDashboard projectId={id} localText={process.env.DISTRONOW_LOCAL_MODE === "1" && Boolean(process.env.DISTRONOW_LOCAL_TEXT_URL?.trim() || process.env.DISTRONOW_LOCAL_TEXT_CLI?.trim())} />
  </section></main>;
}

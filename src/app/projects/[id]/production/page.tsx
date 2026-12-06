import Link from "next/link";
import { notFound } from "next/navigation";
import { getAnonymousOwnerId } from "@/lib/anonymous-owner";
import { getBrandProjectWorkspace } from "@/lib/brand-store";
import { canEmbedLocalStudio, getLocalStudioUrl } from "@/lib/local-studio";
import { getCurrentUser } from "@/lib/supabase/auth-server";

export default async function ProductionPage({ params }: { params: Promise<{ id: string }> }) {
  const studioUrl = getLocalStudioUrl();
  if (!studioUrl) notFound();

  const { id } = await params;
  const [user, anonymousOwnerId] = await Promise.all([getCurrentUser(), getAnonymousOwnerId()]);
  const workspace = await getBrandProjectWorkspace(id, user?.id, anonymousOwnerId);
  if (!workspace) notFound();

  return (
    <main className="workspace-home">
      <section className="workspace-home-shell">
        <nav className="nav-link-row" aria-label="Project tools">
          <Link href={`/projects/${id}/workspace`}>Workspace</Link>
          <Link href={`/projects/${id}/growth`}>Growth Suite</Link>
          <Link href={`/projects/${id}/assets`}>Brand &amp; Audience Definition</Link>
          <a href={studioUrl} target="_blank" rel="noreferrer">Open Vico Studio Generation in a new tab</a>
        </nav>
        <h1>Vico Studio Generation</h1>
        <p>Approve a production brief in Growth Suite, then import it into Vico Studio Generation to generate with ComfyUI, RunPod, or Higgsfield.</p>
        {canEmbedLocalStudio() && <iframe title="Vico Studio Generation media production" src={studioUrl} referrerPolicy="no-referrer" className="local-studio-frame" />}
      </section>
    </main>
  );
}

import { notFound } from "next/navigation";
import { ModuleHub } from "@/components/module-hub";
import { getAnonymousOwnerId } from "@/lib/anonymous-owner";
import { getBrandProjectWorkspace } from "@/lib/brand-store";
import { getLocalStudioUrl } from "@/lib/local-studio";
import { getModuleHub } from "@/lib/module-hub";
import { getCurrentUser } from "@/lib/supabase/auth-server";

export default async function WorkspacePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user, anonymousOwnerId] = await Promise.all([
    params, getCurrentUser(), getAnonymousOwnerId(),
  ]);
  const workspace = await getBrandProjectWorkspace(id, user?.id, anonymousOwnerId);
  if (!workspace) notFound();

  const projectName = workspace.latestExtraction.title ?? workspace.project.name ?? workspace.project.domain;
  return <ModuleHub {...getModuleHub(id, getLocalStudioUrl())} projectName={projectName} projectId={id} />;
}

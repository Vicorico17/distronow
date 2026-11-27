import Link from "next/link";
import { ProjectDeleteButton } from "@/components/project-delete-button";
import { getAnonymousOwnerId } from "@/lib/anonymous-owner";
import { getBrandProjects } from "@/lib/brand-store";
import { getColorEntries } from "@/lib/brand";
import type { BrandColors } from "@/lib/brand";
import type { Json } from "@/lib/supabase/types";
import { getCurrentUser } from "@/lib/supabase/auth-server";
import { isLocalWorkspace } from "@/lib/local-studio";

function colorEntries(colors: Json) {
  return getColorEntries(colors && typeof colors === "object" && !Array.isArray(colors) ? (colors as BrandColors) : {});
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric"
  }).format(new Date(value));
}

export default async function ProjectsPage() {
  const user = await getCurrentUser();
  const anonymousOwnerId = await getAnonymousOwnerId();
  const projects = await getBrandProjects(user?.id, anonymousOwnerId);
  const local = isLocalWorkspace();

  return (
    <main>
      <section className="project-hero">
        <nav>
          <Link href="/">DistroNow</Link>
          <Link className="nav-action" href="/">
            New brand
          </Link>
          <Link className="nav-action" href="/modules">Modules</Link>
          <Link className="nav-action" href="/account">
            Account
          </Link>
        </nav>
      </section>

      <section className="projects-dashboard">
        <div className="selection-header">
          <div>
            <p className="eyebrow">{user ? "Your account" : "Anonymous projects"}</p>
            <h1>Marketing OS</h1>
            <p className="projects-intro">One main app for your brand, content, distribution, acquisition, and learning loop.</p>
          </div>
          <Link className="primary-action" href={local ? "/projects/new-local" : "/"}>
            {local ? "Create a brand workspace" : "Add brand"}
          </Link>
        </div>

        <div className="project-list">
          {projects.length ? (
            projects.slice(0, 1).map((project) => {
              const colors = colorEntries(project.brandColors);

              return (
                <article className="project-list-card" key={project.id}>
                  <Link className="project-card-link" href={`/projects/${project.id}/workspace`}>
                    <span>Main marketing workspace · {project.domain}</span>
                    <strong>{project.name ?? project.domain}</strong>
                    {colors.length ? (
                      <div className="project-color-row" aria-label="Saved brand colors">
                        {colors.slice(0, 6).map(([name, value]) => (
                          <i key={name} style={{ background: value }} title={`${name}: ${value}`} />
                        ))}
                      </div>
                    ) : null}
                    <small>
                      {project.language ? `${project.language} · ` : null}
                      Updated {formatDate(project.updatedAt)}
                    </small>
                  </Link>
                  <ProjectDeleteButton projectId={project.id} projectName={project.name ?? project.domain} />
                </article>
              );
            })
          ) : (
            <div className="draft-empty">
              <div>
                <h3>No brand workspaces yet</h3>
                <p>{local ? "Enter your brand details to create a workspace." : "Extract a website to create the first workspace."}</p>
              </div>
              <Link className="primary-action" href={local ? "/projects/new-local" : "/"}>
                Add brand
              </Link>
            </div>
          )}
        </div>
        {projects.length > 1 ? (
          <details className="archived-projects">
            <summary>Show {projects.length - 1} other brand workspace{projects.length === 2 ? "" : "s"}</summary>
            <div className="project-list archived-project-list">
              {projects.slice(1).map((project) => (
                <article className="project-list-card" key={project.id}>
                  <Link className="project-card-link" href={`/projects/${project.id}/workspace`}>
                    <span>{project.domain}</span>
                    <strong>{project.name ?? project.domain}</strong>
                    <small>Updated {formatDate(project.updatedAt)}</small>
                  </Link>
                  <ProjectDeleteButton projectId={project.id} projectName={project.name ?? project.domain} />
                </article>
              ))}
            </div>
          </details>
        ) : null}
      </section>
    </main>
  );
}

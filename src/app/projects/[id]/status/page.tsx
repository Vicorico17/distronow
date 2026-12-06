import { CalendarDays, FileText, Radio, UsersRound } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProjectStatusRefresh } from "@/components/project-status-refresh";
import { getAnonymousOwnerId } from "@/lib/anonymous-owner";
import { getBrandAudiences, getBrandProjectWorkspace, getCampaigns, getMarketingAssets } from "@/lib/brand-store";
import { getCurrentUser } from "@/lib/supabase/auth-server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";
import styles from "./status.module.css";

const stateLabels: Record<string, string> = {
  approved: "Approved", archived: "Archived", draft: "Draft", edited: "Edited",
  failed: "Failed", generated: "Draft", published: "Published", queued: "Queued",
  review: "In review", running: "In progress", scheduled: "Scheduled",
};

function textField(value: Json, key: string) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const field = value[key];
  return typeof field === "string" && field.trim() ? field : undefined;
}

function Status({ value }: { value: string }) {
  return <span className={styles.state} data-status={value}>{stateLabels[value] ?? value.replaceAll("_", " ")}</span>;
}

function Details({ label, content }: { label: string; content?: string | null }) {
  return content ? <details className={styles.details}><summary>{label}</summary><p>{content}</p></details> : null;
}

export default async function ProjectStatusPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user, anonymousOwnerId] = await Promise.all([params, getCurrentUser(), getAnonymousOwnerId()]);
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) notFound();

  const workspace = await getBrandProjectWorkspace(id, user?.id, anonymousOwnerId);
  if (!workspace) notFound();
  const { project, postDrafts } = workspace;
  const db = createSupabaseAdminClient();
  const [campaigns, audiences, assets, briefs] = await Promise.all([
    getCampaigns(id),
    getBrandAudiences(id),
    getMarketingAssets(id),
    db?.from("growth_jobs")
      .select("id,name,status,payload,updated_at")
      .eq("project_id", id)
      .in("payload->>workflow", ["strategy", "production-brief", "hook-experiment"])
      .neq("status", "archived")
      .order("updated_at", { ascending: false })
      .limit(30),
  ]);
  const name = project.brandName ?? project.name ?? project.domain;
  const hookDrafts = postDrafts.filter(draft => draft.settings?.hook);
  const otherDrafts = postDrafts.filter(draft => !draft.settings?.hook);
  const scripts = assets.filter(asset => asset.assetType === "Short-form video script");
  const content = assets.filter(asset => asset.assetType !== "Short-form video script");
  const audienceNames = new Map(audiences.map(audience => [audience.id, audience.name]));
  const home = `/projects/${id}`;

  return <main className={styles.board}>
    <div className={styles.shell}>
      <nav className={styles.nav} aria-label="Project tools">
        <Link href="/projects">Projects</Link>
        <Link href={`${home}/workspace`}>Workspace</Link>
        <Link href={`${home}/assets`}>Brand &amp; Audience Definition</Link>
        <Link href={`${home}/growth`}>Growth Suite</Link>
      </nav>
      <header className={styles.header}>
        <div>
          <p>Campaign status board</p>
          <h1>{name}</h1>
          {project.brandDescription && <p className={styles.description}>{project.brandDescription}</p>}
        </div>
        <div className={styles.refresh}>
          <p><Radio size={16} aria-hidden="true" /> Updates every 5 seconds</p>
          <ProjectStatusRefresh />
        </div>
      </header>
      <div className={styles.grid}>
        <section className={styles.section} aria-labelledby="campaigns-heading">
          <h2 id="campaigns-heading"><CalendarDays aria-hidden="true" /> Campaigns &amp; briefs</h2>
          {!campaigns.length && !briefs?.data?.length && <p className={styles.empty}>No saved campaigns or briefs yet.</p>}
          {briefs?.error && <p className={styles.empty}>Briefs are temporarily unavailable.</p>}
          {campaigns.map(campaign => <article key={campaign.id} className={styles.item}>
            <h3>{campaign.name}</h3>
            {campaign.objective && <p>{campaign.objective}</p>}
            <small>{[campaign.audienceId && audienceNames.get(campaign.audienceId), `${campaign.durationDays} days`, ...campaign.channels].filter(Boolean).join(" · ")}</small>
          </article>)}
          {briefs?.data?.map(brief => <article key={brief.id} className={styles.item}>
            <div className={styles.titleRow}><h3>{brief.name}</h3><Status value={brief.status} /></div>
            <Details label="Read brief" content={textField(brief.payload, "content") ?? textField(brief.payload, "brief")} />
          </article>)}
        </section>
        <section className={styles.section} aria-labelledby="audience-heading">
          <h2 id="audience-heading"><UsersRound aria-hidden="true" /> Audience</h2>
          {!audiences.length && <p className={styles.empty}>{project.audience || "No audience defined yet."}</p>}
          {audiences.map(audience => <article key={audience.id} className={styles.item}>
            <div className={styles.titleRow}><h3>{audience.name}</h3>{audience.isPrimary && <span className={styles.state}>Primary</span>}</div>
            {audience.summary && <p>{audience.summary}</p>}
          </article>)}
        </section>
        <section className={styles.section} aria-labelledby="hooks-heading">
          <h2 id="hooks-heading"><FileText aria-hidden="true" /> Hooks &amp; scripts</h2>
          {!hookDrafts.length && !scripts.length && <p className={styles.empty}>No saved hooks or scripts yet.</p>}
          {hookDrafts.map(draft => <article key={draft.id} className={styles.item}>
            <div className={styles.titleRow}><h3>{draft.settings?.hook || draft.headline}</h3><Status value={draft.status} /></div>
            <small>{draft.channel}</small>
            <Details label="Read draft" content={draft.body} />
          </article>)}
          {scripts.map(script => <article key={script.id} className={styles.item}>
            <div className={styles.titleRow}><h3>{script.title}</h3><Status value={script.status} /></div>
            <Details label="Read script" content={textField(script.content, "body")} />
          </article>)}
        </section>
        <section className={styles.section} aria-labelledby="content-heading">
          <h2 id="content-heading"><FileText aria-hidden="true" /> Content</h2>
          {!content.length && !otherDrafts.length && <p className={styles.empty}>No saved content yet.</p>}
          {otherDrafts.map(draft => <article key={draft.id} className={styles.item}>
            <div className={styles.titleRow}><h3>{draft.headline}</h3><Status value={draft.status} /></div>
            <small>{draft.channel}</small>
            <Details label="Read copy" content={draft.body} />
          </article>)}
          {content.map(asset => <article key={asset.id} className={styles.item}>
            <div className={styles.titleRow}><h3>{asset.title}</h3><Status value={asset.status} /></div>
            <small>{asset.assetType}</small>
            <Details label="Read copy" content={textField(asset.content, "body") ?? textField(asset.content, "caption")} />
          </article>)}
        </section>
      </div>
    </div>
  </main>;
}

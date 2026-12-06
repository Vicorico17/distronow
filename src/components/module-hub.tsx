"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowRight, ArrowUpRight, AudioLines, BookOpen, Bot, Camera, ChartNoAxesCombined,
  ChevronDown, CirclePlay, Clapperboard, Compass, ContactRound, Cpu, Database, FileText,
  Focus, Image, Layers3, LayoutGrid, Mail, Megaphone, Mic, MonitorPlay, NotebookPen,
  Orbit, Rocket, ScanLine, Scissors, Search, Smartphone, Sparkles, SquareStack, Users, Video, Workflow, X,
  type LucideIcon,
} from "lucide-react";
import type { getModuleHub, HubModule } from "@/lib/module-hub";
import styles from "./module-hub.module.css";

const icons: Record<string, LucideIcon> = {
  "content-studio": Sparkles, production: Clapperboard, "video-generation": Video,
  clipro: Scissors, "content-library": BookOpen, "metadata-reencoder": ScanLine,
  "growth-suite": ChartNoAxesCombined, "leads-finder": ContactRound, "seo-geo": Search,
  "email-marketing": Mail, launched: Rocket, loro: Users, "brand-profile": Focus,
  accman: Smartphone, operations: Megaphone, migration: Database, blueprint: Workflow,
  autoart: AudioLines, streamwin: MonitorPlay, masscall: Mic, aclienti: NotebookPen,
  reclip: CirclePlay, orbit: Orbit, ttvfans: Bot, autogtm: Compass, "fal-video-runner": Video,
  heliosgen: Image, "ai-marketing-os": LayoutGrid, "script-generation": FileText,
  "emailing-leadmagnet": Mail, "character-generation": Users, slideshows: SquareStack,
  "untapped-niches": Compass, clipping: Scissors, "growth-agent-hub": Bot,
  "postiz-app": Megaphone, virality: Sparkles,
};

const references = ["Contributing projects", "Playbooks & references"] as const;

function ModuleMark({ slug }: { slug: string }) {
  const Icon = icons[slug] ?? LayoutGrid;
  return <span className={styles.icon} aria-hidden="true"><Icon /></span>;
}

function ModuleCard({ module }: { module: HubModule }) {
  return (
    <Link className={styles.card} href={module.href} aria-label={module.action}>
      <ModuleMark slug={module.slug} />
      <ArrowRight className={styles.cardArrow} aria-hidden="true" />
      <h3>{module.name}</h3>
      <p>{module.description}</p>
      {module.status ? <small>{module.status}</small> : null}
    </Link>
  );
}

type ModuleHubProps = ReturnType<typeof getModuleHub> & { projectName?: string; projectId?: string; featureAccman?: boolean };

export function ModuleHub({ groups, references: entries, projectName, projectId, featureAccman }: ModuleHubProps) {
  const [query, setQuery] = useState("");
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const filtering = terms.length > 0;
  const matches = (module: HubModule) => {
    const text = `${module.name} ${module.slug.replaceAll("-", " ")} ${module.description}`.toLowerCase();
    return terms.every((term) => text.includes(term));
  };
  const modules = groups.flatMap(({ cards }) => cards);
  const content = modules.find(({ slug }) => slug === "content-studio");
  const studio = modules.find(({ slug }) => slug === "production");
  const accman = featureAccman ? modules.find(({ slug }) => slug === "accman") : undefined;
  const featured = [accman, content, studio];
  const visibleGroups = groups.map((group) => ({
    ...group,
    cards: group.cards.filter((module) => filtering ? matches(module) : !featured.includes(module)),
  })).filter(({ cards }) => cards.length > 0);
  const visibleReferences = entries.filter(matches);
  const resultCount = visibleGroups.reduce((count, { cards }) => count + cards.length, 0) + visibleReferences.length;

  return (
    <main className={styles.hub}>
      <div className={styles.shell}>
        <nav className={styles.top} aria-label="Main navigation">
          <Link className={styles.brand} href="/"><span aria-hidden="true"><LayoutGrid /></span>DistroNow</Link>
          <div className={styles.topLinks}>
            {projectId ? <Link href={`/projects/${projectId}/status`}>Campaign status board</Link> : null}
            {studio ? <Link href={studio.href}>{studio.name}</Link> : null}
            <Link href="/projects">Projects</Link>
            {projectName ? <Link href="/account">Account</Link> : <Link href="/process">Process</Link>}
          </div>
        </nav>

        <header className={styles.heading}>
          {projectName ? <p className={styles.eyebrow}>{projectName}</p> : null}
          <h1>All modules</h1>
          <p>Create content, grow your audience, and manage marketing from one workspace.</p>
        </header>

        <div className={styles.search}>
          <Search aria-hidden="true" />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search modules…" aria-label="Search modules" />
          {query ? <button type="button" aria-label="Clear search" onClick={() => setQuery("")}><X aria-hidden="true" /></button> : null}
        </div>

        {content && !filtering ? (
          <section className={styles.featured} aria-label="Featured modules" data-studio={Boolean(studio)} data-accman={Boolean(accman)}>
            {accman ? (
              <Link className={styles.accmanCard} href={accman.href} aria-label="Open ACCMAN">
                <ModuleMark slug={accman.slug} />
                <h2>{accman.name}</h2>
                <p>View your phone rack and manage Google, TikTok, and Instagram accounts.</p>
                <span className={styles.heroAction}>Open ACCMAN <ArrowRight aria-hidden="true" /></span>
                <div className={styles.phoneArt} aria-hidden="true">
                  <span /><span /><span />
                </div>
              </Link>
            ) : null}
            <Link className={styles.heroCard} href={content.href} aria-label={content.action}>
              <div className={styles.heroContent}>
                <ModuleMark slug={content.slug} />
                <h2>{content.name}</h2>
                <p>{content.description}</p>
                <span className={styles.heroAction}>{content.action} <ArrowRight aria-hidden="true" /></span>
              </div>
              <div className={styles.art} aria-hidden="true">
                <span className={styles.artPaper}><FileText /></span>
                <span className={styles.artImage}><Camera /></span>
                <span className={styles.artPlay}><CirclePlay /></span>
              </div>
            </Link>
            {studio ? (
              <Link className={styles.studioCard} href={studio.href} aria-label={studio.action}>
                <ModuleMark slug={studio.slug} />
                <ArrowUpRight className={styles.cardArrow} aria-hidden="true" />
                <h2>{studio.name}</h2>
                <p>Create images and video with three generation options.</p>
                <ul>
                  <li><Cpu aria-hidden="true" /> Local ComfyUI</li>
                  <li><Layers3 aria-hidden="true" /> RunPod</li>
                  <li><Sparkles aria-hidden="true" /> Higgsfield</li>
                </ul>
                <span className={styles.studioAction}>{studio.action} <ArrowRight aria-hidden="true" /></span>
              </Link>
            ) : null}
          </section>
        ) : null}

        {!filtering ? (
          <nav className={styles.categories} aria-label="Module categories">
            {groups.map(({ id, name }) => <a key={id} href={`#${id}`}>{name}</a>)}
            {entries.length ? <a href="#references">References</a> : null}
          </nav>
        ) : <p className={styles.results} role="status">{resultCount} {resultCount === 1 ? "result" : "results"}</p>}

        {visibleGroups.map(({ id, name, description, cards }) => (
          <section className={styles.group} id={id} key={id} aria-labelledby={`heading-${id}`}>
            <h2 id={`heading-${id}`}>{name}</h2>
            <p className={styles.groupDescription}>{description}</p>
            <div className={styles.grid}>{cards.map((module) => <ModuleCard key={module.slug} module={module} />)}</div>
          </section>
        ))}

        {visibleReferences.length ? (
          <section className={styles.group} id="references" aria-labelledby="heading-references">
            <h2 id="heading-references">References</h2>
            {references.map((category) => {
              const cards = visibleReferences.filter((entry) => entry.category === category);
              return cards.length ? (
                <details key={category} className={styles.references} open={filtering || undefined}>
                  <summary>{category}<span>{cards.length}<ChevronDown aria-hidden="true" /></span></summary>
                  <div className={styles.grid}>{cards.map((module) => <ModuleCard key={module.slug} module={module} />)}</div>
                </details>
              ) : null;
            })}
          </section>
        ) : null}
      </div>
    </main>
  );
}

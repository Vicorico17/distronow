import { MODULE_DIRECTORY } from "./module-directory";

export type HubModule = {
  slug: string;
  name: string;
  description: string;
  href: string;
  route?: string;
  status?: string;
  action?: string;
};

const sections = [
  { id: "create", name: "Create", description: "Make and refine content for your brand.", modules: ["content-studio", "production", "video-generation", "clipro", "content-library", "metadata-reencoder"] },
  { id: "grow", name: "Grow", description: "Find an audience, test what works, and plan your next campaign.", modules: ["growth-suite", "leads-finder", "seo-geo", "email-marketing", "launched", "loro"] },
  { id: "manage", name: "Manage", description: "Keep brand details, accounts, and publishing work organized.", modules: ["brand-profile", "accman", "operations", "migration", "blueprint"] },
  { id: "companions", name: "Companion apps", description: "Explore related tools for music, streaming, and voice campaigns.", modules: ["autoart", "streamwin", "masscall"] },
] as const;

const presentation: Record<string, Partial<HubModule>> = {
  "content-studio": { name: "Brand & Audience Definition", description: "Define your brand and audience, plan the campaign strategy, and write copy, hooks, and scripts.", route: "assets", action: "Open Brand & Audience Definition" },
  "growth-suite": { name: "Growth Suite", description: "Research markets, draft landing pages, plan campaigns, and review results.", route: "growth", action: "Open Growth Suite" },
  "leads-finder": { description: "Find potential buyers, review outreach, and track conversations.", route: "leads-finder" },
  production: { name: "Vico Studio Generation", description: "Generate images and video with local ComfyUI, RunPod, or Higgsfield.", route: "production", action: "Open Vico Studio Generation", status: "Local workspace" },
  "video-generation": { name: "AI Video", description: "Explore video-generation options and produce product videos in the campaign workspace.", status: "Partially connected" },
  clipro: { name: "Video Clipping", description: "Explore ClipRO’s workflow for turning long videos into short clips.", status: "Workflow guide" },
  "content-library": { name: "Content Playbooks", description: "Browse proven formats, hooks, angles, and publishing approaches.", route: "content-library" },
  "metadata-reencoder": { name: "Image Re-encoder", description: "Re-encode an image locally in your browser.", status: "Browser tool" },
  "seo-geo": { name: "Search & AI Visibility", description: "Plan how customers discover your brand in search and AI answers.", status: "Workflow guide" },
  "email-marketing": { description: "Plan newsletters, subscriber journeys, and nurture campaigns.", status: "Workflow guide" },
  launched: { name: "Launch Planning", description: "Plan launch channels, submissions, and follow-up with Launched.", status: "Workflow guide" },
  loro: { name: "Creator Campaigns", description: "Manage creator shortlists and campaign selections in LORO." },
  accman: { name: "ACCMAN", description: "Assign Google, TikTok, and Instagram accounts to phones and track sign-in progress." },
  "brand-profile": { name: "Brand Profile", description: "Review the brand details and evidence used by your marketing tools.", route: "" },
  operations: { name: "Publishing Operations", description: "Organize approved content, publishing plans, and campaign records.", route: "operations" },
  migration: { name: "Data Import", description: "Bring supported records from other tools into this project.", route: "modules/migration" },
  blueprint: { name: "Workspace Blueprint", description: "See how the modules fit together and what each one covers.", route: "blueprint" },
  autoart: { name: "AutoArt", description: "Explore music releases and promotion workflows.", status: "Companion app" },
  streamwin: { name: "Streamwin", description: "Explore the prototype for livestream content and chat agents.", status: "Prototype" },
  masscall: { name: "MassCall", description: "Explore voice outreach and booking workflows.", status: "Companion app" },
};

export function getModuleHub(projectId?: string, studioUrl?: string | null) {
  const home = projectId ? `/projects/${projectId}` : undefined;
  const groups = sections.map(({ modules, ...section }) => ({
    ...section,
    cards: modules.flatMap((slug): HubModule[] => {
      const entry = MODULE_DIRECTORY.find((module) => module.slug === slug);
      const publicHref = slug === "production" ? studioUrl : entry?.href;
      if ((slug === "production" && !studioUrl) || (!home && !publicHref)) return [];
      const details = presentation[slug] ?? {};
      const route = details.route ?? `modules/${slug}`;
      const href = home ? (route ? `${home}/${route}` : home) : publicHref;
      if (!href) return [];
      return [{
        slug,
        name: details.name ?? entry?.name ?? slug,
        description: details.description ?? entry?.description ?? "",
        href,
        status: details.status,
        action: details.action,
      }];
    }),
  })).filter(({ cards }) => cards.length > 0);

  const references = MODULE_DIRECTORY.filter(({ category }) => category !== "Product modules").map((entry) => ({
    slug: entry.slug, name: entry.name, description: entry.description, href: entry.href, category: entry.category,
  }));

  return { groups, references };
}

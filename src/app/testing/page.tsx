import Link from "next/link";
import { MODULE_DIRECTORY } from "@/lib/module-directory";

const areas = [
  { title: "Growth Suite", status: "Interactive test session", description: "Explore 24 workflows. Run HTML checks, edit sample work, approve it, export it, and test persistence in this browser.", href: "/testing/growth", action: "Test Growth Suite" },
  { title: "Acquisition pipeline", status: "Interactive demo", description: "Test buyer approval, outreach simulation, replies, meetings, suppression, and customer outcomes. Demo sends do not contact anyone.", href: "/leads-finder", action: "Test acquisition" },
  { title: "All projects and categories", status: `${MODULE_DIRECTORY.length} overview pages`, description: "Inspect each product's purpose, current implementation, and limitations. Overview pages do not imply live execution.", href: "/modules", action: "Explore all modules" },
  { title: "Metadata Reencoder", status: "Working browser utility", description: "Try image re-encoding with a local file and download the result.", href: "/modules/metadata-reencoder", action: "Test image utility" },
];

export default function TestingPage() {
  return <main className="process-page">
    <nav><Link href="/" className="brand-mark">DistroNow</Link><span className="nav-link-row"><Link href="/modules">Modules</Link><Link href="/projects">Live projects</Link></span></nav>
    <section className="process-hero"><p className="eyebrow">Start testing</p><h1>Try DistroNow, one workflow at a time.</h1><p>These test areas work without a login. Browser test data stays separate from project records. Live AI workflows need a working project database and configured providers.</p></section>
    <section className="module-directory"><div className="module-grid">{areas.map((area) => <article className="module-card" key={area.href}><small>{area.status}</small><h2>{area.title}</h2><p>{area.description}</p><Link className="module-card-link" href={area.href}>{area.action} →</Link></article>)}</div></section>
    <section className="process-hero"><h2>Suggested first pass</h2><ol><li>Open Growth Suite, create a sample, edit it, and approve it.</li><li>Edit the approved version and check that approval resets.</li><li>Reload the page and export your saved test work.</li><li>Run an HTML audit, then try the acquisition lifecycle.</li><li>Browse the module directory and note the next workflows you want to test live.</li></ol></section>
  </main>;
}

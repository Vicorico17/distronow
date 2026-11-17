import Link from "next/link";
import { GrowthDashboard } from "@/components/growth-dashboard";

export default function GrowthTestingPage() {
  return <main className="workspace-home"><section className="workspace-home-shell">
    <nav className="nav-link-row"><Link href="/testing">Testing home</Link><Link href="/modules">All modules</Link><Link href="/projects">Live projects</Link></nav>
    <p className="eyebrow">DistroNow testing</p><h1>Try the Growth Suite</h1>
    <GrowthDashboard demo />
  </section></main>;
}

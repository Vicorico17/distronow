import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocalWorkspace } from "@/lib/local-studio";
import { getCurrentUser } from "@/lib/supabase/auth-server";

export default async function NewLocalProject({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!isLocalWorkspace()) notFound();
  const [user, { error }] = await Promise.all([getCurrentUser(), searchParams]);

  return (
    <main className="workspace-home">
      <section className="workspace-home-shell">
        <Link href="/projects">Projects</Link>
        <h1>Create a brand workspace</h1>
        {user ? (
          <form action="/api/brand/local" method="post" className="field local-brand-form">
            <label>Brand name<input name="name" required maxLength={120} /></label>
            <label>What you offer and who it helps<textarea name="description" required maxLength={3000} rows={5} /></label>
            <label>Website (optional)<input name="website" placeholder="example.com" maxLength={1000} /></label>
            {error === "input" && <p role="alert">Check your brand details and website address.</p>}
            {error === "storage" && <p role="alert">Could not save the project. Check the local database and try again.</p>}
            <button className="primary-action" type="submit">Create workspace</button>
          </form>
        ) : <p><Link href="/account">Sign in to your local account</Link> to create and save a brand workspace.</p>}
      </section>
    </main>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { GROWTH_WORKFLOWS } from "@/lib/growth/catalog";
import type { GrowthJob } from "@/lib/growth/state";
import { clearGrowthDemo, readGrowthDemo, runGrowthDemo } from "@/lib/growth/demo";
import styles from "./growth-dashboard.module.css";

function downloadFile(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function GrowthDashboard({ projectId, demo = false, localText = false }: { projectId?: string; demo?: boolean; localText?: boolean }) {
  const [jobs, setJobs] = useState<GrowthJob[]>([]);
  const [workflowId, setWorkflowId] = useState<string>("strategy");
  const [brief, setBrief] = useState("");
  const [language, setLanguage] = useState("English");
  const [category, setCategory] = useState("All");
  const [selected, setSelected] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const endpoint = `/api/projects/${projectId}/growth`;
  const workflow = GROWTH_WORKFLOWS.find((item) => item.id === workflowId)!;
  const job = jobs.find((item) => item.id === selected);
  const read = useCallback(async (signal?: AbortSignal): Promise<GrowthJob[]> => {
      if (demo) return readGrowthDemo();
      const response = await fetch(endpoint, { signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      return data.jobs;
  }, [demo, endpoint]);
  async function load() {
    try {
      setJobs(await read());
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load work."); }
  }
  useEffect(() => {
    const controller = new AbortController();
    read(controller.signal).then((items) => {
      if (!controller.signal.aborted) setJobs(items);
    }).catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load work."); });
    return () => controller.abort();
  }, [read]);
  async function act(action: object) {
    setBusy(true); setError("");
    try {
      let data: { job: GrowthJob };
      if (demo) data = { job: runGrowthDemo(action) };
      else {
        const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action) });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        data = body;
      }
      setJobs((previous) => [data.job, ...previous.filter((item) => item.id !== data.job.id)]);
      setSelected(data.job.id); setContent(data.job.payload.content);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Request failed. Reload before retrying."); }
    finally { setBusy(false); }
  }
  function download() {
    if (!job) return;
    const blob = new Blob([`${demo ? "TEST SESSION — not a production record\n\n" : ""}# ${job.name}\n\nStatus: ${job.status}\n\n${job.payload.content}\n\nSources:\n${job.payload.sources.map((source) => `${source.title}: ${source.url}`).join("\n")}`], { type: "text/markdown" });
    downloadFile(`${job.payload.workflow}-${job.id}.md`, blob);
  }
  function exportProductionBrief() {
    if (!job || demo || job.status !== "approved" || job.payload.workflow !== "production-brief" || content !== job.payload.content) return;
    const prompt = job.payload.content.trim();
    if (!prompt || prompt.length > 20000) {
      setError("Save and approve a production prompt of 20,000 characters or fewer before exporting.");
      return;
    }
    const brief = { format: "distronow-production-v1", id: job.id, title: job.name, prompt };
    downloadFile(`production-brief-${job.id}.json`, new Blob([JSON.stringify(brief, null, 2)], { type: "application/json" }));
  }
  return <div className={styles.suite}>
    {demo ? <section className={styles.panel} aria-label="Test session"><strong>TEST SESSION · SAVED IN THIS BROWSER ONLY</strong><p>HTML checks run on your pasted markup. All other workflows use a fixed sample template to test review controls. No AI generation, web research, sending, or publishing runs here.</p><button onClick={() => { try { clearGrowthDemo(); setJobs([]); setSelected(null); setError(""); } catch { setError("Browser storage is unavailable."); } }}>Clear test records</button></section> : <p>Native research, strategy, content, and campaign planning. AI runs require sign-in and a configured AI provider. Approval saves your decision; publishing and sending are separate actions.</p>}
    <div className={styles.filters} aria-label="Workflow categories">{["All", ...new Set(GROWTH_WORKFLOWS.map((item) => item.category))].map((item) => <button type="button" aria-pressed={category === item} key={item} onClick={() => setCategory(item)}>{item}</button>)}</div>
    <div className={styles.grid}>{GROWTH_WORKFLOWS.filter((item) => category === "All" || category === item.category).map((item) => <button className={styles.card} aria-pressed={workflowId === item.id} key={item.id} onClick={() => setWorkflowId(item.id)}><small>{item.category} · {item.mode === "local" ? "Measured HTML checks" : demo ? "Sample review" : item.mode === "research" ? "Web research" : "AI draft"}</small><strong>{item.name}</strong><span>{item.output}</span></button>)}</div>
    <form className={styles.panel} onSubmit={(event) => { event.preventDefault(); void act({ action: "run", workflow: workflowId, brief, language, requestId: crypto.randomUUID() }); }}>
      <h2>{workflow.name}</h2><p>{workflow.output}</p>
      {localText && workflow.mode === "draft" && <p>Drafts run on your configured local text model.</p>}
      <label>Output language<input required maxLength={80} minLength={2} value={language} onChange={(event) => setLanguage(event.target.value)} /></label>
      <label>{workflow.mode === "local" ? "HTML document to audit" : "Brief, evidence, audience, and constraints"}<textarea required minLength={3} maxLength={12000} rows={7} value={brief} onChange={(event) => setBrief(event.target.value)} placeholder={workflow.mode === "local" ? "Paste HTML here" : "Describe the result you need. Include facts, relevant URLs, geography, or source metrics."} /></label>
      <button disabled={busy} type="submit">{busy ? "Working…" : workflow.mode === "local" ? "Run HTML checks" : demo ? "Create sample for review" : "Generate for review"}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    <section className={styles.panel}><h2>Saved work ({jobs.length})</h2><button disabled={busy} onClick={() => { setSelected(null); void load(); }}>Reload saved work</button>
      {!jobs.length && <p>No runs yet. Choose a workflow above to create your first result.</p>}
      <div className={styles.grid}>{jobs.map((item) => <button key={item.id} aria-pressed={selected === item.id} onClick={() => { setSelected(item.id); setContent(item.payload.content); }}><strong>{item.name}</strong><span>{item.status} · {new Date(item.created_at).toLocaleString()}</span></button>)}</div>
    </section>
    {job && <section className={styles.panel} aria-label="Review saved work"><h2>{job.name}</h2><p>Status: {job.status}</p><p>{job.payload.brief}</p>
      {job.status === "running" ? <p>This run has not finished. Reload to check its status. If interrupted, its result may be unavailable.</p> : job.status === "failed" ? <p role="alert">{job.payload.error}</p> : <>
        <label htmlFor="growth-result">Result</label><textarea id="growth-result" rows={20} maxLength={80000} value={content} onChange={(event) => setContent(event.target.value)} />
        <div className={styles.filters}><button disabled={busy || !content.trim() || content === job.payload.content} onClick={() => void act({ action: "edit", id: job.id, version: job.updated_at, content })}>Save edit & return to review</button>
          <button disabled={busy || job.status !== "review" || content !== job.payload.content} onClick={() => void act({ action: "status", id: job.id, version: job.updated_at, status: "approved" })}>Approve saved version</button>
          <button disabled={busy || job.status === "review"} onClick={() => void act({ action: "status", id: job.id, version: job.updated_at, status: "review" })}>Return to review</button>
          <button disabled={busy || job.status === "archived"} onClick={() => void act({ action: "status", id: job.id, version: job.updated_at, status: "archived" })}>Archive</button><button onClick={download}>Export saved version</button>
          {!demo && job.payload.workflow === "production-brief" && <button disabled={busy || job.status !== "approved" || content !== job.payload.content} onClick={exportProductionBrief}>Export for Vico Studio Generation</button>}
        </div>
        <h3>Sources</h3>{job.payload.sources.length ? <ul>{job.payload.sources.map((source) => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a></li>)}</ul> : <p>Based on supplied material; no independent web citations.</p>}
        <details><summary>Run details & review history</summary><p>Model: {job.payload.model}. Tokens: {job.payload.inputTokens} input / {job.payload.outputTokens} output.</p><ul>{job.payload.history.map((item, index) => <li key={index}>{item.at}: {item.action}</li>)}</ul></details>
      </>}
    </section>}
  </div>;
}

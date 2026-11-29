"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { accmanPlatforms, accmanSearchFields, setupLabels, setupStatuses, type SetupStatus } from "@/lib/accman-setup";

type Account = {
  id: string;
  email: string | null;
  label: string;
  device_label: string;
  instagram_username: string;
  tiktok_username: string;
  updated_at: string;
  google_status: SetupStatus;
  instagram_status: SetupStatus;
  tiktok_status: SetupStatus;
  passwordSaved: boolean;
};

type SearchField = keyof typeof accmanSearchFields;

type Phone = { id: string; model: string; suffix: string; state: string };

const deviceActions = [
  { app: "google", label: "Google account settings" },
  { app: "tiktok", label: "TikTok" },
  { app: "instagram", label: "Instagram" },
] as const;

function AccmanPhoneControls({ onUsePhone }: { onUsePhone: (label: string) => void }) {
  const [phones, setPhones] = useState<Phone[]>([]);
  const [selected, setSelected] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const phone = phones.find(item => item.id === selected && item.state === "device");

  const loadPhones = useCallback((signal?: AbortSignal) => {
    return fetch("/api/accman/devices", { cache: "no-store", signal }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not read the connected phones.");
      setPhones(data.devices);
      setStatus(data.configured ? `${data.devices.filter((item: Phone) => item.state === "device").length} ready in ControlPhone` : "Open ControlPhone to connect the Android phones.");
    }).catch(error => {
      if (signal?.aborted) return;
      setPhones([]);
      setStatus(error instanceof Error ? error.message : "Could not read the connected phones.");
    });
  }, []);

  useEffect(() => {
    const request = new AbortController();
    void loadPhones(request.signal);
    return () => request.abort();
  }, [loadPhones]);

  async function openApp(action: (typeof deviceActions)[number]) {
    if (!phone) return;
    setBusy(true);
    try {
      const response = await fetch("/api/accman/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: phone.id, app: action.app }),
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not open the selected app.");
      const screen = data.destination === "play-store" ? `${action.label} in Google Play` : action.label;
      setStatus(`Opened ${screen} on ${phone.model} · ${phone.suffix}. Continue on the phone or in ControlPhone.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not open the selected app.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="accman-phone-controls" aria-label="Connected phones">
    <div className="operation-panel-head"><span>Connected phones</span><button className="secondary-action" type="button" disabled={busy} onClick={() => void loadPhones()}>Refresh phones</button></div>
    <label>Choose one phone <select aria-label="Choose one phone" value={phone?.id ?? ""} onChange={event => setSelected(event.target.value)} disabled={busy}>
      <option value="">Select a phone by serial suffix</option>
      {phones.map(item => <option key={item.id} value={item.id} disabled={item.state !== "device"}>
        {item.model} · {item.suffix}{item.state !== "device" ? ` · ${item.state}` : ""}
      </option>)}
    </select></label>
    <div className="accman-vault-actions">
      <button className="secondary-action" type="button" disabled={!phone || busy} onClick={() => phone && onUsePhone(`${phone.model} · ${phone.suffix}`)}>Use as phone label</button>
      {deviceActions.map(action => <button key={action.app} className="secondary-action" type="button" disabled={!phone || busy} onClick={() => void openApp(action)}>Open {action.label}</button>)}
    </div>
    <small role="status">{status}</small>
  </section>;
}

export function AccmanAccountVault({ localDevices = false }: { localDevices?: boolean }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [searchField, setSearchField] = useState<SearchField>("device_label");
  const [queryField, setQueryField] = useState<SearchField>("device_label");
  const [editing, setEditing] = useState<Account | null>(null);
  const [password, setPassword] = useState<{ id: string; value: string } | null>(null);
  const [message, setMessage] = useState("Loading accounts...");
  const [busy, setBusy] = useState(false);
  const [importText, setImportText] = useState("");
  const importCount = importText.split(/\r?\n/).filter(line => line.trim()).length;
  const phoneLabel = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), search: query, field: queryField });
    const response = await fetch(`/api/accman/accounts?${params}`, { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Could not load accounts.");
    setAccounts(result.accounts);
    setTotal(result.total);
    setMessage("");
  }, [page, query, queryField]);

  // Load account rows when the search or page changes.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load().catch((error) => setMessage(error.message)); }, [load]);

  async function send(body: Record<string, unknown>) {
    const response = await fetch("/api/accman/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Account action failed.");
    return result;
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setMessage("Saving account...");
    try {
      await send({
        action: editing ? "update" : "create",
        ...(editing ? { id: editing.id } : {}),
        email: values.get("email"),
        label: values.get("label"),
        deviceLabel: values.get("deviceLabel"),
        instagramUsername: values.get("instagramUsername"),
        tiktokUsername: values.get("tiktokUsername"),
        ...Object.fromEntries(accmanPlatforms.map(platform => [platform.field, values.get(platform.field)])),
        ...(values.get("emailPassword") ? { emailPassword: values.get("emailPassword") } : {}),
      });
      form.reset();
      setEditing(null);
      setPassword(null);
      setPage(0);
      await load();
      setMessage("Account saved.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save account."); }
    finally { setBusy(false); }
  }

  async function remove(account: Account) {
    if (!window.confirm(`Delete the account set for ${account.device_label || account.email}?`)) return;
    setBusy(true);
    try {
      await send({ action: "delete", id: account.id });
      if (password?.id === account.id) setPassword(null);
      if (editing?.id === account.id) setEditing(null);
      await load();
      setMessage("Account deleted.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not delete account."); }
    finally { setBusy(false); }
  }

  async function reveal(account: Account) {
    if (password?.id === account.id) { setPassword(null); return; }
    try {
      const result = await send({ action: "reveal", id: account.id });
      setPassword({ id: account.id, value: result.password });
      setMessage("");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not show password."); }
  }

  async function importRows(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const lines = importText.split(/\r?\n/).filter(line => line.trim());
    if (lines.length > 100) { setMessage("Import up to 100 rows at a time."); return; }
    const cells = lines.map((line) => line.split("\t").map((cell, index) => index === 1 ? cell : cell.trim()));
    if (cells.some((row) => row.length < 4 || row.length > 6 || !row[0])) {
      setMessage("Use four to six tab-separated columns, starting with the Google email. Keep empty columns for missing details.");
      return;
    }
    setBusy(true);
    setMessage("Importing accounts...");
    try {
      const result = await send({ action: "import", rows: cells.map(([email, emailPassword, instagramUsername, tiktokUsername, label = "", deviceLabel = ""]) => ({
        email, ...(emailPassword ? { emailPassword } : {}), instagramUsername, tiktokUsername, label, deviceLabel,
      })) });
      setImportText("");
      setPage(0);
      await load();
      setMessage(`Imported ${result.imported} accounts.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not import accounts."); }
    finally { setBusy(false); }
  }

  return (
    <section className="accman-vault">
      <div className="core-utility-header">
        <div><h2>Phone setup and accounts</h2><p>Label a phone, add the accounts as you set them up, and mark each platform signed in after you confirm it on the device.</p></div>
        <strong>{total} account set{total === 1 ? "" : "s"}</strong>
      </div>
      {localDevices && <AccmanPhoneControls onUsePhone={(label) => {
        if (!phoneLabel.current) return;
        phoneLabel.current.value = label;
        phoneLabel.current.focus();
      }} />}
      <form key={editing?.id ?? "new"} className="core-utility-form accman-vault-form" onSubmit={save} autoComplete="off">
        <div className="operation-panel-head"><span>{editing ? `Edit ${editing.device_label || editing.email}` : "Add an account set"}</span><small>Start with a phone label or Google email</small></div>
        <div className="accman-vault-fields">
          <label>Phone label <input ref={phoneLabel} name="deviceLabel" defaultValue={editing?.device_label ?? ""} placeholder="Phone 01" maxLength={80} /></label>
          <label>Account name <input name="label" defaultValue={editing?.label ?? ""} placeholder="Optional label" maxLength={120} /></label>
          <label>Google email <input name="email" type="email" defaultValue={editing?.email ?? ""} placeholder="name@example.com" maxLength={254} autoComplete="off" /></label>
          <label>Google password (optional) <input name="emailPassword" type="password" placeholder={editing?.passwordSaved ? "Leave blank to keep saved password" : "Leave blank to skip saving"} maxLength={4096} autoComplete="new-password" /></label>
          <label>Instagram username <input name="instagramUsername" defaultValue={editing?.instagram_username ?? ""} placeholder="@instagram" maxLength={100} /></label>
          <label>TikTok username <input name="tiktokUsername" defaultValue={editing?.tiktok_username ?? ""} placeholder="@tiktok" maxLength={100} /></label>
        </div>
        <fieldset className="accman-setup-fields"><legend>On-device sign-in</legend>
          {accmanPlatforms.map(platform => <label key={platform.field}>{platform.label}<select name={platform.field} aria-label={`${platform.label} sign-in status`} defaultValue={editing?.[platform.status] ?? "pending"}>
            {setupStatuses.map(status => <option key={status} value={status}>{setupLabels[status]}</option>)}
          </select></label>)}
        </fieldset>
        <div className="accman-vault-actions"><button className="primary-action" disabled={busy} type="submit">{editing ? "Save changes" : "Add account"}</button>{editing && <button className="secondary-action" type="button" onClick={() => setEditing(null)}>Cancel</button>}</div>
      </form>
      <details className="accman-vault-import">
        <summary>Bulk add from a spreadsheet</summary>
        <form onSubmit={importRows}>
          <p>Paste up to 100 tab-separated rows. Start with Google email, then password, Instagram, TikTok, account name, and phone label. Keep blank columns for missing details. Existing emails stop the import.</p>
          <textarea value={importText} onChange={(event) => setImportText(event.target.value)} placeholder={"name@example.com\t\t@instagram\t@tiktok\tAccount name\tPhone 01"} aria-label="Account rows to import" required spellCheck={false} autoComplete="off" />
          <button className="secondary-action" type="submit" disabled={busy}>{importCount ? `Import ${importCount} account${importCount === 1 ? "" : "s"}` : "Import accounts"}</button>
        </form>
      </details>
      <form className="accman-vault-search" onSubmit={(event) => { event.preventDefault(); setPage(0); setQuery(search.trim()); setQueryField(searchField); setPassword(null); }}>
        <select value={searchField} aria-label="Search field" onChange={(event) => setSearchField(event.target.value as SearchField)}>
          {Object.entries(accmanSearchFields).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search by ${accmanSearchFields[searchField].toLowerCase()}`} aria-label="Search account sets" />
        <button className="secondary-action" type="submit">Search</button>
        {query && <button className="secondary-action" type="button" onClick={() => { setSearch(""); setQuery(""); setPage(0); }}>Clear</button>}
      </form>
      <p className="accman-vault-message" role="status">{message}</p>
      <div className="accman-vault-list">
        {accounts.map((account) => <article key={account.id}>
          <div><strong>{account.device_label || account.label || account.email}</strong>
            {account.device_label && account.label && <small>{account.label}</small>}
            <dl className="accman-setup-summary">
              {accmanPlatforms.map(platform => {
                const identity = platform.label === "Google" ? account.email : platform.label === "TikTok" ? account.tiktok_username : account.instagram_username;
                const status = account[platform.status];
                return <div key={platform.field}><dt>{platform.label}</dt><dd><span className="accman-setup-status" data-status={status}>{setupLabels[status]}</span>{identity && <span>{platform.label === "Google" ? identity : `@${identity}`}</span>}</dd></div>;
              })}
            </dl>
            {password?.id === account.id && <code className="accman-vault-password">{password.value}</code>}
          </div>
          <div className="accman-vault-row-actions">{account.passwordSaved && <button type="button" disabled={busy} onClick={() => void reveal(account)}>{password?.id === account.id ? "Hide password" : "Show password"}</button>}<button type="button" disabled={busy} onClick={() => { setEditing(account); setPassword(null); }}>Edit setup</button><button type="button" disabled={busy} onClick={() => void remove(account)}>Delete</button></div>
        </article>)}
        {!accounts.length && !message && <p>{query ? "No account sets match." : "Add your first phone or Google email above."}</p>}
      </div>
      {total > 50 && <div className="accman-vault-pagination"><button className="secondary-action" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1} of {Math.ceil(total / 50)}</span><button className="secondary-action" disabled={(page + 1) * 50 >= total} onClick={() => setPage(page + 1)}>Next</button></div>}
    </section>
  );
}

"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Camera, Music, RefreshCw, Smartphone, X } from "lucide-react";
import { accmanPlatforms, accmanSearchFields, setupLabels, setupStatuses, type SetupStatus, type SocialSlot } from "@/lib/accman-setup";

type Account = {
  id: string;
  email: string | null;
  label: string;
  device_label: string;
  device_id: string | null;
  instagram_username: string;
  tiktok_username: string;
  updated_at: string;
  google_status: SetupStatus;
  instagram_status: SetupStatus;
  tiktok_status: SetupStatus;
  additional_instagram_accounts: SocialSlot[];
  additional_tiktok_accounts: SocialSlot[];
  passwordSaved: boolean;
};

type SearchField = keyof typeof accmanSearchFields;

type Phone = { id: string; model: string | null; suffix: string; state: string; number: number | null };

function phoneLabel(phone: Phone) {
  return phone.number == null ? `${phone.model ?? "Android"} · ${phone.suffix}` : `Phone ${String(phone.number).padStart(2, "0")}`;
}

function PhoneInformation({ phoneId }: { phoneId: string }) {
  const [details, setDetails] = useState<{ label: string; value: string }[]>([]);
  const [status, setStatus] = useState("Reading device information…");

  useEffect(() => {
    const request = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/accman/devices?deviceId=${phoneId}`, { cache: "no-store", signal: request.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Device information is unavailable.");
        if (request.signal.aborted) return;
        setDetails(data.details);
        setStatus("");
      } catch (error) {
        if (!request.signal.aborted) setStatus(error instanceof Error ? error.message : "Device information is unavailable.");
      }
    }
    void load();
    return () => request.abort();
  }, [phoneId]);

  return <section className="accman-device-info" aria-labelledby="accman-device-info-title">
    <h3 id="accman-device-info-title">Device information</h3>
    {status && <p className="accman-dialog-message" role="status">{status}</p>}
    {details.length > 0 && <dl>
      {details.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>}
  </section>;
}

const deviceActions = [
  { app: "google", name: "Google", label: "Google account settings" },
  { app: "tiktok", name: "TikTok", label: "TikTok" },
  { app: "instagram", name: "Instagram", label: "Instagram" },
] as const;

type DeviceAction = (typeof deviceActions)[number];

function PlatformMark({ app }: { app: DeviceAction["app"] }) {
  return <span className="accman-platform-mark" data-platform={app} aria-hidden="true">
    {app === "google" ? <b>G</b> : app === "tiktok" ? <Music /> : <Camera />}
  </span>;
}

function AccmanPhoneControls({ onUsePhone, accounts }: { onUsePhone: (phone: Phone) => void; accounts: Account[] }) {
  const [phones, setPhones] = useState<Phone[]>([]);
  const [status, setStatus] = useState("");
  const ready = phones.filter(item => item.state === "device").length;
  const linked = new Map(accounts.filter(account => account.device_id).map(account => [account.device_id, account]));

  const loadPhones = useCallback((signal?: AbortSignal) => {
    return fetch("/api/accman/devices", { cache: "no-store", signal }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not read the connected phones.");
      const devices: Phone[] = data.devices;
      setPhones(devices);
      if (!data.configured) setStatus("ControlPhone is unavailable on this PC.");
      else if (devices.some(phone => phone.state === "device")) setStatus("");
      else if (devices.some(phone => phone.state === "unauthorized")) setStatus("Unlock your phones and approve the USB debugging prompt, then refresh.");
      else setStatus("No phones detected over USB. Check the rack’s power and USB data cable, then refresh.");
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

  return <section className="accman-phone-controls" aria-label="Connected phones">
    <header className="accman-rack-head">
      <div><h2>Phone rack</h2><p>Phone numbers match ControlPhone.</p></div>
      <div className="accman-rack-actions"><span className="accman-online"><i />{ready} online</span><button className="secondary-action" type="button" onClick={() => void loadPhones()}><RefreshCw aria-hidden="true" /> Refresh</button></div>
    </header>
    <div className="accman-phone-grid" role="group" aria-label="Choose one phone">
      {phones.map(item => {
        const account = linked.get(item.id);
        return <button className="accman-phone-tile" type="button" key={item.id} aria-haspopup="dialog" onClick={() => onUsePhone(item)}>
          <div><Smartphone aria-hidden="true" /><strong>{phoneLabel(item)}</strong><i data-online={item.state === "device"} /></div>
          {account?.label && <span>{account.label}</span>}
          <small>{item.state === "unauthorized" ? "Approve USB debugging" : item.state !== "device" ? "Offline" : account?.email ? "Google added" : account ? "Setup started" : "Ready to set up"}</small>
        </button>;
      })}
    </div>
    <small className="accman-rack-status" role="status">{status}</small>
  </section>;
}

function OpenOnPhone({ phone, action }: { phone: Phone; action: DeviceAction }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function openApp() {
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
      setStatus(`Opened ${screen} on this phone.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not open the selected app.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="accman-platform-action">
    <button className="secondary-action" type="button" disabled={busy || phone.state !== "device"} onClick={() => void openApp()}>Open {action.app === "google" ? "Google settings" : action.name} on phone</button>
    {phone.state !== "device" && <small>Connect this phone over USB to open apps.</small>}
    <small className="accman-rack-status" role="status">{status}</small>
  </div>;
}

function AccountSummary({ account, platformName }: { account: Account; platformName?: DeviceAction["name"] }) {
  const platforms = accmanPlatforms.filter(platform => !platformName || platform.label === platformName).map(platform => {
    const identity = platform.label === "Google" ? account.email : platform.label === "TikTok" ? account.tiktok_username : account.instagram_username;
    const extra = platform.label === "Google" ? [] : platform.label === "TikTok" ? account.additional_tiktok_accounts : account.additional_instagram_accounts;
    const slots = [{ username: identity ?? "", status: account[platform.status] }, ...extra.filter(slot => slot.username || slot.status !== "pending")];
    return { ...platform, slots: platformName ? slots.filter(slot => slot.username || slot.status !== "pending") : slots };
  });
  if (platformName && !platforms.some(platform => platform.slots.length)) return <p className="accman-empty-accounts">No {platformName} account saved for this phone.</p>;
  return <dl className="accman-setup-summary">{platforms.filter(platform => platform.slots.length).map(platform =>
    <div key={platform.field}><dt className={platformName ? "accman-platform-sr" : undefined}>{platform.label}</dt><dd>{platform.slots.map((slot, index) =>
      <span className="accman-slot-summary" key={index}>{slot.username && <span>{platform.label === "Google" ? slot.username : `@${slot.username}`}</span>}<span className="accman-setup-status" data-status={slot.status}>{setupLabels[slot.status]}</span></span>)}</dd></div>
  )}</dl>;
}

function SocialSlots({ platform, accounts }: { platform: "TikTok" | "Instagram"; accounts: SocialSlot[] }) {
  const name = platform.toLowerCase();
  return <fieldset className="accman-platform">
    <legend>{platform === "Instagram" && <Camera aria-hidden="true" />} {platform}</legend>
    {[0, 1, 2].map(index => <div className="accman-slot" key={index}>
      <span>{index + 1}</span>
      <input aria-label={`${platform} username ${index + 1}`} name={`${name}Username${index}`} defaultValue={accounts[index]?.username ?? ""} placeholder="@username" maxLength={100} />
      <select aria-label={`${platform} status ${index + 1}`} name={`${name}Status${index}`} defaultValue={accounts[index]?.status ?? "pending"}>
        {setupStatuses.map(status => <option key={status} value={status}>{setupLabels[status]}</option>)}
      </select>
    </div>)}
  </fieldset>;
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
  const [selectedPhone, setSelectedPhone] = useState<Phone | null>(null);
  const [selectedPlatform, setSelectedPlatform] = useState<DeviceAction | null>(null);
  const [phoneEditOpen, setPhoneEditOpen] = useState(false);
  const [phoneDetailsReady, setPhoneDetailsReady] = useState(false);
  const phoneDialog = useRef<HTMLDialogElement>(null);
  const phoneRequest = useRef<AbortController | null>(null);
  const [password, setPassword] = useState<{ id: string; value: string } | null>(null);
  const [message, setMessage] = useState("Loading accounts...");
  const [busy, setBusy] = useState(false);
  const [importText, setImportText] = useState("");
  const importCount = importText.split(/\r?\n/).filter(line => line.trim()).length;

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
    const slots = (platform: "instagram" | "tiktok") => [0, 1, 2].map(index => ({
      username: String(values.get(`${platform}Username${index}`) ?? ""),
      status: String(values.get(`${platform}Status${index}`) ?? "pending"),
    }));
    const instagram = slots("instagram");
    const tiktok = slots("tiktok");
    setBusy(true);
    setMessage("Saving account...");
    try {
      const result = await send({
        action: editing ? "update" : "create",
        ...(editing ? { id: editing.id } : {}),
        email: values.get("email"),
        label: values.get("label"),
        deviceLabel: values.get("deviceLabel"),
        ...(selectedPhone ? { deviceId: selectedPhone.id } : {}),
        instagramUsername: instagram[0].username,
        tiktokUsername: tiktok[0].username,
        googleStatus: values.get("googleStatus"),
        instagramStatus: instagram[0].status,
        tiktokStatus: tiktok[0].status,
        additionalInstagramAccounts: instagram.slice(1),
        additionalTikTokAccounts: tiktok.slice(1),
        ...(values.get("emailPassword") ? { emailPassword: values.get("emailPassword") } : {}),
      });
      if (localDevices) {
        setEditing(result.account);
        setPhoneEditOpen(false);
      } else {
        form.reset();
        setEditing(null);
        setPage(0);
      }
      setPassword(null);
      await load();
      setMessage("Account saved.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save account."); }
    finally { setBusy(false); }
  }

  async function configurePhone(phone: Phone) {
    phoneRequest.current?.abort();
    const request = new AbortController();
    phoneRequest.current = request;
    setSelectedPhone(phone);
    setSelectedPlatform(null);
    setEditing(null);
    setPassword(null);
    setPhoneEditOpen(false);
    setPhoneDetailsReady(false);
    setMessage("Loading accounts...");
    phoneDialog.current?.showModal();
    try {
      const result = await fetch(`/api/accman/accounts?deviceId=${phone.id}`, { cache: "no-store", signal: request.signal });
      const data = await result.json();
      if (!result.ok) throw new Error(data.error ?? "Could not load the setup for this phone.");
      if (request.signal.aborted) return;
      setEditing(data.accounts[0] ?? null);
      setPhoneDetailsReady(true);
      setMessage("");
    } catch (error) {
      if (request.signal.aborted) return;
      setMessage(error instanceof Error ? error.message : "Could not load this phone.");
    }
  }

  function closePhone() {
    phoneRequest.current?.abort();
    setSelectedPhone(null);
    setSelectedPlatform(null);
    setEditing(null);
    setPassword(null);
    setMessage("");
    setPhoneEditOpen(false);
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

  const accountForm = (
      <form id="accman-editor" key={editing?.id ?? selectedPhone?.id ?? "new"} className="core-utility-form accman-vault-form" onSubmit={save} autoComplete="off">
        {!localDevices && <div className="operation-panel-head"><span>{editing ? `Edit ${editing.device_label || editing.email}` : "Phone account setup"}</span><small>Start with a phone label or Google email</small></div>}
        <div className="accman-vault-fields">
          <label>Phone label <input name="deviceLabel" defaultValue={editing?.device_label ?? (selectedPhone ? phoneLabel(selectedPhone) : "")} placeholder="Phone 01" maxLength={80} /></label>
          <label>Account name <input name="label" defaultValue={editing?.label ?? ""} placeholder="Optional label" maxLength={120} /></label>
        </div>
        <fieldset className="accman-platform"><legend>Google</legend><div className="accman-vault-fields accman-google-fields">
          <label>Google email <input name="email" type="email" defaultValue={editing?.email ?? ""} placeholder="name@example.com" maxLength={254} autoComplete="off" /></label>
          <label>Sign-in status <select name="googleStatus" aria-label="Google sign-in status" defaultValue={editing?.google_status ?? "pending"}>{setupStatuses.map(status => <option key={status} value={status}>{setupLabels[status]}</option>)}</select></label>
          <label>Google password (optional) <input name="emailPassword" type="password" placeholder={editing?.passwordSaved ? "Leave blank to keep saved password" : "Leave blank to skip saving"} maxLength={4096} autoComplete="new-password" /></label>
        </div></fieldset>
        <div className="accman-social-grid">
          <SocialSlots platform="TikTok" accounts={editing ? [{ username: editing.tiktok_username, status: editing.tiktok_status }, ...editing.additional_tiktok_accounts] : []} />
          <SocialSlots platform="Instagram" accounts={editing ? [{ username: editing.instagram_username, status: editing.instagram_status }, ...editing.additional_instagram_accounts] : []} />
        </div>
        <div className="accman-vault-actions"><button className="primary-action" disabled={busy} type="submit">{localDevices ? "Save accounts" : editing ? "Save changes" : "Save phone setup"}</button>{(editing || selectedPhone) && <button className="secondary-action" disabled={busy} type="button" onClick={() => {
          if (localDevices) { setPhoneEditOpen(false); setMessage(""); }
          else setEditing(null);
        }}>Cancel</button>}</div>
      </form>
  );

  if (localDevices) {
    const emailAccounts = accounts.filter(account => account.email);
    return <section className="accman-vault">
      <AccmanPhoneControls accounts={accounts} onUsePhone={phone => void configurePhone(phone)} />
      {emailAccounts.length > 0 && <details className="accman-vault-import accman-email-list">
        <summary>Email list</summary>
        <ul>{emailAccounts.map(account => <li key={account.id}>{account.email}</li>)}</ul>
      </details>}
      <dialog className="accman-phone-dialog" aria-labelledby="accman-phone-title" ref={phoneDialog} onClose={closePhone}
        onCancel={event => { if (busy) event.preventDefault(); }}>
        <header className="accman-dialog-head">
          <div><h2 id="accman-phone-title">{selectedPhone ? phoneLabel(selectedPhone) : "Phone"}</h2>
            {selectedPhone?.number != null && selectedPhone.model && <p>{selectedPhone.model}</p>}
            {editing?.label && <p>{editing.label}</p>}</div>
          <button className="secondary-action" aria-label="Close phone" type="button" disabled={busy} onClick={() => phoneDialog.current?.close()}><X aria-hidden="true" /></button>
        </header>
        {selectedPhone && <>
          {phoneEditOpen ? accountForm : <>
            <div className="accman-platform-bar" role="group" aria-label="Account platforms">
              {deviceActions.map(action => <button key={action.app} type="button" aria-pressed={selectedPlatform?.app === action.app} aria-controls="accman-platform-panel"
                onClick={() => { setSelectedPlatform(action); setPassword(null); }}>
                <PlatformMark app={action.app} /><span>{action.name}</span>
              </button>)}
            </div>
            <div id="accman-platform-panel">
              {selectedPlatform && <section className="accman-phone-accounts" data-selected-platform={selectedPlatform.app}>
                <div className="accman-dialog-section-heading"><h3>{selectedPlatform.name} accounts</h3>
                  {phoneDetailsReady && <button type="button" className="secondary-action" onClick={() => { setPassword(null); setPhoneEditOpen(true); }}>Edit accounts</button>}
                </div>
                {phoneDetailsReady && (editing ? <AccountSummary account={editing} platformName={selectedPlatform.name} /> : <p className="accman-empty-accounts">No {selectedPlatform.name} account saved for this phone.</p>)}
                {selectedPlatform.app === "google" && editing?.passwordSaved && <button className="secondary-action" type="button" onClick={() => void reveal(editing)}>{password?.id === editing.id ? "Hide password" : "Show password"}</button>}
                {selectedPlatform.app === "google" && password && password.id === editing?.id && <code className="accman-vault-password">{password.value}</code>}
                <OpenOnPhone key={selectedPhone.id + selectedPlatform.app} phone={selectedPhone} action={selectedPlatform} />
              </section>}
            </div>
            <PhoneInformation key={selectedPhone.id} phoneId={selectedPhone.id} />
          </>}
          {message && <p className="accman-dialog-message" role="status">{message}</p>}
        </>}
      </dialog>
    </section>;
  }

  return (
    <section className="accman-vault">
      {accountForm}
      <details className="accman-vault-import">
        <summary>Bulk add from a spreadsheet</summary>
        <form onSubmit={importRows}>
          <p>Paste up to 100 tab-separated rows. Start with Google email, then password, Instagram, TikTok, account name, and phone label. Keep blank columns for missing details. Existing emails stop the import.</p>
          <textarea value={importText} onChange={(event) => setImportText(event.target.value)} placeholder={"name@example.com\t\t@instagram\t@tiktok\tAccount name\tPhone 01"} aria-label="Account rows to import" required spellCheck={false} autoComplete="off" />
          <button className="secondary-action" type="submit" disabled={busy}>{importCount ? `Import ${importCount} account${importCount === 1 ? "" : "s"}` : "Import accounts"}</button>
        </form>
      </details>
      <div className="accman-list-heading"><h2>Saved setups</h2><span>{total} account set{total === 1 ? "" : "s"}</span></div>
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
            <AccountSummary account={account} />
            {password?.id === account.id && <code className="accman-vault-password">{password.value}</code>}
          </div>
          <div className="accman-vault-row-actions">{account.passwordSaved && <button type="button" disabled={busy} onClick={() => void reveal(account)}>{password?.id === account.id ? "Hide password" : "Show password"}</button>}<button type="button" disabled={busy} onClick={() => { setEditing(account); setSelectedPhone(null); setPassword(null); document.getElementById("accman-editor")?.scrollIntoView({ behavior: "smooth" }); }}>Edit setup</button><button type="button" disabled={busy} onClick={() => void remove(account)}>Delete</button></div>
        </article>)}
        {!accounts.length && !message && <p>{query ? "No account sets match." : "Add your first phone or Google email above."}</p>}
      </div>
      {total > 50 && <div className="accman-vault-pagination"><button className="secondary-action" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1} of {Math.ceil(total / 50)}</span><button className="secondary-action" disabled={(page + 1) * 50 >= total} onClick={() => setPage(page + 1)}>Next</button></div>}
    </section>
  );
}

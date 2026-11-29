alter table public.accman_accounts
  alter column email drop not null,
  alter column email_password_encrypted drop not null,
  add column device_label text not null default '',
  add column google_status text not null default 'pending'
    check (google_status in ('pending', 'signed_in', 'needs_attention')),
  add column instagram_status text not null default 'pending'
    check (instagram_status in ('pending', 'signed_in', 'needs_attention')),
  add column tiktok_status text not null default 'pending'
    check (tiktok_status in ('pending', 'signed_in', 'needs_attention'));

alter table public.accman_accounts
  add constraint accman_accounts_device_or_email
    check (email is not null or length(trim(device_label)) > 0),
  add constraint accman_accounts_setup_identities
    check (
      (google_status <> 'signed_in' or email is not null)
      and (instagram_status <> 'signed_in' or length(trim(instagram_username)) > 0)
      and (tiktok_status <> 'signed_in' or length(trim(tiktok_username)) > 0)
    );

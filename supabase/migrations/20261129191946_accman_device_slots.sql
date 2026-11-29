alter table public.accman_accounts
  add column device_id text
    check (device_id is null or device_id ~ '^[a-f0-9]{64}$'),
  add column additional_instagram_accounts jsonb not null default '[]'::jsonb
    check (jsonb_typeof(additional_instagram_accounts) = 'array' and jsonb_array_length(additional_instagram_accounts) <= 2),
  add column additional_tiktok_accounts jsonb not null default '[]'::jsonb
    check (jsonb_typeof(additional_tiktok_accounts) = 'array' and jsonb_array_length(additional_tiktok_accounts) <= 2);

create unique index accman_accounts_local_device_idx
  on public.accman_accounts (device_id)
  where user_id is null and device_id is not null;

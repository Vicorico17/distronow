alter table public.accman_accounts
  alter column user_id drop not null;

create unique index accman_accounts_local_email_idx
  on public.accman_accounts (email)
  where user_id is null and email is not null;

# Going live: emails (Brevo) and hosting (Cloudflare Workers)

Owner steps. Never paste keys or passwords into chat or commit them to git.

## A. Brevo (sends the emails)

1. Create a free Brevo account (300 emails/day).
2. **Sender**: Settings → Senders, Domains, IPs.
   - Best: add a domain you own (for example `kuncolim.in`) under **Domains** and authenticate it
     (Brevo adds the DKIM/DMARC records). Then add sender `no-reply@<your domain>`.
   - Without a domain: add your Gmail as a sender. Brevo replaces free addresses with a
     `@brevosend.com` address, and mail is more likely to land in spam. Fine for testing only.
3. **SMTP key**: Settings → SMTP & API → SMTP tab → _Generate a new SMTP key_. Copy it once.
   Note the **Login** shown there (an address like `xxxx@smtp-brevo.com` or your login email).
   Use the SMTP key, not an API key.

## B. Supabase (kuncolim-dev → Authentication)

1. **Emails → SMTP Settings** → Enable custom SMTP:
   | Field        | Value                    |
   | ------------ | ------------------------ |
   | Sender email | the Brevo sender from A2 |
   | Sender name  | Kuncolim                 |
   | Host         | `smtp-relay.brevo.com`   |
   | Port         | `587`                    |
   | Username     | the Brevo SMTP **Login** |
   | Password     | the Brevo **SMTP key**   |
2. **Emails → Templates** (subjects and HTML are in `supabase/templates/`):
   - _Confirm sign up_ → subject `Confirm your Kuncolim account`, body `confirm-signup.html`.
   - _Reset password_ → subject `Set your Kuncolim password`, body `reset-password.html`.
     (Shop-owner and admin invites also use this email.)
     These links use `token_hash`, so they work on any device or browser.
3. **URL Configuration**:
   - Site URL: the live address from C5 (for example `https://kuncolim.<you>.workers.dev`).
   - Redirect URLs: `<site>/auth/callback` and `http://localhost:3000/auth/callback`.
4. **Rate Limits**: emails per hour defaults to 30 with custom SMTP. Raise it before launch day
   (Brevo free allows 300 per day).
5. **Attack Protection**: turn on leaked-password protection.

## C. Cloudflare Workers (hosting)

1. Create a Cloudflare account. Workers & Pages → note your `workers.dev` subdomain.
2. Workers & Pages → Create → **Import a repository** → GitHub → `ashishmaurya0210-debug/Kuncolim`.
3. Build settings:
   | Setting           | Value                                    |
   | ----------------- | ---------------------------------------- |
   | Project name      | `kuncolim` (must match `wrangler.jsonc`) |
   | Production branch | `main`                                   |
   | Build command     | `npx opennextjs-cloudflare build`        |
   | Deploy command    | `npx opennextjs-cloudflare deploy`       |
4. **Build variables** (needed at build time because Next.js inlines `NEXT_PUBLIC_*`):
   | Name                                   | Value                                                        |
   | -------------------------------------- | ------------------------------------------------------------ |
   | `NEXT_PUBLIC_SUPABASE_URL`             | `https://pqjooclkavvvstvskyyg.supabase.co`                   |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the publishable key (Supabase → Project Settings → API keys) |
   | `NEXT_PUBLIC_MARKET_SLUG`              | `nit-goa`                                                    |
   | `NEXT_PUBLIC_SITE_URL`                 | `https://kuncolim.<you>.workers.dev` (no trailing slash)     |
   | `NEXT_PUBLIC_SUPPORT_EMAIL`            | optional, shown to shop owners on sign-in                    |
5. Deploy. After the first deploy: Worker → Settings → **Variables and Secrets** → add
   `SUPABASE_SECRET_KEY` as type **Secret** (Supabase → Project Settings → API keys → secret key).
   Needed for invites. Secrets survive later deploys; plain variables set in the dashboard do not.
6. Every push to `main` now deploys automatically.

## D. Checks after going live

- Open the site on a phone and a laptop; browse Mart and Food Court.
- _Forgot password_ for the owner admin email → email arrives → link sets the password.
- Sign up with a student-format `@nitgoa.ac.in` address → email arrives → link opens Mart.
- Admin → Sellers → invite a test shop owner → they set a password and land on Inventory.
- Brevo → Transactional → Logs shows each email as delivered.

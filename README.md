This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## Access control

The payroll dashboard and administrative APIs require a valid admin password session. The `/attendance` admin page also checks the session on the server before rendering. Employee attendance is a separate flow at `/employee/attendance` and requires employee credentials; it does not grant access to payroll or admin APIs.

## Install on mobile

The admin and attendance manager screens can be installed as a Progressive Web App (PWA); this does not create or download an APK. Deploy the site over HTTPS, open it in a supported mobile browser, and use **Install app** or the browser's **Add to Home screen** option. On iOS Safari, use **Share** → **Add to Home Screen**. The installed app opens at the admin sign-in and includes an Attendance Manager shortcut.

## Employee passkeys

Employee attendance requires an approved WebAuthn passkey in addition to the existing face and GPS checks. During local development, the relying-party ID and origin are inferred from the request host. Production deployments must configure both values in the server runtime environment (not client-exposed `NEXT_PUBLIC_*` variables) to match the public site exactly:

```text
WEBAUTHN_RP_ID=jscsalary.vercel.app
WEBAUTHN_ORIGIN=https://jscsalary.vercel.app
```

`WEBAUTHN_RP_ID` is a hostname without a scheme or port. `WEBAUTHN_ORIGIN` is the exact HTTPS origin without a path and must match the browser's page origin. Configure the external public origin when deploying behind a reverse proxy, then restart/redeploy the server after changing either value. Production requires HTTPS; `localhost` is supported for local development. The WebAuthn APIs require same-origin browser requests.

The application creates required WebAuthn device uniqueness and challenge-expiry indexes on first use; the MongoDB application user therefore needs permission to create indexes. Replacement-device approval uses a MongoDB transaction, so the production MongoDB deployment must support transactions (replica set or sharded deployment). Verify both requirements in the target database before enabling employee passkeys.

The application limits each employee to one active WebAuthn credential. Some platform passkeys can sync across devices; WebAuthn cannot guarantee that a synced credential is physically present on only one device.

The first successfully registered credential becomes active immediately. Any later registration request stays pending until an administrator approves it; approval atomically replaces the previous active credential.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

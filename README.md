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

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Dashboard access

`/` redirects to `/auth`. To enable Clerk sign-in, set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` in `.env.local`. Signing in redirects users to `/dashboard`.

In development, if the keys are missing, `/auth` offers a link to preview the empty dashboard. In production, the dashboard requires a Clerk session. The HeroUI demo is available at `/demo`.

## Supabase database

Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `.env.local` using [`.env.example`](.env.example) as a reference. The server client in `shared/supabase/server.ts` uses the Clerk session for each user's queries. To enable these queries, configure Clerk as a third-party authentication provider in the Supabase project. [Clerk integration guide](https://supabase.com/docs/guides/auth/third-party/clerk)

After authenticating the CLI, run `supabase link --project-ref <ref>` to link the project and `supabase migration new <name>` to create each migration in `supabase/migrations/`. Track migrations in version control with the code. Enable RLS on exposed tables and explicitly grant access to the roles that need it. [Database migrations guide](https://supabase.com/docs/guides/local-development/database-migrations)

## MVVM architecture

`app/` contains the Next.js routes and special files. Each route composes its feature's view and can load its initial data on the server. Feature code lives in `features/`.

```text
app/
  page.tsx                          # Redirect to /auth
  layout.tsx                        # Root layout
features/
  home/
    views/
      home-view.tsx                 # Demo page view
      hero-ui-demo.tsx              # Interactive HeroUI component
```

Each feature uses the layers it needs.

| Folder | Responsibility |
| --- | --- |
| `views/` | Render the interface and connect component events to the view model. |
| `view-models/` | Prepare data for the view and manage its state and actions. Use a React hook for interactive state, such as `use-aircraft-list-view-model.ts`. |
| `models/` | Define the feature's entities, business rules, and data operations. Modules that require credentials or access to private data run on the server. |

When migrating the aircraft list, its route can load the initial data on the server. The view receives the data as props, and the view model manages the filters and results. Aircraft business rules would live in `features/aircraft/models/`.

The demo in `home` uses the HeroUI dialog's built-in open state, so it only needs `views/`.

## Git Flow

`main` holds production releases, and `develop` brings together changes for the next release.

After cloning the repository, run `git flow init` with Git Flow installed. Choose `main` for production, `develop` for integration, and the prefixes below. Repeat this setup for each clone because Git stores it in `.git/config`.

| Branch | Starts from | Purpose |
| --- | --- | --- |
| `feature/` | `develop` | Build changes for integration into `develop`. |
| `release/` | `develop` | Prepare a release for `main` and incorporate its updates into `develop`. |
| `hotfix/` | `main` | Fix a production issue and bring the fix into `develop`. |
| `support/` | `main` or a release tag | Maintain a previous release. |

When a feature branch is requested, use `git flow feature start <name>`.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

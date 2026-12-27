import { CardDescription, CardHeader, CardRoot } from "@heroui/react";
import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "@/shared/ui/brand";

export function LoginView({ children, invitation = false }: { children: ReactNode; invitation?: boolean }) {
  return (
    <main className="grid min-h-dvh bg-(--sidebar-background) p-2 text-foreground lg:grid-cols-2 lg:gap-2">
      <div className="flex min-w-0 flex-col rounded-[13px] border border-border bg-surface px-6 sm:px-10">
        <header className="pt-6 sm:pt-8">
          <Brand compact />
        </header>
        <section aria-labelledby="login-heading" className="mx-auto my-auto w-full max-w-sm py-14">
          <h1 id="login-heading" className="text-xl leading-7 font-medium tracking-[-0.01em]">
            {invitation ? "Accept your invitation" : "Welcome back"}
          </h1>
          <p className="mt-1.5 text-[13.5px] leading-5 text-muted">
            {invitation ? "Confirm your email and set a password to join JetOrganizer." : "Sign in to manage your aircraft and operations."}
          </p>
          <div className="mt-6">{children}</div>
        </section>
      </div>
      <div className="relative hidden overflow-hidden rounded-[13px] border border-border bg-surface-secondary lg:block">
        <Image
          src="/images/sign-in-aircraft.webp"
          alt=""
          fill
          loading="eager"
          sizes="50vw"
          className="object-cover object-center"
        />
      </div>
    </main>
  );
}

export function LoginUnavailable({ canPreview }: { canPreview: boolean }) {
  return (
    <CardRoot className="gap-4 rounded-[9px] border border-border p-4 shadow-none">
      <CardHeader className="gap-1.5">
        <h2 className="text-sm font-medium text-foreground">Sign-in unavailable</h2>
        <CardDescription className="text-[13px] text-muted">
          {canPreview
            ? "Connect a Supabase project to enable sign-in."
            : "Sign-in is currently unavailable. Please try again later."}
        </CardDescription>
      </CardHeader>
      {canPreview && (
        <Link
          href="/app"
          className="inline-flex min-h-10 items-center justify-between gap-2 self-start rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Preview dashboard
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      )}
    </CardRoot>
  );
}

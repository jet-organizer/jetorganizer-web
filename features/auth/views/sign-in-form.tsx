"use client";

import { Button, Form, Input, Label, TextField } from "@heroui/react";
import { useActionState } from "react";
import { signIn } from "@/features/auth/models/actions";

export function SignInForm() {
  const [error, submit, isPending] = useActionState(signIn, null);
  const email = error?.email ?? "";

  return (
    <Form action={submit} className="flex flex-col gap-4">
      <TextField key={email} isRequired name="email" type="email" defaultValue={email}>
        <Label className="text-[13px] font-medium">Email address</Label>
        <Input className="rounded-[9px] border border-border bg-field text-base shadow-none md:text-sm" autoComplete="username" />
      </TextField>
      <TextField isRequired name="password" type="password">
        <Label className="text-[13px] font-medium">Password</Label>
        <Input className="rounded-[9px] border border-border bg-field text-base shadow-none md:text-sm" autoComplete="current-password" />
      </TextField>
      {error && <p role="alert" className="text-sm text-danger">{error.message}</p>}
      <Button className="rounded-[9px]" type="submit" variant="primary" isPending={isPending} fullWidth>
        {isPending ? "Signing in…" : "Sign in"}
      </Button>
    </Form>
  );
}

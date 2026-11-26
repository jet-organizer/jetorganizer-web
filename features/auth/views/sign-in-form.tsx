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
        <Label>Email address</Label>
        <Input autoComplete="username" />
      </TextField>
      <TextField isRequired name="password" type="password">
        <Label>Password</Label>
        <Input autoComplete="current-password" />
      </TextField>
      {error && <p role="alert" className="text-sm text-danger">{error.message}</p>}
      <Button type="submit" variant="primary" isPending={isPending} fullWidth>
        {isPending ? "Signing in…" : "Sign in"}
      </Button>
    </Form>
  );
}

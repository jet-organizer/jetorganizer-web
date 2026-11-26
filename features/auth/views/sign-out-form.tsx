"use client";

import { Button, Form } from "@heroui/react";
import { useActionState } from "react";
import { signOut } from "@/features/auth/models/actions";

export function SignOutForm() {
  const [error, submit, isPending] = useActionState(signOut, null);

  return (
    <Form action={submit} className="flex flex-col items-start gap-2">
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <Button type="submit" variant="secondary" isPending={isPending}>
        {isPending ? "Signing out…" : "Sign out"}
      </Button>
    </Form>
  );
}

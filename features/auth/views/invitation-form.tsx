"use client";

import { Button, Form, Input, Label, Link, Spinner, TextField } from "@heroui/react";
import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { acceptInvitation } from "../models/accept-invitation";

export function InvitationForm() {
  const credentials = useRef<URLSearchParams | null>(null);
  const [valid, setValid] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    // Supabase invitations use a URL fragment. Never persist it or include it in a query string.
    credentials.current ??= new URLSearchParams(window.location.hash.slice(1));
    const params = credentials.current;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    setValid(params.get("type") === "invite" && !!params.get("access_token") && !!params.get("refresh_token"));
  }, []);

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !credentials.current) return;
    const form = new FormData(event.currentTarget);
    form.set("access", credentials.current.get("access_token") ?? "");
    form.set("refresh", credentials.current.get("refresh_token") ?? "");
    setPending(true);
    try {
      setError(await acceptInvitation(form));
    } catch {
      setError("Unable to accept the invitation. Try again or contact your administrator.");
    } finally {
      setPending(false);
    }
  }

  if (valid === null) return <Spinner aria-label="Checking invitation" />;
  if (!valid) return <div className="grid gap-4 text-sm">
    <p role="alert">This invitation is invalid or expired. Open the link in your invitation email or contact your administrator.</p>
    <Link href="/auth">Back to sign in</Link>
  </div>;

  return (
    <Form onSubmit={submit} className="flex flex-col gap-4">
      <TextField name="email" type="email" isRequired>
        <Label>Email address</Label>
        <Input autoComplete="email" className="border border-border shadow-none" />
      </TextField>
      {["password", "confirm"].map(name => (
        <TextField key={name} name={name} type="password" minLength={8} isRequired>
          <Label>{name === "password" ? "New password" : "Confirm password"}</Label>
          <Input autoComplete="new-password" className="border border-border shadow-none" />
        </TextField>
      ))}
      <p className="text-sm text-muted">Use at least 8 characters.</p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <Button type="submit" isPending={pending}>Set password and sign in</Button>
    </Form>
  );
}

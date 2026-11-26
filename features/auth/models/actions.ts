"use server";

import { redirect } from "next/navigation";
import { getSupabaseConfig } from "@/shared/supabase/config";
import { createSupabaseClient } from "@/shared/supabase/server";

type SignInError = { email: string; message: string };

export async function signIn(_previousError: SignInError | null, formData: FormData) {
  const submittedEmail = formData.get("email");
  const email = typeof submittedEmail === "string" ? submittedEmail.trim() : "";
  const password = formData.get("password");

  if (!email || typeof password !== "string" || !password) {
    return { email, message: "Enter your email and password." };
  }
  if (!getSupabaseConfig()) {
    return { email, message: "Sign-in is currently unavailable. Please try again later." };
  }

  const client = await createSupabaseClient();
  const { error } = await client.auth.signInWithPassword({ email, password });

  if (error?.code === "invalid_credentials" || error?.code === "email_not_confirmed") {
    return { email, message: "We couldn’t sign you in with that email and password." };
  }
  if (error?.status === 429) {
    return { email, message: "Too many sign-in attempts. Wait a moment and try again." };
  }
  if (error) {
    return { email, message: "Sign-in is currently unavailable. Please try again later." };
  }

  redirect("/app");
}

export async function signOut() {
  if (getSupabaseConfig()) {
    const client = await createSupabaseClient();
    const { error } = await client.auth.signOut({ scope: "local" });

    if (error) {
      return "We couldn’t sign you out. Please try again.";
    }
  }

  redirect("/auth");
}

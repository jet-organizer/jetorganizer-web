"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getVerifiedSession } from "@/features/auth/models/verified-client";
import { isTestProfile, profileCookie, type TestProfile } from "./profiles";

export async function switchTestProfile(profile: TestProfile) {
  if (!isTestProfile(profile) || !(await getVerifiedSession())?.profile) return;
  (await cookies()).set(profileCookie, profile, { path: "/", httpOnly: true, sameSite: "strict" });
  revalidatePath("/app", "layout");
  if (profile === "technician" || profile === "inspector" || profile === "backup") redirect("/app/logbooks/maintenance");
  redirect(profile === "jetorg" ? "/app" : "/app/logbooks/aircraft");
}

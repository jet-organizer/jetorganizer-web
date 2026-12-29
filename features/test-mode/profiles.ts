export const profiles = {
  admin: "Account superadmin",
  pilot: "Pilot · Alex Morgan",
  technician: "Technician · Casey Lane",
  inspector: "Inspector · Jordan Reed",
  backup: "Inspector · Taylor Brooks",
  owner: "Aircraft owner",
  jetorg: "JetOrg superadmin",
};

export type TestProfile = keyof typeof profiles;
export const profileCookie = "jet-local-profile";

export function isTestProfile(value: unknown): value is TestProfile {
  return typeof value === "string" && Object.hasOwn(profiles, value);
}

export function isLocalRequest(headers: Pick<Headers, "get">) {
  const host = headers.get("host");
  if (!host || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/.test(host)) return false;
  const forwarded = headers.get("x-forwarded-host");
  const origin = headers.get("origin");
  return (!forwarded || forwarded === host) &&
    (!origin || origin === `http://${host}` || origin === `https://${host}`);
}

export function isTestUser(environment: string, configuredId: string | undefined, userId: string) {
  return environment === "development" && Boolean(configuredId) && configuredId === userId;
}

export function isTestAdmin(actor: { id: string; type: string; level: string } | null, userId: string) {
  return actor?.id === userId && actor.type === "jetorg" && actor.level === "superadmin";
}

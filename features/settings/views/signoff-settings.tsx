import { loadSignoffSettings } from "../models/signoff-actions";
import { SignoffPolicyForm } from "./signoff-policy-form";

export async function SignoffSettingsCard() {
  const settings = await loadSignoffSettings();
  if (settings === undefined) {
    return <p role="alert" className="text-sm text-muted">Maintenance signoff settings are unavailable.</p>;
  }
  if (!settings) return null;
  return <SignoffPolicyForm key={settings.account + settings.revision + settings.editable} settings={settings} />;
}

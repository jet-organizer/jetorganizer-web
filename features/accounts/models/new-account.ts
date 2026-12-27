import { isSupportedCountry, parsePhoneNumberFromString } from "libphonenumber-js";

export const addressFields = [
  { key: "address_line_1", label: "Address 1" },
  { key: "address_line_2", label: "Address 2" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "country", label: "Country" },
  { key: "postal_code", label: "ZIP code" },
] as const;

export const dispatchServices = ["Self Service", "External", "Platform", "Nothing"] as const;
export const dispatchPlans = ["All inclusive", "Pay per use"] as const;
export const logbookLogoSources = ["Account", "Aircraft Owner"] as const;
export const currencyCodes = Intl.supportedValuesOf("currency");

export const logoExtensions: Readonly<Record<string, string>> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};
export const maxLogoBytes = 768 * 1024;

export function readContactDetails(formData: FormData, entity: "account" | "owner") {
  const text = (name: string) => String(formData.get(name) ?? "").trim();
  const optionalText = (name: string) => text(name) || null;
  const checked = (name: string) => formData.get(name) === "on";
  const hasCompany = text("account_type") === "Company";
  const hasPerson = text("account_type") === "Person";
  const firstName = hasPerson ? optionalText("first_name") : null;
  const lastName = hasPerson ? optionalText("last_name") : null;
  const companyName = hasCompany ? optionalText("company_name") : null;
  if ((!hasCompany && !hasPerson) || (hasCompany && !companyName) || (hasPerson && (!firstName || !lastName))) {
    return { error: `Enter the name for the selected ${entity} type.` } as const;
  }

  const contactFirstName = text("contact_first_name");
  const contactLastName = text("contact_last_name");
  const email = text("contact_email");
  if (!contactFirstName || !contactLastName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Enter the main contact's first name, last name, and a valid email address." } as const;
  }

  const phoneCountry = text("phone_country_code");
  const phone = isSupportedCountry(phoneCountry)
    ? parsePhoneNumberFromString(text("phone"), { defaultCountry: phoneCountry, extract: false })
    : undefined;
  if (!phone?.isValid() || phone.country !== phoneCountry || phone.ext) {
    return { error: "Enter a valid phone number for the selected country without an extension." } as const;
  }

  const brandColor = optionalText("brand_color");
  const logo = formData.get("logo");
  const file = logo instanceof File && logo.size > 0 ? logo : null;
  if (brandColor && !/^#[0-9a-f]{6}$/i.test(brandColor)) {
    return { error: "Choose a valid six-digit hex color." } as const;
  }
  if (file && (!Object.hasOwn(logoExtensions, file.type) || file.size > maxLogoBytes)) {
    return { error: "Choose a PNG, JPEG, or WebP logo up to 768 KB." } as const;
  }

  const sameBilling = checked("billing_same_as_address");
  const address = Object.fromEntries(addressFields.map(({ key }) => [key, optionalText(key)]));
  const billingAddress = Object.fromEntries(addressFields.map(({ key }) => [
    `billing_${key}`, optionalText(sameBilling ? key : `billing_${key}`),
  ]));
  return {
    file,
    account: {
      account_name: companyName ?? `${firstName} ${lastName}`,
      company_name: companyName,
      first_name: firstName,
      last_name: lastName,
      is_company: hasCompany,
      is_person: hasPerson,
      contact_first_name: contactFirstName,
      contact_last_name: contactLastName,
      contact_email: email,
      phone_country_code: `+${phone.countryCallingCode}`,
      phone_international_number: phone.number,
      phone_national_number: phone.nationalNumber,
      ...address,
      billing_same_as_address: sameBilling,
      ...billingAddress,
      brand_color: brandColor?.toUpperCase() ?? null,
    },
  } as const;
}

export function readAircraftOwner(formData: FormData) {
  const accountId = String(formData.get("account_id") ?? "");
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(accountId)) {
    return { error: "Select an account for this aircraft owner." } as const;
  }
  const contact = readContactDetails(formData, "owner");
  if (contact.error) return contact;
  const { account_name, ...fields } = contact.account;
  return {
    accountId,
    details: { ...fields, aircraft_owner_name: account_name },
    file: contact.file,
  } as const;
}

export function readNewAccount(formData: FormData) {
  const text = (name: string) => String(formData.get(name) ?? "").trim();
  const optionalText = (name: string) => text(name) || null;
  const checked = (name: string) => formData.get(name) === "on";
  const count = (name: string, min = 0) => {
    const value = text(name);
    if (!value) return null;
    const number = Number(value);
    if (!/^\d+$/.test(value) || number < min || number > 2147483647) return NaN;
    return number;
  };
  const contact = readContactDetails(formData, "account");
  if (contact.error) return contact;
  const dispatchService = dispatchServices.find((value) => value === text("dispatch_service"));
  const dispatchPlan = dispatchPlans.find((value) => value === text("dispatch_plan"));
  const logoSource = logbookLogoSources.find((value) => value === text("logbook_logo_source"));
  const currency = optionalText("currency");
  if (!dispatchService || !logoSource || (currency && !currencyCodes.includes(currency))) {
    return { error: "Select a valid dispatch service, logbook logo source, and currency." } as const;
  }

  const invoices = checked("invoices");
  const separatesLandings = checked("separate_day_night");
  const sicRequired = checked("sic_landing_currency");
  if (!separatesLandings && !text("total_landings")) {
    return { error: "Enter the total number of landings." } as const;
  }
  if (!text("landing_window_days")) {
    return { error: "Enter the lookback period in days." } as const;
  }
  const settings = {
    logbook_logo_source: logoSource === "Account" ? "account" : "aircraft_owner",
    currency,
    dispatch_service: dispatchService.toLowerCase().replace(" ", "_"),
    dispatch_plan: dispatchPlan?.toLowerCase().replaceAll(" ", "_") ?? null,
    aircraft_management_company: checked("aircraft_management_company"),
    charter: checked("charter"),
    invoices,
    current_invoice_number: invoices ? count("current_invoice_number", 1) : null,
    invoice_remark: invoices ? optionalText("invoice_remark") : null,
    passengers_logbook: checked("passengers_logbook"),
    separate_day_night: separatesLandings,
    landing_window_days: count("landing_window_days", 1) ?? NaN,
    total_landings: separatesLandings ? null : count("total_landings"),
    takeoff_day: separatesLandings ? count("takeoff_day") : null,
    takeoff_night: separatesLandings ? count("takeoff_night") : null,
    landing_day: separatesLandings ? count("landing_day") : null,
    landing_night: separatesLandings ? count("landing_night") : null,
    sic_landing_currency: sicRequired,
    can_act_as_pilot_flying: !sicRequired && checked("can_act_as_pilot_flying"),
  };
  if (Object.values(settings).some((value) => typeof value === "number" && Number.isNaN(value))) {
    return { error: "Enter whole numbers for the invoice and landing settings." } as const;
  }

  return { ...contact, settings } as const;
}

export type NewAccount = Extract<ReturnType<typeof readNewAccount>, { account: unknown }>;

type AddressKey = (typeof addressFields)[number]["key"];

export type ContactRecord = {
  account: NewAccount["account"] & { id: string; logo_path: string | null }
    & Record<AddressKey | `billing_${AddressKey}`, string | null>;
  logoUrl?: string;
};

export type ManagedAccount = ContactRecord & {
  settings: NewAccount["settings"];
  revision: string;
};

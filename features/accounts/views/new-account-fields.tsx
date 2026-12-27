"use client";

import { Button, Checkbox, ComboBox, FieldError, Input, Label, ListBox, Tabs, TextArea } from "@heroui/react";
import { getCountries, getCountryCallingCode, getExampleNumber, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import phoneExamples from "libphonenumber-js/examples.mobile.json";
import { Coins, Globe, Headset, ImageIcon, Trash2, type LucideIcon } from "lucide-react";
import Image from "next/image";
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { FormField, FormSection, FormSelect } from "@/shared/ui/form-fields";
import { SelectionOption } from "@/shared/ui/selection-option";
import { HexColorPicker } from "@/shared/ui/hex-color-picker";
import { addressFields, currencyCodes, dispatchPlans, dispatchServices, logbookLogoSources, maxLogoBytes, type ContactRecord, type ManagedAccount } from "../models/new-account";

type FieldProps = { initial?: ContactRecord };

export const accountFieldGrid = "grid gap-4 sm:grid-cols-2 xl:grid-cols-3";
const labelClass = "text-sm font-medium text-foreground";
const inputClass = "w-full min-w-0 rounded-field border border-border bg-field";
const dispatchServiceLabels = {
  "Self Service": "Self Service (S). This option allows you to have your own in-house dispatcher(s).",
  External: "External (E). This option allows you to use third-party external dispatch service(s).",
  Platform: "Platform (P). This option allows you to use JetOrganizer’s dispatch services.",
  Nothing: "Nothing (N). No need for the system to integrate.",
} satisfies Record<(typeof dispatchServices)[number], string>;
const topCurrencies = ["USD", "EUR", "GBP", "CHF", "AED"];
const countryNames = new Intl.DisplayNames("en-US", { type: "region" });
const currencyNames = new Intl.DisplayNames("en-US", { type: "currency" });
const countries = getCountries()
  .map((country) => ({ id: country, label: `${countryNames.of(country) ?? country} +${getCountryCallingCode(country)}` }))
  .sort((a, b) => a.label.localeCompare(b.label, "en-US"));
const currencies = [...topCurrencies, ...currencyCodes.filter((code) => !topCurrencies.includes(code))]
  .map((code) => ({ id: code, label: `${code} · ${currencyNames.of(code) ?? code}` }));

export function AccountComboBox({ label, items, icon, ...props }: {
  icon: LucideIcon;
  label: string;
  items: typeof currencies;
} & Pick<ComponentProps<typeof ComboBox>, "name" | "selectedKey" | "defaultSelectedKey" | "onSelectionChange" | "isRequired">) {
  return (
    <ComboBox {...props} aria-label={label} defaultItems={items} className="min-w-0" menuTrigger="focus">
      <Label className={labelClass}>{label}</Label>
      <ComboBox.InputGroup>
        <Input className={inputClass} placeholder={`Search ${label.toLowerCase()}…`} />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      <ComboBox.Popover placement="bottom start">
        <ListBox className="max-h-64 overflow-y-auto" renderEmptyState={() => (
          <p className="px-2 py-2 text-sm text-muted">No matching options.</p>
        )}>
          {(item: { id: string; label: string }) => (
            <ListBox.Item id={item.id} textValue={item.label}>
              <SelectionOption icon={icon}>{item.label}</SelectionOption>
            </ListBox.Item>
          )}
        </ListBox>
      </ComboBox.Popover>
      <FieldError />
    </ComboBox>
  );
}

function AccountCheckbox({ label, name, isSelected, defaultSelected, onChange }: {
  label: string;
  name: string;
  isSelected?: boolean;
  defaultSelected?: boolean;
  onChange?: (checked: boolean) => void;
}) {
  return (
    <Checkbox name={name} value="on" defaultSelected={defaultSelected} isSelected={isSelected} onChange={onChange}>
      <Checkbox.Content className={`${inputClass} min-h-9 gap-2 px-3 py-2 text-xs font-normal`}>
        <Checkbox.Control className="bg-default [--field-border:var(--muted)]"><Checkbox.Indicator /></Checkbox.Control>
        {label}
      </Checkbox.Content>
    </Checkbox>
  );
}

function AccountTabs({ label, name, options, value, onChange, children }: {
  label: string;
  name: string;
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <Tabs className="w-full gap-4" selectedKey={value} onSelectionChange={(key) => onChange(String(key))}>
      <input type="hidden" name={name} value={value} />
      <div className={accountFieldGrid}>
        <div className="min-w-0 space-y-1.5">
          <p className={labelClass}>{label}</p>
          <Tabs.ListContainer className="rounded-lg border border-border bg-(--sidebar-background)">
            <Tabs.List aria-label={label} className="grid w-full grid-cols-2">
              {options.map((option) => (
                <Tabs.Tab key={option} id={option} className="min-w-0 rounded-md px-2">
                  {option}
                  <Tabs.Indicator className="rounded-md shadow-none" />
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs.ListContainer>
        </div>
      </div>
      {children}
    </Tabs>
  );
}

function AddressFields({ initial, prefix = "" }: FieldProps & { prefix?: "billing_" | "" }) {
  return (
    <div className={accountFieldGrid}>
      {addressFields.map(({ key, label }) => <FormField key={key} name={`${prefix}${key}`} label={label} defaultValue={initial?.account[`${prefix}${key}`] ?? ""} />)}
    </div>
  );
}

export function AccountInformationFields({ initial, accountField }: FieldProps & { accountField?: ReactNode }) {
  const [accountType, setAccountType] = useState(initial?.account.is_person ? "Person" : "Company");
  const [company, setCompany] = useState(initial?.account.company_name ?? "");
  const [firstName, setFirstName] = useState(initial?.account.first_name ?? "");
  const [lastName, setLastName] = useState(initial?.account.last_name ?? "");
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>(() =>
    parsePhoneNumberFromString(initial?.account.phone_international_number ?? "")?.country ?? "US"
  );
  const [phone, setPhone] = useState<string>(initial?.account.phone_national_number ?? "");
  const accountName = accountType === "Company"
    ? company.trim()
    : [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");
  const example = getExampleNumber(phoneCountry, phoneExamples)?.formatNational();
  const phoneFields = (
    <>
      <AccountComboBox
        label="Phone country"
        icon={Globe}
        name="phone_country_code"
        selectedKey={phoneCountry}
        items={countries}
        onSelectionChange={(key) => {
          if (key) setPhoneCountry(String(key) as CountryCode);
        }}
        isRequired
      />
      <FormField label="Phone number" name="phone" type="tel" value={phone} onChange={setPhone} placeholder={example} isRequired />
    </>
  );

  return (
    <FormSection title={accountField ? "Aircraft owner information" : "Account information"}>
      <div className="space-y-4">
        <div className={accountFieldGrid}>
          <FormField label={accountField ? "Aircraft owner name" : "Account name"} name="account_name_preview" value={accountName} isReadOnly />
          {accountField}
        </div>
        <AccountTabs
          label={accountField ? "Owner type" : "Account type"}
          name="account_type"
          options={["Company", "Person"]}
          value={accountType}
          onChange={setAccountType}
        >
          <Tabs.Panel id="Company" className={`${accountFieldGrid} mt-0 p-0`}>
            <FormField label="Company name" name="company_name" value={company} onChange={setCompany} isRequired />
            {phoneFields}
          </Tabs.Panel>
          <Tabs.Panel id="Person" className={`${accountFieldGrid} mt-0 p-0`}>
            <FormField label="First name" name="first_name" value={firstName} onChange={setFirstName} isRequired />
            <FormField label="Last name" name="last_name" value={lastName} onChange={setLastName} isRequired />
            {phoneFields}
          </Tabs.Panel>
        </AccountTabs>
        <AddressFields initial={initial} />
      </div>
    </FormSection>
  );
}

export function BillingAddressFields({ initial, forOwner = false }: FieldProps & { forOwner?: boolean }) {
  const [sameAddress, setSameAddress] = useState(initial?.account.billing_same_as_address ?? false);

  return (
    <FormSection title="Billing address">
      <div className={accountFieldGrid}>
        <AccountCheckbox
          label={forOwner ? "Use the aircraft owner’s address for billing" : "Use the same address as the account"}
          name="billing_same_as_address"
          isSelected={sameAddress}
          onChange={setSameAddress}
        />
      </div>
      <fieldset hidden={sameAddress} disabled={sameAddress} className="mt-3 min-w-0">
        <AddressFields initial={initial} prefix="billing_" />
      </fieldset>
    </FormSection>
  );
}

export function MainContactFields({ initial, lockEmail = false }: FieldProps & { lockEmail?: boolean }) {
  return (
    <FormSection title="Main contact information">
      <div className={accountFieldGrid}>
        <FormField label="Email" name="contact_email" isReadOnly={lockEmail} defaultValue={initial?.account.contact_email ?? ""} type="email" isRequired />
        <FormField label="First name" name="contact_first_name" defaultValue={initial?.account.contact_first_name ?? ""} isRequired />
        <FormField label="Last name" name="contact_last_name" defaultValue={initial?.account.contact_last_name ?? ""} isRequired />
      </div>
    </FormSection>
  );
}

export function AccountLogoField({ initial }: FieldProps) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [upload, setUpload] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const preview = upload ?? (removed ? null : initial?.logoUrl);

  useEffect(() => {
    if (upload) return () => URL.revokeObjectURL(upload);
  }, [upload]);

  function removeLogo() {
    if (!input.current) return;
    input.current.value = "";
    setUpload(null);
    setRemoved(true);
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {removed && <input type="hidden" name="remove_logo" value="on" />}
      <Label htmlFor={inputId} className={labelClass}>Logo</Label>
      <Input
        ref={input}
        id={inputId}
        name="logo"
        type="file"
        tabIndex={-1}
        accept="image/png,image/jpeg,image/webp"
        aria-describedby={`${inputId}-description`}
        className="sr-only"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          setUpload(file ? URL.createObjectURL(file) : null);
        }}
      />
      <div className="rounded-md border border-border bg-field">
        <Button
          type="button"
          fullWidth
          variant="ghost"
          aria-label={preview ? "Replace logo" : undefined}
          aria-describedby={`${inputId}-description`}
          className="h-16 rounded-t-md rounded-b-none text-xs font-semibold text-muted focus-visible:-outline-offset-2"
          onPress={() => input.current?.click()}
        >
          {preview ? (
            <span className="relative h-12 w-full max-w-36">
              <Image src={preview} alt="Logo preview" fill unoptimized className="object-contain" />
            </span>
          ) : "Click to upload an image"}
        </Button>
        <div className="border-t border-border">
          <Button
            type="button"
            size="sm"
            fullWidth
            variant="ghost"
            aria-label="Remove logo"
            isDisabled={!preview && (!initial?.account.logo_path || removed)}
            className="rounded-t-none rounded-b-md text-xs text-muted focus-visible:-outline-offset-2"
            onPress={removeLogo}
          >
            <Trash2 aria-hidden="true" size={15} />
            Remove
          </Button>
        </div>
      </div>
      <p id={`${inputId}-description`} className="sr-only">PNG, JPEG, or WebP. Up to {maxLogoBytes / 1024} KB.</p>
    </div>
  );
}

export function AccountSettingsFields({ initial }: { initial?: ManagedAccount }) {
  const settings = initial?.settings;
  const [invoices, setInvoices] = useState(settings?.invoices ?? false);
  const service = dispatchServices.find((item) => item.toLowerCase().replace(" ", "_") === settings?.dispatch_service);
  const [dispatchPlan, setDispatchPlan] = useState(settings?.dispatch_plan === "all_inclusive" ? "All inclusive" : "Pay per use");
  const remarkId = useId();

  return (
    <FormSection title="Account settings">
      <div className="space-y-5">
        <div className={accountFieldGrid}>
          <AccountLogoField initial={initial} />
          <HexColorPicker label="Color" name="brand_color" defaultColor={initial?.account.brand_color ?? "#000000"} />
          <FormSelect icon={ImageIcon} label="Logbook logo" name="logbook_logo_source" options={logbookLogoSources} defaultValue={settings?.logbook_logo_source === "aircraft_owner" ? "Aircraft Owner" : "Account"} />
          <AccountComboBox icon={Coins} label="Currency" name="currency" items={currencies} defaultSelectedKey={settings?.currency} />
        </div>
        <div className="space-y-3 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">Dispatch</h3>
          <FormSelect
            label="Dispatch service"
            icon={Headset}
            name="dispatch_service"
            options={dispatchServices}
            optionLabels={dispatchServiceLabels}
            defaultValue={service ?? "Platform"}
          />
          <AccountTabs label="Service type" name="dispatch_plan" options={dispatchPlans} value={dispatchPlan} onChange={setDispatchPlan}>
            <Tabs.Panel id="All inclusive" className="mt-0 text-xs text-muted">Dispatch services are included in the plan.</Tabs.Panel>
            <Tabs.Panel id="Pay per use" className="mt-0 text-xs text-muted">Dispatch services are billed as used.</Tabs.Panel>
          </AccountTabs>
          <div className={accountFieldGrid}>
            <AccountCheckbox label="Aircraft management company" name="aircraft_management_company" defaultSelected={settings?.aircraft_management_company} />
            <AccountCheckbox label="Do you charter?" name="charter" defaultSelected={settings?.charter} />
            <AccountCheckbox label="Do you issue invoices?" name="invoices" isSelected={invoices} onChange={setInvoices} />
          </div>
          <fieldset hidden={!invoices} disabled={!invoices} className="min-w-0 space-y-3">
            <legend className="text-sm font-semibold">Invoice</legend>
            <div className="mt-2 grid gap-4 sm:grid-cols-2">
              <FormField label="Current invoice number" name="current_invoice_number" type="number" min={1} defaultValue={String(settings?.current_invoice_number ?? 1)} />
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={remarkId} className={labelClass}>Remark</Label>
                <TextArea id={remarkId} name="invoice_remark" defaultValue={settings?.invoice_remark ?? ""} rows={2} className={inputClass} />
              </div>
            </div>
          </fieldset>
        </div>
        <div className="space-y-2 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">Logbook</h3>
          <div className={accountFieldGrid}>
            <AccountCheckbox label="Passenger logbook" name="passengers_logbook" defaultSelected={settings?.passengers_logbook} />
          </div>
        </div>
      </div>
    </FormSection>
  );
}

export function LandingControlFields({ initial }: { initial?: ManagedAccount }) {
  const settings = initial?.settings;
  const [separateLandings, setSeparateLandings] = useState(settings?.separate_day_night ?? false);
  const [sicRequired, setSicRequired] = useState(settings?.sic_landing_currency ?? false);

  return (
    <FormSection title="Landing control settings for pilots">
      <div className="space-y-4">
        <AccountCheckbox
          label="Track daytime and nighttime activity separately"
          name="separate_day_night"
          isSelected={separateLandings}
          onChange={setSeparateLandings}
        />
        <div className="max-w-xs">
          <FormField label="Lookback period (days)" name="landing_window_days" type="number" defaultValue={String(settings?.landing_window_days ?? 90)} min={1} isRequired />
        </div>
        <fieldset hidden={separateLandings} disabled={separateLandings} className="min-w-0">
          <FormField label="Total landings" name="total_landings" defaultValue={String(settings?.total_landings ?? "")} type="number" isRequired={!separateLandings} min={0} />
        </fieldset>
        <fieldset hidden={!separateLandings} disabled={!separateLandings} className="min-w-0">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <FormField label="Daytime takeoffs" name="takeoff_day" defaultValue={String(settings?.takeoff_day ?? "")} type="number" min={0} />
            <FormField label="Nighttime takeoffs" name="takeoff_night" defaultValue={String(settings?.takeoff_night ?? "")} type="number" min={0} />
            <FormField label="Daytime landings" name="landing_day" defaultValue={String(settings?.landing_day ?? "")} type="number" min={0} />
            <FormField label="Nighttime landings" name="landing_night" defaultValue={String(settings?.landing_night ?? "")} type="number" min={0} />
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <AccountCheckbox
            label="Require SIC landing currency to carry passengers"
            name="sic_landing_currency"
            isSelected={sicRequired}
            onChange={setSicRequired}
          />
          <fieldset hidden={sicRequired} disabled={sicRequired}>
            <AccountCheckbox label="Can act as pilot flying" name="can_act_as_pilot_flying" defaultSelected={settings?.can_act_as_pilot_flying} />
          </fieldset>
        </div>
      </div>
    </FormSection>
  );
}

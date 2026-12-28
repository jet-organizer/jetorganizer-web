"use client";

import { Button, Checkbox, Form, Modal } from "@heroui/react";
import { useState, type SyntheticEvent } from "react";
import { FormField, FormSelect } from "@/shared/ui/form-fields";
import { changeUser } from "../models/actions";
import { pilotFleet, ratedAircraft, readUser, targetTypes, typeLabels, type Access, type Directory, type Profile, type UserType } from "../models/directory";
import { AircraftAssignments } from "./aircraft-assignments";
import { PilotRatings } from "./pilot-ratings";

export type DialogState = { operation: "invite"; profile?: never } | { operation: "edit" | "delete"; profile: Profile };

type Props = {
  state: DialogState;
  actor: Access;
  directory: Directory;
  close: (message?: string) => void;
};

export function UserDialog({ state: { operation, profile }, actor, directory, close }: Props) {
  const [type, setType] = useState<UserType>(profile?.type ?? actor.type);
  const [organization, setOrganization] = useState("");
  const [pilot, setPilot] = useState(profile?.codes.includes("pilot") ?? false);
  const [technician, setTechnician] = useState(profile?.codes.includes("technician") ?? false);
  const [technical, setTechnical] = useState<string[]>(profile?.technicianAircraft ?? []);
  const [ratings, setRatings] = useState<string[]>(profile?.ratings ?? []);
  const [assigned, setAssigned] = useState<string[]>(profile?.aircraft ?? []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const account = profile?.account ?? actor.account ?? organization;
  const owner = type === "aircraft_owner" ? profile?.owner ?? actor.owner ?? organization : null;
  const fleet = pilotFleet(directory.aircraft, account, owner);
  const { eligible, selected, removed } = ratedAircraft(fleet, pilot ? ratings : [], assigned);
  const removedRegistrations = fleet
    .filter(plane => profile?.aircraft.includes(plane.id) && (!pilot || !ratings.includes(plane.type)))
    .map(plane => plane.registration);
  const deleting = operation === "delete";
  const editing = operation === "edit";
  const types = targetTypes(actor.type);
  const blocked = !profile && ((type === "account" && actor.type === "jetorg" && !Object.keys(directory.accounts).length)
    || (type === "aircraft_owner" && actor.type === "account" && !Object.keys(directory.owners).length));
  const showRatings = pilot && type !== "jetorg" && !blocked;

  const showTechnician = technician && actor.type === "account" && type === "account" && directory.canAssignTechnicianAircraft;

  function changeOrganization(id: string, nextType = type) {
    if (id === organization && type === nextType) return;
    setType(nextType);
    setOrganization(id);
    setAssigned([]);
    setTechnical([]);
    setError("");
  }

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || blocked) return;
    const form = new FormData(event.currentTarget);
    if (profile) {
      form.set("id", profile.id);
      form.set("revision", profile.revision);
    }
    if (!deleting) {
      form.set("type", type);
      if (pilot && type !== "jetorg") {
        ratings.forEach(code => form.append("ratings", code));
        selected.forEach(id => form.append("aircraft", id));
      }
      if (showTechnician) {
        form.set("editTechnicianAircraft", "true");
        technical.forEach(id => form.append("technicianAircraft", id));
      }
      const result = readUser(form, actor, editing);
      if (result.error) return setError(result.error);
    }
    setError("");
    setPending(true);
    try {
      const message = await changeUser(operation, form);
      if (message) return setError(message);
      close(deleting ? "User deleted." : editing ? "Changes saved." : "Invitation sent to " + form.get("email") + ".");
    } catch {
      setError("Unable to confirm the change. Reload the directory before trying again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={open => { if (!open && !pending) close(); }}>
      <Modal.Container>
        <Modal.Dialog className={`rounded-[13px] border border-border ${deleting ? "sm:max-w-md" : "sm:max-w-xl"}`}>
          <Modal.Header>
            <Modal.Heading>{deleting ? "Delete user?" : editing ? "Edit user" : "Invite user"}</Modal.Heading>
          </Modal.Header>
          <Form onSubmit={submit} className="flex min-h-0 flex-col">
            <Modal.Body className="gap-4">
              {deleting ? (
                <p className="wrap-anywhere text-sm text-muted">
                  Permanently delete <strong className="text-foreground">{profile.name}</strong> ({profile.email})
                  from {profile.organization}? This removes their sign-in, pilot activity, crew documents and attachments. This action cannot be undone.
                </p>
              ) : (
                <>
                  {profile ? <p className="wrap-anywhere text-sm text-muted">
                    {profile.email} · {typeLabels[profile.type]} · {profile.organization}
                  </p> : <p className="text-sm text-muted">We’ll email a secure link to set a password and join JetOrganizer.</p>}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="First name" name="first" isRequired defaultValue={profile?.first ?? ""} />
                    <FormField label="Last name" name="last" isRequired defaultValue={profile?.last ?? ""} />
                    {!profile && <FormField label="Email address" name="email" type="email" isRequired />}
                    <FormField label="Phone number" name="phone" type="tel" placeholder="+1 202 555 0147" isRequired defaultValue={profile?.phone} />
                    {profile ? (
                      <FormSelect label="Status" name="status" options={["active", "inactive"]}
                        optionLabels={{ active: "Active", inactive: "Inactive" }} defaultValue={profile.status} isRequired />
                    ) : (
                      <>
                        {types.length > 1 ? <FormSelect label="User type" options={types} optionLabels={typeLabels}
                          value={type} onChange={value => {
                            if (value && value !== type) changeOrganization("", value as UserType);
                          }} isRequired />
                          : <FormField label="User type" value={typeLabels[type]} isReadOnly />}
                        {!blocked && type === "account" && actor.type === "jetorg" &&
                          <FormSelect label="Account" name="account" options={Object.keys(directory.accounts)} optionLabels={directory.accounts}
                            value={organization || null} onChange={id => changeOrganization(String(id ?? ""))} isRequired />}
                        {!blocked && type === "aircraft_owner" && actor.type === "account" &&
                          <FormSelect label="Aircraft owner" name="owner" options={Object.keys(directory.owners)} optionLabels={directory.owners}
                            value={organization || null} onChange={id => changeOrganization(String(id ?? ""))} isRequired />}
                      </>
                    )}
                  </div>
                  {blocked && <p role="alert" className="text-sm text-muted">
                    {type === "account" ? "Create or activate an account first." : "Create or activate an aircraft owner first."}
                  </p>}
                  <fieldset className="border-t border-separator pt-3">
                    <legend className="pr-2 text-sm font-medium">Roles</legend>
                    <div className="grid gap-x-3 gap-y-2 sm:grid-cols-2">
                      {Object.entries(directory.roles).filter(([code]) => actor.level === "superadmin" || code !== "superadmin").map(([code, name]) => (
                        <Checkbox key={code} name="codes" value={code} defaultSelected={profile?.codes.includes(code)}
                          onChange={checked => {
                            if (code === "pilot") setPilot(checked);
                            if (code === "technician") setTechnician(checked);
                            setError("");
                          }}>
                          <Checkbox.Content className="gap-2 text-sm">
                            <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                            {name}
                          </Checkbox.Content>
                        </Checkbox>
                      ))}
                    </div>
                  </fieldset>
                  {showRatings && (
                    <PilotRatings key={type + organization} catalog={directory.aircraftTypes} fleet={fleet}
                      ratings={ratings} change={next => { setRatings(next); setError(""); }} />
                  )}
                  {((!pilot && !!profile?.ratings.length) || !!removedRegistrations.length) && (
                    <p role="status" className="my-2 rounded-lg border border-border bg-default/40 p-3 text-sm wrap-anywhere">
                      {!pilot && "Removing the Pilot role clears all type ratings. "}
                      {!!removedRegistrations.length && <>Saving will unassign <strong>{removedRegistrations.join(", ")}</strong>. </>}
                      Saved flights will keep their crew.
                    </p>
                  )}
                  {showRatings && !!ratings.length && (
                    <AircraftAssignments roleName="Pilot" key={type + organization + ratings.join(",")} fleet={eligible}
                      needsOrganization={!account || owner === ""} selected={selected}
                      change={ids => setAssigned([...ids, ...removed.map(plane => plane.id)])} />
                  )}
                  {showTechnician && (
                    <AircraftAssignments roleName="Technician" fleet={directory.aircraft.filter(plane => plane.account === account)}
                      selected={technical} change={setTechnical} />
                  )}
                  {!technician && !!profile?.technicianAircraft?.length && (
                    <p role="status" className="rounded-lg border border-border bg-default/40 p-3 text-sm">
                      Removing the Technician role clears all technician aircraft assignments. Maintenance history will be preserved.
                    </p>
                  )}
                </>
              )}
              {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            </Modal.Body>
            <Modal.Footer>
              <Button type="button" size="sm" variant="outline" isDisabled={pending} onPress={() => close()}>Cancel</Button>
              <Button type="submit" size="sm" variant={deleting ? "danger" : "primary"} isPending={pending} isDisabled={blocked}>
                {deleting ? "Delete user" : editing ? "Save changes" : "Send invitation"}
              </Button>
            </Modal.Footer>
          </Form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

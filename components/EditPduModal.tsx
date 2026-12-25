"use client";

import { useState } from "react";
import { Activity, Check, Key, Lock, Plus, Server, Shield, Tag, Trash2, X } from "lucide-react";
import {
  findCatalogModel,
  getCatalogManufacturers,
  getModelDisplayInfo,
} from "@/lib/pdu-models";
import {
  DEFAULT_OUTLET_MAC_DISPLAY,
  formatMacDisplay,
  formatMacInput,
} from "@/lib/mac";
import {
  createDefaultSnmpFormState,
  SnmpConfigFields,
  toSnmpPayload,
  type SnmpFormState,
} from "./SnmpConfigFields";
import { Combobox, type ComboboxGroup } from "./ui/Combobox";
import { FormAlert } from "./ui/FormAlert";
import {
  FormField,
  FormSection,
  SegmentedControl,
  SelectInput,
  TextInput,
} from "./ui/FormFields";
import { TabPanel, UnderlineTabs } from "./ui/Tabs";
import { Badge, Button, Modal, ModalBody, ModalFooter, ModalHeader } from "./ui/primitives";

export interface EditPduTarget {
  id: string;
  name: string;
  fqdn: string | null;
  ip: string | null;
  macAddress: string | null;
  location: string;
  outletCount: number;
  vendorOidProfile: string;
  model: string | null;
  tags: string[];
  isOnline: boolean;
}

export interface EditTeamOption {
  id: string;
  name: string;
  externalGroupId: string | null;
}

export interface EditGrantItem {
  id: string;
  principalType: string;
  userSub: string | null;
  teamId: string | null;
  teamName: string | null;
  pduId: string;
  outletId: string | null;
  role: string;
}

interface EditPduModalProps {
  pdu: EditPduTarget;
  teams: EditTeamOption[];
  grants: EditGrantItem[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}

const MANUFACTURER_GROUPS = getCatalogManufacturers();

export function EditPduModal({
  pdu,
  teams,
  grants,
  onClose,
  onSaved,
}: EditPduModalProps) {
  const [activeTab, setActiveTab] = useState<"general" | "access" | "snmp">("general");
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Tab 1: General & Tags
  const [name, setName] = useState(pdu.name);
  const [fqdn, setFqdn] = useState(pdu.fqdn ?? "");
  const [ip, setIp] = useState(pdu.ip ?? "");
  const [macAddress, setMacAddress] = useState(formatMacDisplay(pdu.macAddress));
  const [location, setLocation] = useState(pdu.location ?? "");
  const [model, setModel] = useState(pdu.model ?? "");
  const [tags, setTags] = useState<string[]>(pdu.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [savingGeneral, setSavingGeneral] = useState(false);

  // Tab 1: Unit Admins (pdu_power whole-PDU grants)
  const [adminPrincipalType, setAdminPrincipalType] = useState<"team" | "user">("team");
  const [adminTeamId, setAdminTeamId] = useState(teams[0]?.id ?? "");
  const [adminUserSub, setAdminUserSub] = useState("");
  const [savingAdmin, setSavingAdmin] = useState(false);

  // Tab 2: SNMP Configuration (write-only credentials, no OID profile dropdown)
  const [snmpForm, setSnmpForm] = useState<SnmpFormState>(createDefaultSnmpFormState);
  const [savingSnmp, setSavingSnmp] = useState(false);
  const [testingSnmp, setTestingSnmp] = useState(false);
  const [testOutcome, setTestOutcome] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const displayInfo = getModelDisplayInfo(model || pdu.model, pdu.vendorOidProfile);
  const catalogModelMatch = findCatalogModel(model);

  const unitAdminGrants = grants.filter(
    (g) => g.pduId === pdu.id && g.outletId === null && g.role === "pdu_power"
  );

  function addTag() {
    const trimmed = tagInput.trim();
    if (!trimmed) return;
    if (!tags.includes(trimmed)) {
      setTags((prev) => [...prev, trimmed]);
    }
    setTagInput("");
  }

  function removeTag(target: string) {
    setTags((prev) => prev.filter((t) => t !== target));
  }

  async function handleSaveGeneral(e: React.FormEvent) {
    e.preventDefault();
    setSavingGeneral(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/pdu/${pdu.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          fqdn: fqdn || null,
          ip: ip || null,
          macAddress: macAddress || null,
          location,
          model: model || null,
          tags,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to update PDU");
      }
      await onSaved();
      setStatusMsg({ type: "ok", text: "PDU details and tags updated." });
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to update PDU",
      });
    } finally {
      setSavingGeneral(false);
    }
  }

  async function handleAddUnitAdmin(e: React.FormEvent) {
    e.preventDefault();
    setSavingAdmin(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/grants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          principalType: adminPrincipalType,
          teamId: adminPrincipalType === "team" ? adminTeamId : null,
          userSub: adminPrincipalType === "user" ? adminUserSub : null,
          pduId: pdu.id,
          outletId: null,
          role: "pdu_power",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to add unit admin");
      }
      setAdminUserSub("");
      await onSaved();
      setStatusMsg({ type: "ok", text: "Unit admin (pdu_power) added." });
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to add unit admin",
      });
    } finally {
      setSavingAdmin(false);
    }
  }

  async function handleRemoveUnitAdmin(grantId: string) {
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/admin/grants/${grantId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to remove unit admin");
      }
      await onSaved();
      setStatusMsg({ type: "ok", text: "Unit admin removed." });
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to remove unit admin",
      });
    }
  }

  async function handleSaveSnmp(e: React.FormEvent) {
    e.preventDefault();
    setSavingSnmp(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/pdu/${pdu.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          snmp: toSnmpPayload(snmpForm),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to update SNMP credentials");
      }
      setSnmpForm(createDefaultSnmpFormState());
      await onSaved();
      setStatusMsg({
        type: "ok",
        text: "Encrypted SNMP credentials updated.",
      });
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to update SNMP credentials",
      });
    } finally {
      setSavingSnmp(false);
    }
  }

  async function handleTestSavedSnmp() {
    setTestingSnmp(true);
    setTestOutcome(null);
    try {
      const res = await fetch("/api/admin/snmp-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pduId: pdu.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTestOutcome({ ok: false, text: data.error ?? "SNMP probe failed" });
        return;
      }
      setTestOutcome({
        ok: true,
        text: `Connected (${data.probe.latencyMs}ms) — Model: ${data.probe.model ?? "N/A"}, Outlets: ${data.probe.outletCount ?? "N/A"}`,
      });
    } catch (err) {
      setTestOutcome({
        ok: false,
        text: err instanceof Error ? err.message : "SNMP probe failed",
      });
    } finally {
      setTestingSnmp(false);
    }
  }

  return (
    <Modal open={true} onClose={onClose} maxWidthClass="max-w-2xl">
      <ModalHeader
        title={`Edit PDU: ${pdu.name}`}
        description={`${pdu.ip ?? pdu.fqdn} · ${displayInfo.manufacturer} ${displayInfo.modelLabel} · ${pdu.outletCount} outlets`}
        onClose={onClose}
      />

      <UnderlineTabs
        idPrefix="edit-pdu"
        ariaLabel="PDU edit sections"
        value={activeTab}
        onChange={setActiveTab}
        className="bg-zinc-50/70 px-6 dark:bg-zinc-950/40"
        items={[
          { key: "general", label: "General", icon: Server },
          { key: "access", label: "Access", icon: Shield, count: unitAdminGrants.length },
          { key: "snmp", label: "SNMP Configuration", icon: Key },
        ]}
      />

      <ModalBody className="flex flex-col gap-5">
        {statusMsg && (
          <FormAlert
            message={statusMsg.text}
            variant={statusMsg.type === "ok" ? "success" : "error"}
          />
        )}

        {activeTab === "general" && (
          <TabPanel idPrefix="edit-pdu" tabKey="general" className="flex flex-col gap-5">
            <form id="edit-pdu-general-form" onSubmit={handleSaveGeneral} className="flex flex-col gap-4">
              <FormSection title="Hardware &amp; Network">
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField id="edit-pdu-name" label="PDU Name" required>
                    <TextInput
                      id="edit-pdu-name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </FormField>
                  <FormField id="edit-pdu-fqdn" label="Hostname (FQDN)">
                    <TextInput
                      id="edit-pdu-fqdn"
                      mono
                      placeholder="pdu-a1.lab.internal"
                      value={fqdn}
                      onChange={(e) => setFqdn(e.target.value)}
                    />
                  </FormField>
                  <FormField id="edit-pdu-ip" label="IP Address">
                    <TextInput
                      id="edit-pdu-ip"
                      mono
                      placeholder="10.20.1.100"
                      value={ip}
                      onChange={(e) => setIp(e.target.value)}
                    />
                  </FormField>
                  <FormField id="edit-pdu-mac" label="MAC Address">
                    <TextInput
                      id="edit-pdu-mac"
                      mono
                      placeholder={DEFAULT_OUTLET_MAC_DISPLAY}
                      value={macAddress}
                      onChange={(e) => setMacAddress(formatMacInput(e.target.value))}
                    />
                  </FormField>
                  <FormField id="edit-pdu-location" label="Location">
                    <TextInput
                      id="edit-pdu-location"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                    />
                  </FormField>
                  <FormField id="edit-pdu-model" label="PDU Model">
                    <Combobox
                      id="edit-pdu-model"
                      value={catalogModelMatch ? catalogModelMatch.id : "__custom__"}
                      onChange={(nextValue) => {
                        if (nextValue !== "__custom__") {
                          setModel(nextValue);
                        }
                      }}
                      groups={[
                        ...(!catalogModelMatch
                          ? [
                              {
                                label: "Custom Hardware",
                                options: [
                                  {
                                    value: "__custom__",
                                    label:
                                      model ||
                                      `${displayInfo.manufacturer} (Custom)`,
                                    sublabel: displayInfo.typeLabel,
                                  },
                                ],
                              } satisfies ComboboxGroup,
                            ]
                          : []),
                        ...MANUFACTURER_GROUPS.map((group) => ({
                          label: group.manufacturer,
                          options: group.models.map((m) => ({
                            value: m.id,
                            label: m.model,
                            sublabel: m.type,
                            badge: `${m.outletCount} outlets`,
                            keywords: `${group.manufacturer} ${m.vendorOidProfile}`,
                          })),
                        })),
                      ]}
                      searchPlaceholder="Search manufacturer or model..."
                    />
                  </FormField>
                </div>
              </FormSection>

              <FormField id="edit-pdu-tag" label="Tags (Groups)">
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <Badge key={t} variant="indigo">
                      {t}
                      <button
                        type="button"
                        aria-label={`Remove tag ${t}`}
                        onClick={() => removeTag(t)}
                        className="text-blue-600 hover:text-blue-900 dark:text-blue-300 dark:hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                  {tags.length === 0 && (
                    <span className="text-xs text-zinc-500">No tags assigned</span>
                  )}
                </div>
                <div className="flex gap-2">
                  <TextInput
                    id="edit-pdu-tag"
                    leadingIcon={<Tag className="h-3.5 w-3.5" />}
                    placeholder="Add tag (e.g. prod, rack-a1, core-net)"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addTag();
                      }
                    }}
                  />
                  <Button variant="outline" size="sm" onClick={addTag}>
                    <Plus className="h-3.5 w-3.5" /> Add
                  </Button>
                </div>
              </FormField>
            </form>
          </TabPanel>
        )}

        {activeTab === "access" && (
          <TabPanel idPrefix="edit-pdu" tabKey="access" className="flex flex-col gap-4">
            <FormSection
              title="Unit Admins (pdu_power)"
              description="Teams or users granted full pdu_power control on this unit."
              badge={<Shield className="h-4 w-4 text-blue-600 dark:text-blue-400" />}
            >
              <div className="flex flex-col gap-1.5">
                {unitAdminGrants.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    No unit-level pdu_power grants assigned (global admins still have access).
                  </p>
                ) : (
                  unitAdminGrants.map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center justify-between rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-950/70"
                    >
                      <div className="flex items-center gap-2">
                        <Badge variant="neutral">{g.principalType}</Badge>
                        <span className="font-medium text-zinc-950 dark:text-white">
                          {g.principalType === "team" ? g.teamName : g.userSub}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveUnitAdmin(g.id)}
                        className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                        aria-label="Remove unit admin"
                        title="Remove unit admin"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleAddUnitAdmin} className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="sm:w-44">
                  <SegmentedControl
                    label="Unit admin principal type"
                    value={adminPrincipalType}
                    onChange={(v) => setAdminPrincipalType(v)}
                    options={[
                      { value: "team", label: "Team" },
                      { value: "user", label: "User" },
                    ]}
                  />
                </div>
                <div className="flex-1">
                  {adminPrincipalType === "team" ? (
                    <SelectInput
                      required
                      aria-label="Select team"
                      value={adminTeamId}
                      onChange={(e) => setAdminTeamId(e.target.value)}
                    >
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </SelectInput>
                  ) : (
                    <TextInput
                      required
                      mono
                      aria-label="User OIDC subject"
                      placeholder="User sub (e.g. mock-sub-ops)"
                      value={adminUserSub}
                      onChange={(e) => setAdminUserSub(e.target.value)}
                    />
                  )}
                </div>
                <Button type="submit" variant="secondary" size="md" disabled={savingAdmin}>
                  <Plus className="h-3.5 w-3.5" />
                  {savingAdmin ? "Adding..." : "Add Admin"}
                </Button>
              </form>
            </FormSection>
          </TabPanel>
        )}

        {activeTab === "snmp" && (
          <TabPanel idPrefix="edit-pdu" tabKey="snmp">
            <form id="edit-pdu-snmp-form" onSubmit={handleSaveSnmp} className="flex flex-col gap-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950/80 dark:text-zinc-300">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                Stored SNMP credentials are encrypted at rest in PostgreSQL and never
                displayed. Enter new credentials below to update them.
              </span>
            </div>

            <FormSection title="SNMP Credentials">
              <SnmpConfigFields
                value={snmpForm}
                onChange={setSnmpForm}
                requiredPasswords={true}
              />
            </FormSection>

            {testOutcome && (
              <FormAlert
                message={testOutcome.text}
                variant={testOutcome.ok ? "success" : "error"}
              />
            )}
          </form>
          </TabPanel>
        )}
      </ModalBody>

      {activeTab === "general" && (
        <ModalFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="edit-pdu-general-form" disabled={savingGeneral}>
            <Check className="h-3.5 w-3.5" />
            {savingGeneral ? "Saving..." : "Save General Details"}
          </Button>
        </ModalFooter>
      )}

      {activeTab === "access" && (
        <ModalFooter>
          <Button variant="outline" onClick={onClose}>
            Done
          </Button>
        </ModalFooter>
      )}

      {activeTab === "snmp" && (
        <ModalFooter className="justify-between">
          <Button
            variant="outline"
            disabled={testingSnmp}
            onClick={handleTestSavedSnmp}
          >
            <Activity className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            {testingSnmp ? "Testing..." : "Test Saved SNMP"}
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" form="edit-pdu-snmp-form" disabled={savingSnmp}>
              <Check className="h-3.5 w-3.5" />
              {savingSnmp ? "Updating..." : "Update SNMP Credentials"}
            </Button>
          </div>
        </ModalFooter>
      )}
    </Modal>
  );
}

"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  Plus,
  Search,
  ShieldCheck,
  Tag,
  X,
} from "lucide-react";
import {
  DEFAULT_OUTLET_MAC_DISPLAY,
  formatMacInput,
} from "@/lib/mac";
import {
  findCatalogModel,
  getCatalogManufacturers,
} from "@/lib/pdu-models";
import {
  createDefaultSnmpFormState,
  SnmpConfigFields,
  toSnmpPayload,
  type SnmpFormState,
} from "./SnmpConfigFields";
import { Combobox, type ComboboxGroup } from "./ui/Combobox";
import {
  FormField,
  FormSection,
  SwitchField,
  TextInput,
} from "./ui/FormFields";
import { Badge, Button, Modal, ModalBody, ModalFooter, ModalHeader } from "./ui/primitives";

interface AddPduModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (pdu: {
    id: string;
    name: string;
    outletCount: number;
    model: string | null;
  }) => Promise<void>;
}

interface MismatchInfo {
  detectedModel?: string | null;
  detectedProfile?: string | null;
  detectedOutletCount?: number | null;
}

interface WalkDiscoveryData {
  targetHost: string;
  latencyMs: number;
  sysObjectId: string | null;
  sysDescr: string | null;
  suggestedProfile: string | null;
  model: string | null;
  outletCount: number | null;
  walkRootOid: string | null;
  walkEntries: Array<{ oid: string; type: string; value: number | string }>;
}

const MANUFACTURER_GROUPS = getCatalogManufacturers();

const PDU_MODEL_GROUPS: ComboboxGroup[] = [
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
  {
    label: "New / Unknown Hardware",
    options: [
      {
        value: "__auto__",
        label: "Onboard New Model (Walk & Confirm Outlets)",
        sublabel: "Auto-detect MIB profile & outlet count via SNMP walk",
        keywords: "auto discover walk new unknown",
      },
    ],
  },
];

export function AddPduModal({ open, onClose, onCreated }: AddPduModalProps) {
  const [selectedModel, setSelectedModel] = useState("AP7900B");
  const [name, setName] = useState("");
  const [fqdn, setFqdn] = useState("");
  const [ip, setIp] = useState("");
  const [macAddress, setMacAddress] = useState("");
  const [location, setLocation] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [snmpForm, setSnmpForm] = useState<SnmpFormState>(createDefaultSnmpFormState);
  const [skipVerify, setSkipVerify] = useState(false);

  // 2-step Walk & Confirm state for __auto__
  const [walkResult, setWalkResult] = useState<WalkDiscoveryData | null>(null);
  const [confirmedOutletCount, setConfirmedOutletCount] = useState(8);
  const [confirmedModelName, setConfirmedModelName] = useState("");
  const [walkConfirmed, setWalkConfirmed] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState<MismatchInfo | null>(null);

  const isAutoMode = selectedModel === "__auto__";
  const selectedSpec = isAutoMode ? null : findCatalogModel(selectedModel);
  const detectedCatalogMatch = findCatalogModel(mismatch?.detectedModel);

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

  function resetForm() {
    setSelectedModel("AP7900B");
    setName("");
    setFqdn("");
    setIp("");
    setMacAddress("");
    setLocation("");
    setTags([]);
    setTagInput("");
    setSnmpForm(createDefaultSnmpFormState());
    setSkipVerify(false);
    setWalkResult(null);
    setConfirmedOutletCount(8);
    setConfirmedModelName("");
    setWalkConfirmed(false);
    setError(null);
    setMismatch(null);
  }

  async function handleWalkForNewModel() {
    const targetHost = ip.trim() || fqdn.trim();
    if (!targetHost) {
      setError("Enter a Hostname or IP Address before walking the PDU.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setWalkResult(null);
    setWalkConfirmed(false);

    try {
      const res = await fetch("/api/admin/snmp-discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          host: targetHost,
          snmp: toSnmpPayload(snmpForm),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "SNMP walk failed");
        return;
      }
      const d: WalkDiscoveryData = data.discovery;
      setWalkResult(d);
      setConfirmedOutletCount(d.outletCount && d.outletCount > 0 ? d.outletCount : 8);
      setConfirmedModelName(d.model ?? "Custom PDU");
    } catch (err) {
      setError(err instanceof Error ? err.message : "SNMP walk failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMismatch(null);

    if (isAutoMode && !walkResult) {
      await handleWalkForNewModel();
      return;
    }

    if (isAutoMode && walkResult && !walkConfirmed) {
      setError("Please confirm the detected model and outlet count before saving.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = isAutoMode && walkResult
        ? {
            name,
            fqdn,
            ip: ip || null,
            macAddress,
            location,
            model: confirmedModelName.trim() || walkResult.model || "Custom PDU",
            vendorOidProfile: walkResult.suggestedProfile ?? "apc",
            outletCount: confirmedOutletCount,
            tags,
            snmp: toSnmpPayload(snmpForm),
            verifySnmp: false,
          }
        : {
            name,
            fqdn,
            ip: ip || null,
            macAddress,
            location,
            model: selectedModel,
            tags,
            snmp: toSnmpPayload(snmpForm),
            verifySnmp: !skipVerify,
          };

      const res = await fetch("/api/pdu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to create PDU");
        if (data.mismatch) {
          setMismatch(data.mismatch);
        }
        return;
      }

      await onCreated(data.pdu);
      resetForm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create PDU");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} maxWidthClass="max-w-2xl">
      <ModalHeader
        title="Add PDU"
        description="Name, Hostname, MAC Address, and SNMP credentials are required. Outlet count and OIDs are auto-resolved."
        onClose={onClose}
      />

      <form
        onSubmit={handleSubmit}
        className="flex min-h-0 flex-1 flex-col"
      >
        <ModalBody className="flex flex-col gap-5">
        {error && (
          <div
            role="alert"
            className="animate-mask-reveal flex flex-col gap-2 rounded-xl border border-rose-500/35 bg-rose-50 p-3.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{error}</span>
            </div>
            {detectedCatalogMatch && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rose-500/20 pt-2">
                <span className="text-rose-900 dark:text-rose-100">
                  Detected catalog model:{" "}
                  <strong>
                    {detectedCatalogMatch.manufacturer} {detectedCatalogMatch.model}
                  </strong>{" "}
                  ({detectedCatalogMatch.outletCount} outlets)
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setSelectedModel(detectedCatalogMatch.id);
                    setError(null);
                    setMismatch(null);
                  }}
                >
                  Switch to {detectedCatalogMatch.model}
                </Button>
              </div>
            )}
          </div>
        )}

        <FormField
          id="add-pdu-model"
          label="PDU Model"
          required
          hint={
            !selectedSpec
              ? 'Step 1: Click "Walk PDU & Detect Outlets" to inspect the device. Step 2: Confirm the detected outlet count to save.'
              : undefined
          }
        >
          <Combobox
            id="add-pdu-model"
            value={selectedModel}
            onChange={(nextValue) => {
              setSelectedModel(nextValue);
              setMismatch(null);
              setWalkResult(null);
              setWalkConfirmed(false);
            }}
            groups={PDU_MODEL_GROUPS}
            searchPlaceholder="Search APC, Tripp Lite, AP7900B, Switched..."
            emptyMessage="No catalog models match your search."
          />

          {selectedSpec && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-zinc-500 dark:text-zinc-400">
              <Badge variant="indigo">{selectedSpec.manufacturer}</Badge>
              <span>{selectedSpec.type}</span>
              <span className="tabular-nums text-zinc-700 dark:text-zinc-300">
                &middot; {selectedSpec.outletCount} outlets
              </span>
            </div>
          )}
        </FormField>

        <FormSection
          title="Hardware Identity"
          description="Unique hostname and MAC address identify the PDU and auto-name outlets."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="add-pdu-name" label="PDU Name" required>
              <TextInput
                id="add-pdu-name"
                required
                placeholder="e.g. EAV-PDU-1068230"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </FormField>
            <FormField id="add-pdu-fqdn" label="Hostname (Unique)" required>
              <TextInput
                id="add-pdu-fqdn"
                mono
                required
                placeholder="EAV-PDU-1111111"
                value={fqdn}
                onChange={(e) => setFqdn(e.target.value)}
              />
            </FormField>
            <FormField id="add-pdu-mac" label="MAC Address (Unique)" required>
              <TextInput
                id="add-pdu-mac"
                mono
                required
                placeholder={DEFAULT_OUTLET_MAC_DISPLAY}
                value={macAddress}
                onChange={(e) => setMacAddress(formatMacInput(e.target.value))}
              />
            </FormField>
            <FormField id="add-pdu-ip" label="IP Address (Optional)">
              <TextInput
                id="add-pdu-ip"
                mono
                placeholder="10.20.1.100"
                value={ip}
                onChange={(e) => setIp(e.target.value)}
              />
            </FormField>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="add-pdu-location" label="Location">
              <TextInput
                id="add-pdu-location"
                placeholder="e.g. EAV Lab - Rack 12"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </FormField>
            <FormField id="add-pdu-tag" label="Tags (Groups)">
              <div className="flex gap-2">
                <TextInput
                  id="add-pdu-tag"
                  leadingIcon={<Tag className="h-3.5 w-3.5" />}
                  placeholder="Add tag & press Enter"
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
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </Button>
              </div>
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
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
                </div>
              )}
            </FormField>
          </div>
        </FormSection>

        <FormSection
          title="SNMP Credentials"
          description="Encrypted with AES-256-GCM at rest and never displayed after saving."
          badge={<Badge variant="neutral">Required</Badge>}
        >
          <SnmpConfigFields value={snmpForm} onChange={setSnmpForm} />
        </FormSection>

        {isAutoMode && walkResult && (
          <div className="flex flex-col gap-3 rounded-xl border border-blue-500/35 bg-blue-50 p-4 text-xs dark:border-blue-500/40 dark:bg-blue-500/10">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-blue-900 dark:text-blue-200">
                SNMP Walk Results ({walkResult.walkEntries.length} OIDs in{" "}
                {walkResult.latencyMs}ms)
              </span>
              <Badge variant="indigo">
                Profile: {walkResult.suggestedProfile ?? "unknown"}
              </Badge>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField id="walk-model-name" label="Confirmed Model Name" required>
                <TextInput
                  id="walk-model-name"
                  required
                  value={confirmedModelName}
                  onChange={(e) => setConfirmedModelName(e.target.value)}
                />
              </FormField>
              <FormField
                id="walk-outlet-count"
                label="Confirmed Outlet Count (1–128)"
                required
              >
                <TextInput
                  id="walk-outlet-count"
                  mono
                  type="number"
                  min={1}
                  max={128}
                  required
                  value={confirmedOutletCount}
                  onChange={(e) => setConfirmedOutletCount(Number(e.target.value))}
                />
              </FormField>
            </div>

            <div className="truncate font-mono text-[11px] text-zinc-600 dark:text-zinc-300">
              sysObjectID: {walkResult.sysObjectId ?? "N/A"} | sysDescr:{" "}
              {walkResult.sysDescr ?? "N/A"}
            </div>

            <details>
              <summary className="cursor-pointer text-[11px] font-medium text-blue-700 hover:underline dark:text-blue-300">
                Inspect walked OIDs ({walkResult.walkEntries.length})
              </summary>
              <div className="mt-1.5 max-h-36 overflow-y-auto rounded-lg border border-zinc-200 bg-white p-2 font-mono text-[10px] text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                {walkResult.walkEntries.slice(0, 60).map((entry) => (
                  <div key={entry.oid} className="truncate">
                    {entry.oid} = [{entry.type}] {String(entry.value)}
                  </div>
                ))}
              </div>
            </details>

            <SwitchField
              id="walk-confirm-switch"
              checked={walkConfirmed}
              onChange={setWalkConfirmed}
              label={`Confirm ${confirmedOutletCount} Outlets`}
              description="Verify the detected model and outlet count before provisioning."
            />
          </div>
        )}

        {!isAutoMode && (
          <SwitchField
            id="skip-verify-switch"
            checked={skipVerify}
            onChange={setSkipVerify}
            label="Skip Live SNMP Model Check"
            description="Save offline without polling the device over UDP/161."
          />
        )}

        </ModalBody>

        <ModalFooter className="justify-between">
          <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            {isAutoMode
              ? walkResult
                ? "Ready to save confirmed model"
                : "Walks PDU before saving"
              : skipVerify
                ? "Offline save (no SNMP probe)"
                : "Verifies model over SNMP before saving"}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            {isAutoMode && walkResult && (
              <Button
                variant="secondary"
                disabled={submitting}
                onClick={handleWalkForNewModel}
              >
                <Search className="h-3.5 w-3.5" />
                Re-Walk
              </Button>
            )}
            <Button type="submit" disabled={submitting}>
              {isAutoMode && !walkResult ? (
                <>
                  <Search className="h-3.5 w-3.5" />
                  {submitting ? "Walking PDU..." : "Walk PDU & Detect Outlets"}
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  {submitting
                    ? "Saving..."
                    : isAutoMode
                      ? "Confirm & Save PDU"
                      : skipVerify
                        ? "Save PDU"
                        : "Verify & Save PDU"}
                </>
              )}
            </Button>
          </div>
        </ModalFooter>
      </form>
    </Modal>
  );
}

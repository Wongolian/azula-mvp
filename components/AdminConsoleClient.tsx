"use client";

import dynamic from "next/dynamic";
import { startTransition, useEffect, useState } from "react";
import { Edit3, Plus, Search, Server, ShieldCheck, Trash2, Users } from "lucide-react";
import { getModelDisplayInfo } from "@/lib/pdu-models";
import {
  FormField,
  SegmentedControl,
  SelectInput,
  TextInput,
} from "./ui/FormFields";
import { PaginationBar } from "./ui/PaginationBar";
import { useToast } from "./ui/ToastProvider";
import { Badge, Button } from "./ui/primitives";

const AddPduModal = dynamic(
  () => import("./AddPduModal").then((m) => m.AddPduModal),
  { ssr: false }
);
const EditPduModal = dynamic(
  () => import("./EditPduModal").then((m) => m.EditPduModal),
  { ssr: false }
);

interface TeamItem {
  id: string;
  name: string;
  externalGroupId: string | null;
}

interface PduItem {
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

interface GrantItem {
  id: string;
  principalType: string;
  userSub: string | null;
  teamId: string | null;
  teamName: string | null;
  pduId: string;
  pduName: string | null;
  outletId: string | null;
  outletNumber: number | null;
  outletLabel: string | null;
  role: string;
}

interface OutletOption {
  id: string;
  outletNumber: number;
  label: string;
}

interface AdminConsoleClientProps {
  initialPdus: PduItem[];
  initialTeams: TeamItem[];
  initialGrants: GrantItem[];
}

type TabKey = "pdus" | "teams" | "grants";

export function AdminConsoleClient({
  initialPdus,
  initialTeams,
  initialGrants,
}: AdminConsoleClientProps) {
  const [tab, setTab] = useState<TabKey>("pdus");
  const [pdus, setPdus] = useState(initialPdus);
  const [teams, setTeams] = useState(initialTeams);
  const [grants, setGrants] = useState(initialGrants);
  const [outletsByPdu, setOutletsByPdu] = useState<Record<string, OutletOption[]>>({});
  const [loadingGrantOutlets, setLoadingGrantOutlets] = useState(false);
  const toast = useToast();

  // PDU table filter, pagination & modals
  const [pduFilter, setPduFilter] = useState("");
  const [pduPage, setPduPage] = useState(1);
  const [pduPageSize, setPduPageSize] = useState(25);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingPdu, setEditingPdu] = useState<PduItem | null>(null);

  // Team Form state
  const [teamName, setTeamName] = useState("");
  const [teamExtGroup, setTeamExtGroup] = useState("");

  // Grant Form state
  const [grantPrincipalType, setGrantPrincipalType] = useState<"team" | "user">("team");
  const [grantUserSub, setGrantUserSub] = useState("");
  const [grantTeamId, setGrantTeamId] = useState(initialTeams[0]?.id ?? "");
  const [grantPduId, setGrantPduId] = useState(initialPdus[0]?.id ?? "");
  const [grantOutletId, setGrantOutletId] = useState("");
  const [grantRole, setGrantRole] = useState("outlet_power");

  useEffect(() => {
    if (tab !== "grants" || !grantPduId || outletsByPdu[grantPduId]) {
      return;
    }
    let cancelled = false;
    setLoadingGrantOutlets(true);
    fetch(`/api/pdu/${grantPduId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((detail) => {
        if (cancelled || !detail) return;
        const list = (detail.outlets ?? []).map((o: OutletOption) => ({
          id: o.id,
          outletNumber: o.outletNumber,
          label: o.label,
        }));
        setOutletsByPdu((prev) => ({ ...prev, [grantPduId]: list }));
      })
      .finally(() => {
        if (!cancelled) setLoadingGrantOutlets(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tab, grantPduId, outletsByPdu]);

  async function refreshAll() {
    const [pduRes, teamRes, grantRes] = await Promise.all([
      fetch("/api/pdu"),
      fetch("/api/admin/teams"),
      fetch("/api/admin/grants"),
    ]);
    if (pduRes.ok) {
      const d = await pduRes.json();
      setPdus(d.pdus ?? []);
    }
    if (teamRes.ok) {
      const d = await teamRes.json();
      setTeams(d.teams ?? []);
    }
    if (grantRes.ok) {
      const d = await grantRes.json();
      setGrants(d.grants ?? []);
    }
  }

  async function handlePduCreated(created: {
    id: string;
    name: string;
    outletCount: number;
    model: string | null;
  }) {
    toast.success(
      `Added "${created.name}"`,
      `${created.model ?? "PDU"} · ${created.outletCount} outlets`
    );
    await refreshAll();
  }

  async function handleDeletePdu(id: string, name: string) {
    const res = await fetch(`/api/pdu/${id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error ?? "Failed to delete PDU");
      return;
    }
    setOutletsByPdu((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    toast.success(`Deleted PDU "${name}"`);
    await refreshAll();
  }

  async function handleCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/teams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: teamName,
        externalGroupId: teamExtGroup || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error ?? "Failed to create team");
      return;
    }
    setTeamName("");
    setTeamExtGroup("");
    toast.success(`Created team "${data.team.name}"`);
    await refreshAll();
  }

  async function handleDeleteTeam(id: string, name: string) {
    const res = await fetch(`/api/admin/teams/${id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error ?? "Failed to delete team");
      return;
    }
    toast.success(`Deleted team "${name}"`);
    await refreshAll();
  }

  async function handleCreateGrant(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/grants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        principalType: grantPrincipalType,
        userSub: grantPrincipalType === "user" ? grantUserSub : null,
        teamId: grantPrincipalType === "team" ? grantTeamId : null,
        pduId: grantPduId,
        outletId: grantOutletId || null,
        role: grantRole,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error ?? "Failed to create grant");
      return;
    }
    setGrantUserSub("");
    setGrantOutletId("");
    toast.success("Access grant created");
    await refreshAll();
  }

  async function handleDeleteGrant(id: string) {
    const res = await fetch(`/api/admin/grants/${id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error ?? "Failed to revoke grant");
      return;
    }
    toast.success("Access grant revoked");
    await refreshAll();
  }

  const filteredPdus = pdus.filter((p) => {
    const q = pduFilter.trim().toLowerCase();
    if (!q) return true;
    const info = getModelDisplayInfo(p.model, p.vendorOidProfile);
    return (
      p.name.toLowerCase().includes(q) ||
      (p.fqdn ?? "").toLowerCase().includes(q) ||
      (p.ip ?? "").toLowerCase().includes(q) ||
      info.manufacturer.toLowerCase().includes(q) ||
      info.modelLabel.toLowerCase().includes(q) ||
      info.typeLabel.toLowerCase().includes(q) ||
      (p.tags ?? []).some((t) => t.toLowerCase().includes(q))
    );
  });

  const pduTotalPages = Math.max(Math.ceil(filteredPdus.length / pduPageSize), 1);
  const safePduPage = Math.min(pduPage, pduTotalPages);
  const pagedPdus = filteredPdus.slice(
    (safePduPage - 1) * pduPageSize,
    safePduPage * pduPageSize
  );

  const outletsForSelectedPdu = [...(outletsByPdu[grantPduId] ?? [])].sort(
    (a, b) => a.outletNumber - b.outletNumber
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white">
          Admin Console
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Manage your PDU fleet, teams, and role-based access grants.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Admin sections"
        className="flex flex-wrap gap-2 border-b border-zinc-200 pb-3 dark:border-zinc-800"
      >
        {[
          { key: "pdus", label: `PDUs (${pdus.length})`, icon: Server },
          { key: "teams", label: `Teams (${teams.length})`, icon: Users },
          { key: "grants", label: `Access Grants (${grants.length})`, icon: ShieldCheck },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => startTransition(() => setTab(item.key as TabKey))}
              className={`rubber-press inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
                tab === item.key
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "pdus" && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={pduFilter}
                onChange={(e) => {
                  setPduFilter(e.target.value);
                  setPduPage(1);
                }}
                placeholder="Filter by name, hostname, model, or tag..."
                className="w-full rounded-lg border border-zinc-200 bg-white py-2 pl-9 pr-3 text-sm text-zinc-950 placeholder-zinc-400 shadow-2xs focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder-zinc-500"
              />
            </div>

            <Button onClick={() => setAddModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Add PDU
            </Button>
          </div>

          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
                <thead className="bg-zinc-50 text-left text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:bg-zinc-950/70 dark:text-zinc-400">
                  <tr>
                    <th className="px-5 py-3.5">Name</th>
                    <th className="px-5 py-3.5">Hostname</th>
                    <th className="px-5 py-3.5">Manufacturer &amp; Type</th>
                    <th className="px-5 py-3.5">Tags</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                  {pagedPdus.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-5 py-10 text-center text-sm text-zinc-500 dark:text-zinc-400"
                      >
                        {pduFilter.trim()
                          ? "No PDUs match your filter."
                          : "No PDUs configured yet. Click \"Add PDU\" to onboard your first unit."}
                      </td>
                    </tr>
                  ) : (
                    pagedPdus.map((p) => {
                      const info = getModelDisplayInfo(p.model, p.vendorOidProfile);
                      return (
                        <tr
                          key={p.id}
                          className="table-row-cv transition hover:bg-zinc-50 dark:hover:bg-zinc-900/90"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  p.isOnline ? "bg-emerald-500" : "bg-rose-500"
                                }`}
                                title={p.isOnline ? "Online" : "Offline"}
                              />
                              <div className="flex flex-col">
                                <span className="font-medium text-zinc-950 dark:text-white">
                                  {p.name}
                                </span>
                                {p.location && (
                                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                                    {p.location}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 font-mono text-xs text-zinc-700 dark:text-zinc-300">
                            <div>{p.fqdn ?? p.ip}</div>
                            {p.fqdn && p.ip && (
                              <div className="text-[11px] text-zinc-500">{p.ip}</div>
                            )}
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="font-medium text-zinc-900 dark:text-zinc-100">
                              {info.manufacturer} &middot; {info.modelLabel}
                            </div>
                            <div className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                              {info.typeLabel} &middot; {p.outletCount} outlets
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            {p.tags && p.tags.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {p.tags.map((tag) => (
                                  <Badge key={tag} variant="indigo">
                                    {tag}
                                  </Badge>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-zinc-400 dark:text-zinc-500">—</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setEditingPdu(p)}
                                className="rounded-lg p-1.5 text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
                                title="Edit PDU"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePdu(p.id, p.name)}
                                className="rounded-lg p-1.5 text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                                title="Delete PDU"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <PaginationBar
            page={safePduPage}
            pageSize={pduPageSize}
            total={filteredPdus.length}
            totalPages={pduTotalPages}
            itemLabel="PDUs"
            onPageChange={(next) => startTransition(() => setPduPage(next))}
            onPageSizeChange={(nextSize) => {
              startTransition(() => {
                setPduPageSize(nextSize);
                setPduPage(1);
              });
            }}
          />
        </div>
      )}

      {tab === "teams" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleCreateTeam}
            className="flex h-fit flex-col gap-3.5 rounded-xl border border-zinc-200 bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/60"
          >
            <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-white">
              <Plus className="h-4 w-4 text-blue-600 dark:text-blue-400" /> Add Team
            </h2>
            <FormField id="team-name" label="Team Name" required>
              <TextInput
                id="team-name"
                required
                placeholder="e.g. SRE Team"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
              />
            </FormField>
            <FormField
              id="team-ext-group"
              label="External Group ID (OIDC)"
              hint="Maps to Pocket ID groups claim on sign-in."
            >
              <TextInput
                id="team-ext-group"
                mono
                placeholder="e.g. group-sre"
                value={teamExtGroup}
                onChange={(e) => setTeamExtGroup(e.target.value)}
              />
            </FormField>
            <Button type="submit" className="w-full">
              Create Team
            </Button>
          </form>

          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xs lg:col-span-2 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
                <thead className="bg-zinc-50 text-left text-xs uppercase text-zinc-500 dark:bg-zinc-950/70 dark:text-zinc-400">
                  <tr>
                    <th className="px-4 py-3">Team Name</th>
                    <th className="px-4 py-3">External Group ID (OIDC)</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                  {teams.map((t) => (
                    <tr key={t.id}>
                      <td className="px-4 py-3 font-medium text-zinc-950 dark:text-white">
                        {t.name}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-zinc-600 dark:text-zinc-300">
                        {t.externalGroupId ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteTeam(t.id, t.name)}
                          className="rounded p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                          title="Delete team"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "grants" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleCreateGrant}
            className="flex h-fit flex-col gap-3.5 rounded-xl border border-zinc-200 bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/60"
          >
            <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-white">
              <Plus className="h-4 w-4 text-blue-600 dark:text-blue-400" /> Assign Access Grant
            </h2>

            <FormField id="grant-principal-type" label="Principal Type" required>
              <SegmentedControl
                label="Grant principal type"
                value={grantPrincipalType}
                onChange={(v) => setGrantPrincipalType(v)}
                options={[
                  { value: "team", label: "Team" },
                  { value: "user", label: "User (OIDC sub)" },
                ]}
              />
            </FormField>

            {grantPrincipalType === "team" ? (
              <FormField id="grant-team" label="Team" required>
                <SelectInput
                  id="grant-team"
                  required
                  value={grantTeamId}
                  onChange={(e) => setGrantTeamId(e.target.value)}
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </SelectInput>
              </FormField>
            ) : (
              <FormField id="grant-user-sub" label="User OIDC Subject" required>
                <TextInput
                  id="grant-user-sub"
                  mono
                  required
                  placeholder="e.g. mock-sub-dev"
                  value={grantUserSub}
                  onChange={(e) => setGrantUserSub(e.target.value)}
                />
              </FormField>
            )}

            <FormField id="grant-pdu" label="Target PDU" required>
              <SelectInput
                id="grant-pdu"
                required
                value={grantPduId}
                onChange={(e) => {
                  setGrantPduId(e.target.value);
                  setGrantOutletId("");
                }}
              >
                {pdus.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </SelectInput>
            </FormField>

            <FormField id="grant-outlet" label="Scope (PDU or Single Outlet)">
              <SelectInput
                id="grant-outlet"
                value={grantOutletId}
                onChange={(e) => setGrantOutletId(e.target.value)}
                disabled={loadingGrantOutlets}
              >
                <option value="">
                  {loadingGrantOutlets
                    ? "Loading outlets..."
                    : "Whole PDU (all outlets)"}
                </option>
                {outletsForSelectedPdu.map((o) => (
                  <option key={o.id} value={o.id}>
                    Outlet #{o.outletNumber} ({o.label || "unnamed"})
                  </option>
                ))}
              </SelectInput>
            </FormField>

            <FormField id="grant-role" label="Permission Role" required>
              <SelectInput
                id="grant-role"
                value={grantRole}
                onChange={(e) => setGrantRole(e.target.value)}
              >
                <option value="viewer">viewer (read-only)</option>
                <option value="outlet_power">outlet_power (outlet ON/OFF/REBOOT &amp; edit)</option>
                <option value="pdu_power">pdu_power (includes full PDU_REBOOT)</option>
              </SelectInput>
            </FormField>

            <Button type="submit" className="w-full">
              Assign Grant
            </Button>
          </form>

          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xs lg:col-span-2 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
                <thead className="bg-zinc-50 text-left text-xs uppercase text-zinc-500 dark:bg-zinc-950/70 dark:text-zinc-400">
                  <tr>
                    <th className="px-4 py-3">Principal</th>
                    <th className="px-4 py-3">Target</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                  {grants.map((g) => (
                    <tr key={g.id}>
                      <td className="px-4 py-3 text-xs">
                        <Badge variant="neutral">{g.principalType}</Badge>{" "}
                        <span className="font-medium text-zinc-950 dark:text-white">
                          {g.principalType === "team" ? g.teamName : g.userSub}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-700 dark:text-zinc-300">
                        <div>{g.pduName}</div>
                        <div className="text-zinc-500 dark:text-zinc-400">
                          {g.outletId
                            ? `Outlet #${g.outletNumber} (${g.outletLabel || ""})`
                            : "Whole PDU"}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-blue-600 dark:text-blue-400">
                        {g.role}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteGrant(g.id)}
                          className="rounded p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                          title="Revoke grant"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {addModalOpen && (
        <AddPduModal
          open={addModalOpen}
          onClose={() => setAddModalOpen(false)}
          onCreated={handlePduCreated}
        />
      )}

      {editingPdu && (
        <EditPduModal
          pdu={pdus.find((x) => x.id === editingPdu.id) ?? editingPdu}
          teams={teams}
          grants={grants}
          onClose={() => setEditingPdu(null)}
          onSaved={refreshAll}
        />
      )}
    </div>
  );
}

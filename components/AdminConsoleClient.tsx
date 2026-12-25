"use client";

import dynamic from "next/dynamic";
import { startTransition, useCallback, useState } from "react";
import { Download, Server, ShieldCheck, Users } from "lucide-react";
import { AdminExportsTab } from "./admin/AdminExportsTab";
import { AdminGrantsTab } from "./admin/AdminGrantsTab";
import { AdminPdusTab } from "./admin/AdminPdusTab";
import { AdminTeamsTab } from "./admin/AdminTeamsTab";
import type {
  GrantItem,
  OutletOption,
  PduItem,
  TeamItem,
} from "./admin/types";
import { TabPanel, UnderlineTabs } from "./ui/Tabs";
import { useToast } from "./ui/ToastProvider";

const AddPduModal = dynamic(
  () => import("./AddPduModal").then((m) => m.AddPduModal),
  { ssr: false }
);
const EditPduModal = dynamic(
  () => import("./EditPduModal").then((m) => m.EditPduModal),
  { ssr: false }
);

interface AdminConsoleClientProps {
  initialPdus: PduItem[];
  initialTeams: TeamItem[];
  initialGrants: GrantItem[];
}

type TabKey = "pdus" | "teams" | "grants" | "exports";

export function AdminConsoleClient({
  initialPdus,
  initialTeams,
  initialGrants,
}: AdminConsoleClientProps) {
  const [tab, setTab] = useState<TabKey>("pdus");
  const [pdus, setPdus] = useState(initialPdus);
  const [teams, setTeams] = useState(initialTeams);
  const [grants, setGrants] = useState(initialGrants);
  const [outletsByPdu, setOutletsByPdu] = useState<
    Record<string, OutletOption[]>
  >({});
  const [loadingGrantOutlets, setLoadingGrantOutlets] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingPdu, setEditingPdu] = useState<PduItem | null>(null);
  const toast = useToast();

  const ensurePduOutlets = useCallback(
    (pduId: string) => {
      if (!pduId || outletsByPdu[pduId]) return;
      setLoadingGrantOutlets(true);
      fetch(`/api/pdu/${pduId}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((detail) => {
          if (!detail) return;
          const list = (detail.outlets ?? []).map((o: OutletOption) => ({
            id: o.id,
            outletNumber: o.outletNumber,
            label: o.label,
          }));
          setOutletsByPdu((prev) => ({ ...prev, [pduId]: list }));
        })
        .finally(() => {
          setLoadingGrantOutlets(false);
        });
    },
    [outletsByPdu]
  );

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

  async function handleCreateTeam(input: {
    name: string;
    externalGroupId: string | null;
  }): Promise<boolean> {
    const res = await fetch("/api/admin/teams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error ?? "Failed to create team");
      return false;
    }
    toast.success(`Created team "${data.team.name}"`);
    await refreshAll();
    return true;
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

  async function handleCreateGrant(input: {
    principalType: "team" | "user";
    userSub: string | null;
    teamId: string | null;
    pduId: string;
    outletId: string | null;
    role: string;
  }): Promise<boolean> {
    const res = await fetch("/api/admin/grants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error ?? "Failed to create grant");
      return false;
    }
    toast.success("Access Grant Created");
    await refreshAll();
    return true;
  }

  async function handleDeleteGrant(id: string) {
    const res = await fetch(`/api/admin/grants/${id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error ?? "Failed to revoke grant");
      return;
    }
    toast.success("Access Grant Revoked");
    await refreshAll();
  }

  const onlinePdus = pdus.filter((p) => p.isOnline).length;
  const offlinePdus = pdus.length - onlinePdus;

  return (
    <div className="flex flex-col gap-4">
      {/* Compact Console Header + Fleet Summary */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            Admin Console
          </h1>
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
            Manage your PDU fleet, teams, role-based access grants, and CSV
            exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-600 dark:text-zinc-400">
          <div className="flex items-baseline gap-1.5">
            <span className="text-base font-semibold tabular-nums text-zinc-950 dark:text-white">
              {pdus.length.toLocaleString()}
            </span>
            <span>PDUs</span>
          </div>
          <span className="h-3.5 w-px bg-zinc-200 dark:bg-zinc-800" aria-hidden="true" />
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {onlinePdus.toLocaleString()}
            </span>
            <span>online</span>
          </div>
          {offlinePdus > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              {offlinePdus} offline
            </span>
          )}
          <span className="h-3.5 w-px bg-zinc-200 dark:bg-zinc-800" aria-hidden="true" />
          <div className="flex items-baseline gap-1.5">
            <span className="font-semibold tabular-nums text-zinc-950 dark:text-white">
              {teams.length.toLocaleString()}
            </span>
            <span>teams</span>
          </div>
          <span className="h-3.5 w-px bg-zinc-200 dark:bg-zinc-800" aria-hidden="true" />
          <div className="flex items-baseline gap-1.5">
            <span className="font-semibold tabular-nums text-zinc-950 dark:text-white">
              {grants.length.toLocaleString()}
            </span>
            <span>grants</span>
          </div>
        </div>
      </div>

      <UnderlineTabs
        idPrefix="admin-console"
        ariaLabel="Admin sections"
        value={tab}
        onChange={(next) => startTransition(() => setTab(next))}
        items={[
          { key: "pdus", label: "PDUs", icon: Server, count: pdus.length },
          { key: "teams", label: "Teams", icon: Users, count: teams.length },
          {
            key: "grants",
            label: "Access Grants",
            icon: ShieldCheck,
            count: grants.length,
          },
          { key: "exports", label: "Exports", icon: Download },
        ]}
      />

      {tab === "pdus" && (
        <TabPanel idPrefix="admin-console" tabKey="pdus">
          <AdminPdusTab
            pdus={pdus}
            onAddPdu={() => setAddModalOpen(true)}
            onEditPdu={(pdu) => setEditingPdu(pdu)}
            onDeletePdu={handleDeletePdu}
          />
        </TabPanel>
      )}

      {tab === "teams" && (
        <TabPanel idPrefix="admin-console" tabKey="teams">
          <AdminTeamsTab
            teams={teams}
            grants={grants}
            onCreateTeam={handleCreateTeam}
            onDeleteTeam={handleDeleteTeam}
          />
        </TabPanel>
      )}

      {tab === "grants" && (
        <TabPanel idPrefix="admin-console" tabKey="grants">
          <AdminGrantsTab
            grants={grants}
            pdus={pdus}
            teams={teams}
            outletsByPdu={outletsByPdu}
            loadingGrantOutlets={loadingGrantOutlets}
            onEnsurePduOutlets={ensurePduOutlets}
            onCreateGrant={handleCreateGrant}
            onDeleteGrant={handleDeleteGrant}
          />
        </TabPanel>
      )}

      {tab === "exports" && (
        <TabPanel idPrefix="admin-console" tabKey="exports">
          <AdminExportsTab />
        </TabPanel>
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

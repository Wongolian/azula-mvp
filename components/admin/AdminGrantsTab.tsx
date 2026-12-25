"use client";

import { startTransition, useEffect, useMemo, useState } from "react";
import { Plus, Search, ShieldCheck, Trash2, X } from "lucide-react";
import { ROLE_BADGE } from "../dashboard/types";
import { EmptyState } from "../ui/EmptyState";
import {
  FormField,
  SegmentedControl,
  SelectInput,
  TextInput,
} from "../ui/FormFields";
import { PaginationBar } from "../ui/PaginationBar";
import { Skeleton } from "../ui/Skeleton";
import { Badge, Button, Modal, ModalBody, ModalFooter, ModalHeader } from "../ui/primitives";
import type { GrantItem, OutletOption, PduItem, TeamItem } from "./types";

interface AdminGrantsTabProps {
  grants: GrantItem[];
  pdus: PduItem[];
  teams: TeamItem[];
  outletsByPdu: Record<string, OutletOption[]>;
  loadingGrantOutlets: boolean;
  onEnsurePduOutlets: (pduId: string) => void;
  onCreateGrant: (input: {
    principalType: "team" | "user";
    userSub: string | null;
    teamId: string | null;
    pduId: string;
    outletId: string | null;
    role: string;
  }) => Promise<boolean>;
  onDeleteGrant: (id: string) => Promise<void>;
}

export function AdminGrantsTab({
  grants,
  pdus,
  teams,
  outletsByPdu,
  loadingGrantOutlets,
  onEnsurePduOutlets,
  onCreateGrant,
  onDeleteGrant,
}: AdminGrantsTabProps) {
  const [filter, setFilter] = useState("");
  const [principalFilter, setPrincipalFilter] = useState<"all" | "team" | "user">("all");
  const [roleFilter, setRoleFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [modalOpen, setModalOpen] = useState(false);
  const [grantPrincipalType, setGrantPrincipalType] = useState<"team" | "user">("team");
  const [grantUserSub, setGrantUserSub] = useState("");
  const [grantTeamId, setGrantTeamId] = useState(teams[0]?.id ?? "");
  const [grantPduId, setGrantPduId] = useState(pdus[0]?.id ?? "");
  const [grantOutletId, setGrantOutletId] = useState("");
  const [grantRole, setGrantRole] = useState("outlet_power");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!grantTeamId && teams[0]?.id) {
      setGrantTeamId(teams[0].id);
    }
  }, [teams, grantTeamId]);

  useEffect(() => {
    if (!grantPduId && pdus[0]?.id) {
      setGrantPduId(pdus[0].id);
    }
  }, [pdus, grantPduId]);

  useEffect(() => {
    if (modalOpen && grantPduId) {
      onEnsurePduOutlets(grantPduId);
    }
  }, [modalOpen, grantPduId, onEnsurePduOutlets]);

  const filteredGrants = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return grants.filter((g) => {
      if (principalFilter !== "all" && g.principalType !== principalFilter) {
        return false;
      }
      if (roleFilter && g.role !== roleFilter) return false;
      if (!q) return true;
      const principalName =
        g.principalType === "team" ? (g.teamName ?? "") : (g.userSub ?? "");
      return (
        principalName.toLowerCase().includes(q) ||
        (g.pduName ?? "").toLowerCase().includes(q) ||
        (g.outletLabel ?? "").toLowerCase().includes(q) ||
        (g.outletNumber !== null && String(g.outletNumber).includes(q)) ||
        g.role.toLowerCase().includes(q)
      );
    });
  }, [grants, filter, principalFilter, roleFilter]);

  const totalPages = Math.max(Math.ceil(filteredGrants.length / pageSize), 1);
  const safePage = Math.min(page, totalPages);
  const pagedGrants = filteredGrants.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const outletsForSelectedPdu = useMemo(
    () =>
      [...(outletsByPdu[grantPduId] ?? [])].sort(
        (a, b) => a.outletNumber - b.outletNumber
      ),
    [outletsByPdu, grantPduId]
  );

  const hasActiveFilters = Boolean(
    filter.trim() || principalFilter !== "all" || roleFilter
  );

  function clearFilters() {
    setFilter("");
    setPrincipalFilter("all");
    setRoleFilter("");
    setPage(1);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const ok = await onCreateGrant({
        principalType: grantPrincipalType,
        userSub: grantPrincipalType === "user" ? grantUserSub : null,
        teamId: grantPrincipalType === "team" ? grantTeamId : null,
        pduId: grantPduId,
        outletId: grantOutletId || null,
        role: grantRole,
      });
      if (ok) {
        setGrantUserSub("");
        setGrantOutletId("");
        setModalOpen(false);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xs dark:border-zinc-800/90 dark:bg-zinc-900/90">
          {/* Integrated Toolbar */}
          <div className="flex flex-col gap-3 border-b border-zinc-200 px-4 py-3 lg:flex-row lg:items-center lg:justify-between dark:border-zinc-800/80">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                />
                <input
                  type="search"
                  aria-label="Filter access grants"
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search principal, PDU, or outlet…"
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-8 pr-8 text-sm text-zinc-950 placeholder-zinc-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500 dark:focus:bg-zinc-950"
                />
                {filter && (
                  <button
                    type="button"
                    aria-label="Clear grant search"
                    onClick={() => {
                      setFilter("");
                      setPage(1);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div
                role="group"
                aria-label="Filter grants by principal type"
                className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-zinc-950"
              >
                {(
                  [
                    { key: "all", label: "All" },
                    { key: "team", label: "Teams" },
                    { key: "user", label: "Users" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={principalFilter === opt.key}
                    onClick={() => {
                      setPrincipalFilter(opt.key);
                      setPage(1);
                    }}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      principalFilter === opt.key
                        ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-white"
                        : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <select
                aria-label="Filter grants by role"
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-800 focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
              >
                <option value="">All Roles</option>
                <option value="pdu_power">PDU Power</option>
                <option value="outlet_power">Outlet Power</option>
                <option value="viewer">Viewer</option>
              </select>
            </div>

            <Button onClick={() => setModalOpen(true)} className="shrink-0">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Assign Grant
            </Button>
          </div>

          {/* Bounded Scroll Table */}
          <div className="max-h-[calc(100vh-22rem)] min-h-[300px] overflow-auto">
            <table className="min-w-full divide-y divide-zinc-200 text-left text-sm dark:divide-zinc-800/80">
              <thead className="sticky top-0 z-10 border-b border-zinc-200 bg-zinc-50/95 text-xs font-medium text-zinc-500 backdrop-blur-xs dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:text-zinc-400">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Principal
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Target PDU
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Scope
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Role
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/60">
                {pagedGrants.length === 0 ? (
                  <tr>
                    <td colSpan={5}>
                      <EmptyState
                        icon={<ShieldCheck className="h-5 w-5" />}
                        title={
                          hasActiveFilters
                            ? "No access grants match your filters"
                            : "No access grants assigned"
                        }
                        description={
                          hasActiveFilters
                            ? "Try adjusting your search or clearing the principal and role filters."
                            : "Assign a team or user grant to delegate outlet or PDU power control."
                        }
                        action={
                          hasActiveFilters ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={clearFilters}
                            >
                              Clear Filters
                            </Button>
                          ) : (
                            <Button size="sm" onClick={() => setModalOpen(true)}>
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              Assign Grant
                            </Button>
                          )
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  pagedGrants.map((g) => (
                    <tr
                      key={g.id}
                      className="table-row-cv transition-colors hover:bg-zinc-50/80 dark:hover:bg-zinc-800/35"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Badge variant="neutral">{g.principalType}</Badge>
                          <span className="font-medium text-zinc-950 dark:text-white">
                            {g.principalType === "team" ? g.teamName : g.userSub}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-zinc-900 dark:text-zinc-200">
                        {g.pduName ?? "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-zinc-600 dark:text-zinc-400">
                        {g.outletId
                          ? `Outlet #${g.outletNumber}${g.outletLabel ? ` · ${g.outletLabel}` : ""}`
                          : "Whole PDU"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge variant={ROLE_BADGE[g.role] ?? "neutral"}>
                          {g.role}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => onDeleteGrant(g.id)}
                          aria-label={`Revoke ${g.role} grant for ${g.principalType === "team" ? g.teamName : g.userSub} on ${g.pduName ?? "PDU"}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Revoke
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <PaginationBar
          page={safePage}
          pageSize={pageSize}
          total={filteredGrants.length}
          totalPages={totalPages}
          itemLabel="grants"
          onPageChange={(next) => startTransition(() => setPage(next))}
          onPageSizeChange={(nextSize) => {
            startTransition(() => {
              setPageSize(nextSize);
              setPage(1);
            });
          }}
        />
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        disableClose={submitting}
      >
        <ModalHeader
          title="Assign Access Grant"
          description="Delegate viewer, outlet power, or full PDU power permissions."
          onClose={() => setModalOpen(false)}
          disableClose={submitting}
        />
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <ModalBody className="flex flex-col gap-4">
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
              {loadingGrantOutlets ? (
                <Skeleton className="h-10 w-full rounded-lg" />
              ) : (
                <SelectInput
                  id="grant-outlet"
                  value={grantOutletId}
                  onChange={(e) => setGrantOutletId(e.target.value)}
                >
                  <option value="">Whole PDU (All Outlets)</option>
                  {outletsForSelectedPdu.map((o) => (
                    <option key={o.id} value={o.id}>
                      Outlet #{o.outletNumber} ({o.label || "unnamed"})
                    </option>
                  ))}
                </SelectInput>
              )}
            </FormField>

            <FormField id="grant-role" label="Permission Role" required>
              <SelectInput
                id="grant-role"
                value={grantRole}
                onChange={(e) => setGrantRole(e.target.value)}
              >
                <option value="viewer">Viewer (Read-Only)</option>
                <option value="outlet_power">
                  Outlet Power (ON/OFF/Reboot &amp; Edit)
                </option>
                <option value="pdu_power">
                  PDU Power (Includes Full PDU Reboot)
                </option>
              </SelectInput>
            </FormField>
          </ModalBody>

          <ModalFooter>
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Assigning…" : "Assign Grant"}
            </Button>
          </ModalFooter>
        </form>
      </Modal>
    </>
  );
}

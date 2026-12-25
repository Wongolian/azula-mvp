"use client";

import { useMemo, useState } from "react";
import { Plus, Search, Trash2, Users, X } from "lucide-react";
import { EmptyState } from "../ui/EmptyState";
import { FormField, TextInput } from "../ui/FormFields";
import { Badge, Button, Modal, ModalBody, ModalFooter, ModalHeader } from "../ui/primitives";
import type { GrantItem, TeamItem } from "./types";

interface AdminTeamsTabProps {
  teams: TeamItem[];
  grants: GrantItem[];
  onCreateTeam: (input: {
    name: string;
    externalGroupId: string | null;
  }) => Promise<boolean>;
  onDeleteTeam: (id: string, name: string) => Promise<void>;
}

export function AdminTeamsTab({
  teams,
  grants,
  onCreateTeam,
  onDeleteTeam,
}: AdminTeamsTabProps) {
  const [filter, setFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [teamExtGroup, setTeamExtGroup] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const grantCountsByTeam = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of grants) {
      if (g.principalType === "team" && g.teamId) {
        map.set(g.teamId, (map.get(g.teamId) ?? 0) + 1);
      }
    }
    return map;
  }, [grants]);

  const filteredTeams = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return teams;
    return teams.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.externalGroupId ?? "").toLowerCase().includes(q)
    );
  }, [teams, filter]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const ok = await onCreateTeam({
        name: teamName,
        externalGroupId: teamExtGroup.trim() ? teamExtGroup.trim() : null,
      });
      if (ok) {
        setTeamName("");
        setTeamExtGroup("");
        setModalOpen(false);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xs dark:border-zinc-800/90 dark:bg-zinc-900/90">
        <div className="flex flex-col gap-3 border-b border-zinc-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800/80">
          <div className="relative w-full sm:max-w-sm">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
            />
            <input
              type="search"
              aria-label="Filter teams"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter teams by name or group ID…"
              className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-8 pr-8 text-sm text-zinc-950 placeholder-zinc-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500 dark:focus:bg-zinc-950"
            />
            {filter && (
              <button
                type="button"
                aria-label="Clear team search"
                onClick={() => setFilter("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <Button onClick={() => setModalOpen(true)} className="shrink-0">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Team
          </Button>
        </div>

        <div className="max-h-[calc(100vh-22rem)] min-h-[240px] overflow-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-left text-sm dark:divide-zinc-800/80">
            <thead className="sticky top-0 z-10 border-b border-zinc-200 bg-zinc-50/95 text-xs font-medium text-zinc-500 backdrop-blur-xs dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:text-zinc-400">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Team Name
                </th>
                <th scope="col" className="px-4 py-3">
                  External Group ID (OIDC)
                </th>
                <th scope="col" className="px-4 py-3">
                  Active Grants
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/60">
              {filteredTeams.length === 0 ? (
                <tr>
                  <td colSpan={4}>
                    <EmptyState
                      icon={<Users className="h-5 w-5" />}
                      title={
                        filter.trim()
                          ? "No teams match your search"
                          : "No teams created"
                      }
                      description={
                        filter.trim()
                          ? "Try clearing your search query."
                          : "Create a team to group operators and map OIDC groups to PDU permissions."
                      }
                      action={
                        filter.trim() ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setFilter("")}
                          >
                            Clear Filter
                          </Button>
                        ) : (
                          <Button size="sm" onClick={() => setModalOpen(true)}>
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            Add Team
                          </Button>
                        )
                      }
                    />
                  </td>
                </tr>
              ) : (
                filteredTeams.map((t) => {
                  const grantCount = grantCountsByTeam.get(t.id) ?? 0;
                  return (
                    <tr
                      key={t.id}
                      className="table-row-cv transition-colors hover:bg-zinc-50/80 dark:hover:bg-zinc-800/35"
                    >
                      <td className="px-4 py-3 font-medium text-zinc-950 dark:text-white">
                        {t.name}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-zinc-600 dark:text-zinc-300">
                        {t.externalGroupId ?? (
                          <span className="text-zinc-400 dark:text-zinc-500">
                            —
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="neutral" className="font-mono">
                          {grantCount} {grantCount === 1 ? "grant" : "grants"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => onDeleteTeam(t.id, t.name)}
                          aria-label={`Delete team ${t.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        disableClose={submitting}
      >
        <ModalHeader
          title="Add Team"
          description="Create a team for role-based PDU and outlet access grants."
          onClose={() => setModalOpen(false)}
          disableClose={submitting}
        />
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <ModalBody className="flex flex-col gap-4">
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
              {submitting ? "Creating…" : "Create Team"}
            </Button>
          </ModalFooter>
        </form>
      </Modal>
    </>
  );
}

export interface TeamItem {
  id: string;
  name: string;
  externalGroupId: string | null;
}

export interface PduItem {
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

export interface GrantItem {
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

export interface OutletOption {
  id: string;
  outletNumber: number;
  label: string;
}

export type ExportDataset = "outlets" | "pdus" | "audit";

export const EXPORT_COLUMNS: Record<
  ExportDataset,
  Array<{ id: string; label: string }>
> = {
  outlets: [
    { id: "pduName", label: "PDU Name" },
    { id: "pduHostname", label: "PDU Hostname" },
    { id: "pduLocation", label: "Location" },
    { id: "pduModel", label: "Model" },
    { id: "pduTags", label: "Tags" },
    { id: "outletNumber", label: "Outlet #" },
    { id: "label", label: "Outlet Label" },
    { id: "connectedDeviceName", label: "Connected Device" },
    { id: "connectedMac", label: "Connected MAC" },
    { id: "status", label: "Status" },
    { id: "statusUpdatedAt", label: "Status Updated" },
  ],
  pdus: [
    { id: "name", label: "PDU Name" },
    { id: "fqdn", label: "Hostname (FQDN)" },
    { id: "ip", label: "IP Address" },
    { id: "macAddress", label: "MAC Address" },
    { id: "location", label: "Location" },
    { id: "model", label: "Model" },
    { id: "vendorOidProfile", label: "OID Profile" },
    { id: "outletCount", label: "Outlet Count" },
    { id: "tags", label: "Tags" },
    { id: "isOnline", label: "Online" },
    { id: "lastPolledAt", label: "Last Polled" },
  ],
  audit: [
    { id: "createdAt", label: "Timestamp" },
    { id: "actorEmail", label: "Actor Email" },
    { id: "actorSub", label: "Actor Sub" },
    { id: "action", label: "Action" },
    { id: "pduName", label: "PDU Name" },
    { id: "outletNumber", label: "Outlet #" },
    { id: "success", label: "Success" },
    { id: "errorMessage", label: "Error Message" },
    { id: "details", label: "Details JSON" },
  ],
};

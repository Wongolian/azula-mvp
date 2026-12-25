export const DEFAULT_OUTLET_MAC_COLON = "11:22:33:44:55:66";
export const DEFAULT_OUTLET_MAC_DISPLAY = "11-22-33-44-55-66";

/**
 * Formats any valid MAC address (colon, dash, dot, or bare hex) into dash-separated
 * lowercase format (`11-22-33-44-55-66`). Returns empty string for null/empty.
 */
export function formatMacDisplay(mac: string | null | undefined): string {
  if (!mac) return "";
  const hex = mac.replace(/[:.\-\s]/g, "").toLowerCase();
  if (/^[0-9a-f]{12}$/.test(hex)) {
    return hex.match(/.{2}/g)!.join("-");
  }
  return mac.trim().replace(/:/g, "-").toLowerCase();
}

/**
 * Auto-formats MAC address input as the user types or pastes:
 * strips non-hex characters, caps at 12 hex chars, and inserts `-` every 2 chars.
 */
export function formatMacInput(raw: string): string {
  const hex = raw.replace(/[^0-9a-fA-F]/g, "").toLowerCase().slice(0, 12);
  if (hex.length === 0) return "";
  return hex.match(/.{1,2}/g)!.join("-");
}

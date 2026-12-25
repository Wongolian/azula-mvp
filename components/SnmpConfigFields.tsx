"use client";

import {
  FormField,
  PasswordInput,
  SegmentedControl,
  SelectInput,
  TextInput,
} from "./ui/FormFields";

export interface SnmpFormState {
  snmpVersion: "v2c" | "v3";
  community: string;
  securityLevel: "noAuthNoPriv" | "authNoPriv" | "authPriv";
  username: string;
  authProtocol: "MD5" | "SHA" | "SHA256" | "SHA512";
  authPassword: string;
  privProtocol: "DES" | "AES" | "AES256B" | "AES256R";
  privPassword: string;
}

export function createDefaultSnmpFormState(): SnmpFormState {
  return {
    snmpVersion: "v3",
    community: "",
    securityLevel: "authPriv",
    username: "",
    authProtocol: "SHA",
    authPassword: "",
    privProtocol: "DES",
    privPassword: "",
  };
}

export function toSnmpPayload(state: SnmpFormState) {
  if (state.snmpVersion === "v2c") {
    return {
      snmpVersion: "v2c" as const,
      community: state.community,
    };
  }
  return {
    snmpVersion: "v3" as const,
    securityLevel: state.securityLevel,
    username: state.username,
    authProtocol: state.securityLevel === "noAuthNoPriv" ? null : state.authProtocol,
    authPassword: state.securityLevel === "noAuthNoPriv" ? null : state.authPassword,
    privProtocol: state.securityLevel === "authPriv" ? state.privProtocol : null,
    privPassword: state.securityLevel === "authPriv" ? state.privPassword : null,
  };
}

interface SnmpConfigFieldsProps {
  value: SnmpFormState;
  onChange: (next: SnmpFormState) => void;
  requiredPasswords?: boolean;
}

export function SnmpConfigFields({
  value,
  onChange,
  requiredPasswords = true,
}: SnmpConfigFieldsProps) {
  const update = (patch: Partial<SnmpFormState>) => {
    onChange({ ...value, ...patch });
  };

  return (
    <div className="flex flex-col gap-3.5">
      <FormField id="snmp-version" label="SNMP Version" required>
        <SegmentedControl
          label="SNMP Version"
          value={value.snmpVersion}
          onChange={(snmpVersion) => update({ snmpVersion })}
          options={[
            { value: "v3", label: "SNMPv3 (Encrypted)" },
            { value: "v2c", label: "SNMPv2c (Community)" },
          ]}
        />
      </FormField>

      {value.snmpVersion === "v2c" ? (
        <FormField
          id="snmp-community"
          label="Community Name"
          required={requiredPasswords}
          hint="Stored encrypted with AES-256-GCM at rest."
        >
          <PasswordInput
            id="snmp-community"
            required={requiredPasswords}
            autoComplete="off"
            placeholder="Enter SNMPv2c community string"
            value={value.community}
            onChange={(e) => update({ community: e.target.value })}
          />
        </FormField>
      ) : (
        <div className="flex flex-col gap-3.5">
          {/* Row 1: Security Level + Username */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField id="snmp-sec-level" label="SNMP Security Level" required>
              <SegmentedControl
                label="SNMP Security Level"
                value={value.securityLevel}
                onChange={(securityLevel) => update({ securityLevel })}
                options={[
                  { value: "authPriv", label: "authPriv" },
                  { value: "authNoPriv", label: "authNoPriv" },
                  { value: "noAuthNoPriv", label: "noAuth" },
                ]}
              />
            </FormField>
            <FormField id="snmp-username" label="SNMP Username" required={requiredPasswords}>
              <TextInput
                id="snmp-username"
                mono
                required={requiredPasswords}
                autoComplete="off"
                placeholder="SNMPv3 username"
                value={value.username}
                onChange={(e) => update({ username: e.target.value })}
              />
            </FormField>
          </div>

          {/* Row 2: Auth Protocol + Auth Password */}
          {value.securityLevel !== "noAuthNoPriv" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField id="snmp-auth-proto" label="SNMP Auth Protocol" required>
                <SelectInput
                  id="snmp-auth-proto"
                  value={value.authProtocol}
                  onChange={(e) =>
                    update({
                      authProtocol: e.target.value as SnmpFormState["authProtocol"],
                    })
                  }
                >
                  <option value="SHA">SHA</option>
                  <option value="SHA256">SHA256</option>
                  <option value="SHA512">SHA512</option>
                  <option value="MD5">MD5</option>
                </SelectInput>
              </FormField>
              <FormField
                id="snmp-auth-pass"
                label="SNMP Password"
                required={requiredPasswords}
              >
                <PasswordInput
                  id="snmp-auth-pass"
                  required={requiredPasswords}
                  autoComplete="new-password"
                  placeholder="Auth password"
                  value={value.authPassword}
                  onChange={(e) => update({ authPassword: e.target.value })}
                />
              </FormField>
            </div>
          )}

          {/* Row 3: Privacy Protocol Type + Privacy Password */}
          {value.securityLevel === "authPriv" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField id="snmp-priv-proto" label="SNMP Privacy Protocol" required>
                <SelectInput
                  id="snmp-priv-proto"
                  value={value.privProtocol}
                  onChange={(e) =>
                    update({
                      privProtocol: e.target.value as SnmpFormState["privProtocol"],
                    })
                  }
                >
                  <option value="DES">DES</option>
                  <option value="AES">AES</option>
                  <option value="AES256B">AES256B</option>
                  <option value="AES256R">AES256R</option>
                </SelectInput>
              </FormField>
              <FormField
                id="snmp-priv-pass"
                label="SNMP Privacy Password"
                required={requiredPasswords}
              >
                <PasswordInput
                  id="snmp-priv-pass"
                  required={requiredPasswords}
                  autoComplete="new-password"
                  placeholder="Privacy password"
                  value={value.privPassword}
                  onChange={(e) => update({ privPassword: e.target.value })}
                />
              </FormField>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

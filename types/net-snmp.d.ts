declare module "net-snmp" {
  export const Version2c: number;
  export const Version3: number;

  export const SecurityLevel: {
    noAuthNoPriv: number;
    authNoPriv: number;
    authPriv: number;
  };

  export const AuthProtocols: {
    md5: number;
    sha: number;
    sha256: number;
    sha512: number;
  };

  export const PrivProtocols: {
    des: number;
    aes: number;
    aes256b: number;
    aes256r: number;
  };

  export const ObjectType: {
    Integer: number;
    OctetString: number;
    TimeTicks: number;
  };

  export interface V3User {
    name: string;
    level: number;
    authProtocol?: number;
    authKey?: string;
    privProtocol?: number;
    privKey?: string;
  }

  export interface SessionOptions {
    port?: number;
    retries?: number;
    timeout?: number;
    version?: number;
  }

  export interface Varbind {
    oid: string;
    type: number;
    value: number | string | Buffer;
  }

  export interface Session {
    get(
      oids: string[],
      callback: (error: Error | null, varbinds?: Varbind[]) => void
    ): void;
    set(
      varbinds: Varbind[],
      callback: (error: Error | null, varbinds?: Varbind[]) => void
    ): void;
    subtree(
      oid: string,
      maxRepetitions: number,
      feedCallback: (varbinds: Varbind[]) => void,
      doneCallback: (error: Error | null) => void
    ): void;
    close(): void;
  }

  export function createSession(
    target: string,
    community: string,
    options?: SessionOptions
  ): Session;

  export function createV3Session(
    target: string,
    user: V3User,
    options?: SessionOptions
  ): Session;

  export function isVarbindError(varbind: Varbind): boolean;
  export function varbindError(varbind: Varbind): string;
}

/**
 * A stand-in for the parts of Drive v3 that src/drive calls, in memory: one handler over plain requests, used by the
 * unit tests as their `fetch` and by tests-web through page.route. One Drive for each account; the access token names
 * it (`made-up:<email>`).
 */
export type DriveRequest = {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: Uint8Array | string | null;
};
export type DriveAnswer = { status: number; headers: Record<string, string>; body: Uint8Array | string };

export type FakeRevision = { id: string; modifiedTime: string; data: Uint8Array };
export type FakeFile = {
  id: string;
  account: string;
  name: string;
  mimeType: string;
  appProperties: Record<string, string>;
  parents: string[];
  trashed: boolean;
  modifiedTime: string;
  revisions: FakeRevision[];
  /** A folder shared to be read only: it says so, and nothing can be put into it or noted on it. */
  readOnly?: boolean;
  /** Nothing can be moved into it, though it does not say so. */
  refuses?: boolean;
};

export type Watch = {
  /** `who` was told the head of this file, or that there is none. */
  looked?(who: string, file: FakeFile): void;
  /** `who` downloaded this revision. */
  read?(who: string, revision: string): void;
  /** `who` put a new head on this file over `over` (undefined: the file is new). */
  wrote?(who: string, file: FakeFile, over: string | undefined): void;
};

export const tokenFor = (email: string) => `made-up:${email}`;
const ORIGIN = "https://www.googleapis.com";
const text = (body: DriveRequest["body"]) =>
  typeof body === "string" ? body : new TextDecoder().decode(body ?? new Uint8Array());

export function fakeDrive(watch: Watch = {}, now: () => number = Date.now) {
  const files = new Map<string, FakeFile>();
  const sessions = new Map<string, { account: string; id: string; create: boolean; meta: Partial<FakeFile> }>();
  let count = 0;
  let last = 0;
  /** The accounts that have no room left. */
  const full = new Set<string>();
  /** Drive's own clock, never the same twice. */
  const time = () => new Date((last = Math.max(now(), last + 1))).toISOString();
  const next = (prefix: string) => `${prefix}-${++count}`;

  const json = (value: unknown, status = 200, headers: Record<string, string> = {}): DriveAnswer => ({
    status, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(value),
  });
  const refuse = (status: number, reason: string) =>
    json({ error: { code: status, errors: [{ reason }] } }, status);
  const meta = (f: FakeFile) => ({
    id: f.id,
    name: f.name,
    headRevisionId: f.revisions.at(-1)?.id,
    modifiedTime: f.modifiedTime,
    size: String(f.revisions.at(-1)?.data.length ?? 0),
    trashed: f.trashed,
    appProperties: f.appProperties,
    mimeType: f.mimeType,
    parents: f.parents,
    capabilities: { canAddChildren: !f.readOnly },
  });
  const FOLDER = "application/vnd.google-apps.folder";
  const folder = (account: string, name: string, appProperties: Record<string, string> = {}): FakeFile => {
    const file: FakeFile = {
      id: next("folder"), account, name, mimeType: FOLDER, appProperties, parents: ["root"], trashed: false,
      modifiedTime: time(), revisions: [],
    };
    files.set(file.id, file);
    return file;
  };

  function handle(request: DriveRequest, who = ""): DriveAnswer {
    const url = new URL(request.url);
    const authorization = request.headers.authorization ?? "";
    const account = authorization.startsWith("Bearer made-up:") ? authorization.slice("Bearer made-up:".length) : "";
    if (!account) return refuse(401, "authError");
    const mine = (id: string) => {
      const file = files.get(id);
      return file?.account === account ? file : undefined;
    };
    const { method } = request;
    const upload = /^\/upload\/drive\/v3\/files(?:\/([^/]+))?$/.exec(url.pathname);
    if (upload) {
      if (method === "PUT") {
        if (full.has(account)) return refuse(403, "storageQuotaExceeded");
        const session = sessions.get(url.searchParams.get("upload_id") ?? "");
        if (!session || session.account !== account) return refuse(404, "notFound");
        sessions.delete(url.searchParams.get("upload_id")!);
        let file = mine(session.id);
        if (!file && !session.create) return refuse(404, "notFound");
        if (file && session.create) return refuse(409, "duplicate");
        file ??= {
          id: session.id, account, name: "", mimeType: "application/zip", appProperties: {}, parents: [], trashed: false,
          modifiedTime: "", revisions: [],
        };
        const over = file.revisions.at(-1)?.id;
        const at = time();
        const data = typeof request.body === "string" ? new TextEncoder().encode(request.body) : new Uint8Array(request.body!);
        Object.assign(file, session.meta, { id: session.id, modifiedTime: at });
        file.revisions.push({ id: next("rev"), modifiedTime: at, data });
        files.set(file.id, file);
        watch.wrote?.(who, file, over);
        return json(meta(file));
      }
      const metadata = JSON.parse(text(request.body)) as Partial<FakeFile>;
      const create = method === "POST";
      const id = create ? (metadata.id ?? next("file")) : decodeURIComponent(upload[1]);
      if (create && files.has(id)) return refuse(409, "duplicate");
      if (!create && !mine(id)) return refuse(404, "notFound");
      const session = next("upload");
      sessions.set(session, { account, id, create, meta: metadata });
      return { status: 200, headers: { location: `${ORIGIN}/upload/drive/v3/files?uploadType=resumable&upload_id=${session}` }, body: "" };
    }
    if (url.pathname === "/drive/v3/files/generateIds") return json({ ids: [next("file")] });
    if (url.pathname === "/drive/v3/files") {
      if (method === "POST") {
        const metadata = JSON.parse(text(request.body)) as Partial<FakeFile>;
        return json({ id: folder(account, metadata.name ?? "", metadata.appProperties).id });
      }
      const ws = /value='([^']+)'/.exec(url.searchParams.get("q") ?? "")?.[1];
      const found = [...files.values()].filter((f) => f.account === account && !f.trashed && f.appProperties.ws === ws);
      return json({ files: found.map(meta) });
    }
    const one = /^\/drive\/v3\/files\/([^/]+)(?:\/revisions(?:\/([^/]+))?)?$/.exec(url.pathname);
    const file = one && mine(decodeURIComponent(one[1]));
    if (!one || !file) return refuse(404, "notFound");
    if (one[2]) {
      const revision = file.revisions.find((r) => r.id === decodeURIComponent(one[2]));
      if (!revision) return refuse(404, "notFound");
      watch.read?.(who, revision.id);
      return { status: 200, headers: { "content-type": "application/zip" }, body: revision.data };
    }
    if (url.pathname.endsWith("/revisions"))
      return json({ revisions: file.revisions.map(({ id, modifiedTime }) => ({ id, modifiedTime })) });
    if (method === "PATCH") {
      const { appProperties, ...change } = JSON.parse(text(request.body)) as Partial<FakeFile>;
      const into = url.searchParams.get("addParents");
      const out = url.searchParams.get("removeParents")?.split(",") ?? [];
      if (file.readOnly || (into && (mine(into)?.readOnly || mine(into)?.refuses)))
        return refuse(403, "insufficientFilePermissions");
      if (into && !mine(into)) return refuse(404, "notFound");
      // As Drive does: one folder to a file, and only a folder it is in can be taken away.
      if (into && (out.some((p) => p && !file.parents.includes(p)) || file.parents.some((p) => !out.includes(p))))
        return refuse(403, "cannotAddParent");
      if (into) file.parents = [into];
      if (appProperties) {
        const merged = { ...file.appProperties, ...appProperties } as Record<string, string | null>;
        file.appProperties = Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== null)) as Record<string, string>;
      }
      Object.assign(file, { modifiedTime: time() }, change);
      return json({ id: file.id });
    }
    watch.looked?.(who, file);
    return json(meta(file));
  }

  return {
    handle,
    files,
    full,
    /** A folder the writer made, or one shared with them. */
    addFolder: (account: string, name: string) => folder(account, name),
    /** The project files of an account, those in the trash too. */
    projects: (account: string) =>
      [...files.values()].filter((f) => f.account === account && f.appProperties.ws === "project"),
    head: (file: FakeFile) => file.revisions.at(-1)!,
    trash(id: string): void {
      files.get(id)!.trashed = true;
    },
    /** As Drive does after thirty days: only each file's head is left. */
    purge(): void {
      for (const file of files.values()) file.revisions = file.revisions.slice(-1);
    },
    /** A `fetch` for the unit tests. `who` names the caller to the watch. */
    fetcher(who = ""): typeof fetch {
      return async (input, init = {}) => {
        const headers: Record<string, string> = {};
        for (const [name, value] of Object.entries((init.headers ?? {}) as Record<string, string>))
          headers[name.toLowerCase()] = value;
        const answer = handle(
          { method: init.method ?? "GET", url: String(input), headers, body: init.body as Uint8Array | string },
          who,
        );
        return new Response(answer.body === "" ? null : (answer.body as BodyInit), { status: answer.status, headers: answer.headers });
      };
    },
  };
}
export type FakeDrive = ReturnType<typeof fakeDrive>;

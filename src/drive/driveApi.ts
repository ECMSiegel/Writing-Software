/** The calls to Drive v3 that the engine makes, as plain fetch. Nothing here reads or writes this browser. */
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FIELDS = "id,name,headRevisionId,modifiedTime,size,trashed,appProperties";
/** After this a request is given up and tried again: a network can go quiet without breaking. */
const QUIET_MS = 60_000;
/** The time for a file, at 50 kB a second. */
const timeFor = (bytes: number) => QUIET_MS + Math.ceil(bytes / 50);
/** A download does not say its size before. */
const DOWNLOAD_MS = 10 * 60_000;
const FOLDER = "application/vnd.google-apps.folder";

export type DriveFile = {
  id: string;
  name: string;
  headRevisionId: string;
  modifiedTime: string;
  size?: string;
  trashed?: boolean;
  appProperties?: Record<string, string>;
};
export type Revision = { id: string; modifiedTime: string };
/**
 * A folder with the app's mark. `at`: when it was chosen; `from`: a move out of that folder is owed; `then`: what the
 * folder before it still owed itself, for the way back.
 */
export type Marked = { id: string; name: string; appProperties: { at?: string; from?: string; then?: string } };
export const FOLDER_NAME = "Writing Software";

/** `busy`: try again later. `auth`: the writer has to sign in again. `gone`: there is no such file. */
export class DriveError extends Error {
  constructor(readonly kind: "busy" | "full" | "auth" | "gone" | "other", message: string) {
    super(message);
  }
}

export const DRIVE_FULL = "Your Google Drive is full.";
const UNREACHED = "Google Drive could not be reached.";

export type Drive = ReturnType<typeof driveApi>;

/** `token(true)` asks for a new one, after Drive refused the last. */
export function driveApi(token: (fresh: boolean) => Promise<string>, fetcher: typeof fetch = (...a) => fetch(...a)) {
  async function send(url: string, init: RequestInit = {}, ms = QUIET_MS, fresh = false): Promise<Response> {
    const access = await token(fresh);
    let response: Response;
    try {
      response = await fetcher(url, {
        ...init, signal: AbortSignal.timeout(ms), headers: { ...init.headers, Authorization: `Bearer ${access}` },
      });
    } catch {
      throw new DriveError("busy", UNREACHED);
    }
    if (response.ok) return response;
    const { status } = response;
    if (status === 401) {
      if (!fresh) return send(url, init, ms, true);
      throw new DriveError("auth", "Reconnect Google Drive.");
    }
    const reason: string = (await response.json().catch(() => null))?.error?.errors?.[0]?.reason ?? "";
    if (reason === "storageQuotaExceeded") throw new DriveError("full", DRIVE_FULL);
    if (status === 404) throw new DriveError("gone", "That file is no longer in Google Drive.");
    if (status === 429 || status >= 500 || /ratelimitexceeded/i.test(reason))
      throw new DriveError("busy", "Google Drive is busy.");
    throw new DriveError("other", `Google Drive refused this (${status}).`);
  }
  /** A cut connection can also end the answer half way. */
  const json = async <T>(response: Response): Promise<T> =>
    response.json().catch(() => {
      throw new DriveError("busy", UNREACHED);
    }) as Promise<T>;

  async function all<T>(url: string, field: string): Promise<T[]> {
    const found: T[] = [];
    let page = "";
    do {
      const next: Record<string, unknown> = await json(await send(url + (page && `&pageToken=${encodeURIComponent(page)}`)));
      found.push(...((next[field] as T[] | undefined) ?? []));
      page = (next.nextPageToken as string | undefined) ?? "";
    } while (page);
    return found;
  }
  const marked = (ws: string) =>
    `q=${encodeURIComponent(`appProperties has { key='ws' and value='${ws}' } and trashed=false`)}&pageSize=1000&spaces=drive`;
  const file = (id: string) => `${API}/files/${encodeURIComponent(id)}`;
  /** The one chosen last is the folder. */
  const folders = async () =>
    (await all<Marked>(`${API}/files?${marked("folder")}&fields=nextPageToken,files(id,name,appProperties)`, "files"))
      .sort((a, b) => Number(b.appProperties?.at ?? 0) - Number(a.appProperties?.at ?? 0));

  return {
    /** The projects in Drive, but none of those in its trash. */
    list: () => all<DriveFile>(`${API}/files?${marked("project")}&fields=nextPageToken,files(${FIELDS})`, "files"),
    /** Null: there is no such file. One in the trash is answered, marked so. */
    async get(id: string): Promise<DriveFile | null> {
      try {
        return await json<DriveFile>(await send(`${file(id)}?fields=${FIELDS}`));
      } catch (e) {
        if (e instanceof DriveError && e.kind === "gone") return null;
        throw e;
      }
    },
    folders,
    /** The folder the projects are saved in; "Writing Software" is made if there is none. */
    async folder(): Promise<string> {
      const [found] = await folders();
      if (found) return found.id;
      const made = await send(`${API}/files?fields=id`, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER, appProperties: { ws: "folder" } }),
      });
      return (await json<{ id: string }>(made)).id;
    },
    /** An id to make a file under, so that an answer that is lost does not make a second file. */
    async newId(): Promise<string> {
      return (await json<{ ids: string[] }>(await send(`${API}/files/generateIds?count=1&space=drive&type=files`))).ids[0];
    },
    /** A resumable upload, sent in one piece. A try that fails starts a new session. */
    async upload(id: string, meta: object, data: Uint8Array, create: boolean): Promise<DriveFile> {
      const started = await send(`${UPLOAD}${create ? "" : `/${encodeURIComponent(id)}`}?uploadType=resumable&fields=${FIELDS}`, {
        method: create ? "POST" : "PATCH",
        headers: {
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Type": "application/zip",
          "X-Upload-Content-Length": String(data.length),
        },
        body: JSON.stringify(create ? { ...meta, id } : meta),
      });
      const session = started.headers.get("Location");
      if (!session) throw new DriveError("busy", UNREACHED);
      let done: Response;
      try {
        done = await send(session, { method: "PUT", headers: { "Content-Type": "application/zip" }, body: data as BodyInit }, timeFor(data.length));
      } catch (e) {
        // A 404 here is the session that ran out, not the file.
        if (e instanceof DriveError && e.kind === "gone") throw new DriveError("busy", UNREACHED);
        throw e;
      }
      const made = await json<DriveFile>(done);
      // Without it nothing is known of what landed: as if the answer had been lost.
      if (!made.headRevisionId) throw new DriveError("busy", UNREACHED);
      return made;
    },
    /** Each project file that is not in the trash, with the folder it is in. */
    placed: () => all<{ id: string; parents?: string[]; modifiedTime: string }>(
      `${API}/files?${marked("project")}&fields=nextPageToken,files(id,parents,modifiedTime)`, "files"),
    /** A file's or a folder's own details, read or changed; never its content. */
    async details<T>(id: string, query: string, change?: object): Promise<T> {
      return json<T>(await send(`${file(id)}?${query}`, change && {
        method: "PATCH",
        headers: { "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify(change),
      }));
    },
    /** Into the folder `to`. The file keeps its date: a move is no change of the writing. */
    async move(f: { id: string; parents?: string[]; modifiedTime: string }, to: string): Promise<void> {
      await this.details(f.id,
        `addParents=${encodeURIComponent(to)}&removeParents=${encodeURIComponent((f.parents ?? []).join(","))}&fields=id`,
        { modifiedTime: f.modifiedTime });
    },
    revisions: (id: string) =>
      all<Revision>(`${file(id)}/revisions?pageSize=1000&fields=nextPageToken,revisions(id,modifiedTime)`, "revisions"),
    async revision(id: string, revision: string): Promise<Uint8Array> {
      const response = await send(`${file(id)}/revisions/${encodeURIComponent(revision)}?alt=media`, {}, DOWNLOAD_MS);
      try {
        return new Uint8Array(await response.arrayBuffer());
      } catch {
        throw new DriveError("busy", UNREACHED);
      }
    },
    async untrash(id: string): Promise<void> {
      await send(`${file(id)}?fields=id`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify({ trashed: false }),
      });
    },
  };
}

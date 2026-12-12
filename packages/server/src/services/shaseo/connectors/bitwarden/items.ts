import { z } from "zod";
import { randomBytes, randomUUID } from "node:crypto";
export type Command = (args: string[], input?: unknown) => Promise<string>;
const id = z.string().uuid();
const name = z.string().trim().min(1).max(256);
const uri = z.string().url().max(2048);
const move = z.object({ id, folderId: id.nullable() }).strict();
export const ops = {
  status: z.object({}),
  lock: z.object({}),
  sync: z.object({}),
  search_items: z.object({ query: z.string().max(256).default("") }),
  get_item: z.object({ id }),
  list_folders: z.object({}),
  create_folder: z.object({ name }),
  generate_password: z.object({}),
  create_item: z
    .object({
      name,
      username: name.optional(),
      uri: uri.optional(),
      folderId: id.optional(),
      passwordRef: id.optional(),
    })
    .strict(),
  update_item: z
    .object({
      id,
      name: name.optional(),
      username: name.optional(),
      uri: uri.optional(),
      passwordRef: id.optional(),
    })
    .strict(),
  move_item: z
    .object({
      id,
      folderId: id.nullable().optional(),
      collectionIds: z.array(id).min(1).max(50).optional(),
    })
    .strict(),
  trash_item: z.object({ id }),
  plan_bulk_changes: z.object({ moves: z.array(move).min(2).max(50) }),
  reveal_secret: z.object({ id, field: z.enum(["password", "totp", "notes"]) }),
};
export type Operation = keyof typeof ops;
const item = z.object({
  id,
  name: z.string(),
  type: z.number(),
  folderId: z.string().nullish(),
  login: z.object({ uris: z.array(z.object({ uri: z.string().nullish() })).nullish() }).nullish(),
});
function safeOrigin(value?: string | null) {
  try {
    const url = new URL(value ?? "");
    if (["http:", "https:"].includes(url.protocol)) return url.origin;
  } catch {
    /* omit non-web login targets */
  }
  return null;
}
export function metadata(value: unknown) {
  const row = item.parse(value);
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    folderId: row.folderId ?? null,
    uris: row.login?.uris?.map((u) => safeOrigin(u.uri)).filter(Boolean) ?? [],
  };
}
const folder = z.object({ id: z.string().nullable(), name: z.string() });
async function readItem(run: Command, key: string) {
  const raw = JSON.parse(await run(["get", "item", key]));
  if (item.parse(raw).id !== key) throw new Error();
  return z
    .object({ login: z.record(z.string(), z.unknown()).nullish() })
    .passthrough()
    .parse(raw);
}
async function moveItem(run: Command, input: z.infer<typeof ops.move_item>) {
  if ((input.collectionIds === undefined) === (input.folderId === undefined)) throw new Error();
  if (input.collectionIds) {
    await run(["edit", "item-collections", input.id], input.collectionIds);
  } else {
    const raw = await readItem(run, input.id);
    await run(["edit", "item", input.id], { ...raw, folderId: input.folderId });
  }
  return { id: input.id };
}
export class Items {
  private generated?: { id: string; value: string; expires: number };
  private plan?: { id: string; moves: z.infer<typeof move>[]; expires: number };
  clear() {
    this.plan = undefined;
    this.generated = undefined;
  }
  pending() {
    if (!this.plan || this.plan.expires < Date.now()) return null;
    return {
      id: this.plan.id,
      summary: this.plan.moves.map((m) => m.id + " → " + (m.folderId ?? "No folder")).join("\n"),
    };
  }
  reject() {
    this.plan = undefined;
  }
  async approve(run: Command, token: string) {
    const plan = this.plan;
    if (!plan || this.pending()?.id !== token) throw new Error();
    this.plan = undefined;
    for (const entry of plan.moves) await moveItem(run, entry);
  }
  private async write(run: Command, value: unknown, update: boolean) {
    const fields = update ? ops.update_item.parse(value) : ops.create_item.parse(value);
    const key = "id" in fields ? fields.id : null;
    const raw = key
      ? await readItem(run, key)
      : { type: 1, login: {}, folderId: "folderId" in fields ? fields.folderId : null };
    if (raw.type !== 1) throw new Error();
    const login: Record<string, unknown> = { ...raw.login };
    if (fields.username) login.username = fields.username;
    if (fields.uri) login.uris = [{ uri: fields.uri }];
    if (fields.passwordRef) {
      if (this.generated?.id !== fields.passwordRef || this.generated.expires < Date.now())
        throw new Error();
      login.password = this.generated.value;
      this.generated = undefined;
    }
    const result = await run(key ? ["edit", "item", key] : ["create", "item"], {
      ...raw,
      ...(fields.name ? { name: fields.name } : {}),
      login,
    });
    return metadata(JSON.parse(result));
  }
  async execute(run: Command, op: Operation, value: unknown) {
    switch (op) {
      case "search_items": {
        const query = ops.search_items.parse(value).query.toLowerCase();
        return z
          .array(item)
          .parse(JSON.parse(await run(["list", "items"])))
          .map(metadata)
          .filter((m) => JSON.stringify(m).toLowerCase().includes(query))
          .slice(0, 100);
      }
      case "get_item":
        return metadata(await readItem(run, ops.get_item.parse(value).id));
      case "list_folders":
        return z.array(folder).parse(JSON.parse(await run(["list", "folders"])));
      case "create_folder":
        return folder.parse(
          JSON.parse(await run(["create", "folder"], ops.create_folder.parse(value))),
        );
      case "generate_password": {
        const ref = randomUUID();
        this.generated = {
          id: ref,
          value: randomBytes(24).toString("base64url"),
          expires: Date.now() + 300000,
        };
        return { passwordRef: ref, expiresInSeconds: 300 };
      }
      case "create_item":
      case "update_item":
        return this.write(run, value, op === "update_item");
      case "move_item":
        return moveItem(run, ops.move_item.parse(value));
      case "trash_item":
        await run(["delete", "item", ops.trash_item.parse(value).id]);
        return { trashed: true };
      case "sync":
        await run(["sync"]);
        return { synced: true };
      case "plan_bulk_changes": {
        const { moves } = ops.plan_bulk_changes.parse(value);
        if (new Set(moves.map((m) => m.id)).size !== moves.length) throw new Error();
        this.plan = { id: randomUUID(), moves, expires: Date.now() + 300000 };
        return {
          dryRun: true,
          moves,
          approval: "Review in Connectors > Bitwarden within five minutes.",
        };
      }
      default:
        throw new Error();
    }
  }
}

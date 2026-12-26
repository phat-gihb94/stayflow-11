import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";
import { dbUrl } from "./paths";

type State = { client: PrismaClient | null; swapping: boolean };
// Dùng chung một kết nối cho mọi phần của server (kể cả khi Next nạp lại module).
const g = globalThis as unknown as { __stayflowDb?: State };
const state: State = (g.__stayflowDb ??= { client: null, swapping: false });

export class DatabaseBusyError extends Error {
  constructor() {
    super("Hệ thống đang khôi phục dữ liệu. Vui lòng thử lại sau ít phút.");
  }
}

function current(): PrismaClient {
  if (state.swapping) throw new DatabaseBusyError();
  return (state.client ??= new PrismaClient({
    adapter: new PrismaBetterSqlite3({ url: dbUrl() }),
  }));
}

/** Luôn trỏ tới kết nối hiện hành, kể cả sau khi khôi phục bản sao lưu. */
export const db = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = current();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

/** Đóng kết nối, chạy `replace` để thay file database, rồi cho phép mở lại. */
export async function withDatabaseClosed(replace: () => void | Promise<void>) {
  if (state.swapping) throw new DatabaseBusyError();
  state.swapping = true;
  try {
    await state.client?.$disconnect();
    state.client = null;
    await replace();
  } finally {
    state.swapping = false;
  }
}

export async function closeDatabase() {
  await state.client?.$disconnect();
  state.client = null;
}

import mongoose, { ClientSession } from "mongoose";

/**
 * Executes a multi-document database operation inside a MongoDB transaction
 * when running on a replica set (MongoDB Atlas), with graceful standalone fallback
 * when local/test standalone mongod does not support sessions.
 */
export async function runInTransaction<T>(
  work: (session: ClientSession | undefined) => Promise<T>
): Promise<T> {
  if (
    mongoose.connection?.readyState !== 1 ||
    typeof mongoose.startSession !== "function"
  ) {
    return work(undefined);
  }

  let session: ClientSession | null = null;
  try {
    session = await mongoose.startSession();
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session ?? undefined);
    });
    return result;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    const code = err && typeof err === "object" && "code" in err ? (err as { code?: number }).code : undefined;
    if (
      code === 20 ||
      msg.includes("Transaction numbers are only allowed on a replica set") ||
      msg.includes("Sessions are not supported")
    ) {
      return work(undefined);
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
}

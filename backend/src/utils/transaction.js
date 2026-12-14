import mongoose from 'mongoose';

/**
 * Execute a callback inside a MongoDB transaction when running on a replica set/mongos.
 * Gracefully falls back to non-transactional execution on standalone local MongoDB instances.
 * @param {(session: mongoose.ClientSession | null) => Promise<T>} work
 * @returns {Promise<T>}
 */
export const runInTransaction = async (work) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err) {
    const isStandaloneError =
      err?.code === 20 ||
      err?.codeName === 'IllegalOperation' ||
      String(err?.message || '').includes('Transaction numbers are only allowed on a replica set');

    if (isStandaloneError) {
      return work(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
};

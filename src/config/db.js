const { MongoClient } = require('mongodb');

// Keep the client and connection promise on globalThis so hot reloads and
// serverless invocations reuse one MongoClient instead of reconnecting.
const cacheKey = '__equipmentRentalMongo';
const cache = globalThis[cacheKey] || {
  client: null,
  connectionPromise: null,
};
globalThis[cacheKey] = cache;

/**
 * Connect to MongoDB once and reuse the connection across requests.
 * The URI includes the database name, e.g. .../rental_db.
 */
const connectDB = async () => {
  if (cache.connectionPromise) {
    return cache.connectionPromise;
  }

  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error('MONGODB_URI is not defined. Add it to your .env file.');
  }

  if (!cache.client) {
    cache.client = new MongoClient(uri);
  }

  const client = cache.client;

  cache.connectionPromise = client
    .connect()
    .then(() => {
      const database = client.db();
      console.log(`MongoDB connected: ${database.databaseName}`);
      return database;
    })
    .catch(async (error) => {
      cache.connectionPromise = null;

      try {
        await client.close();
      } catch {
        // Ignore close errors while resetting a failed connection.
      }

      if (cache.client === client) {
        cache.client = null;
      }

      throw error;
    });

  return cache.connectionPromise;
};

const getDB = () => {
  if (!cache.client || !cache.connectionPromise) {
    throw new Error('MongoDB is not connected. Call connectDB() first.');
  }

  return cache.client.db();
};

const closeDB = async () => {
  if (cache.client) {
    await cache.client.close();
    cache.client = null;
    cache.connectionPromise = null;
  }
};

module.exports = { connectDB, getDB, closeDB };

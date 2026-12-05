const { MongoClient } = require('mongodb');

let client = null;
let connectionPromise = null;

/**
 * Connect to MongoDB once and reuse the connection across requests.
 * The URI includes the database name, e.g. .../equipment_rental
 */
const connectDB = async () => {
  if (!connectionPromise) {
    const uri = process.env.MONGODB_URI;

    if (!uri) {
      throw new Error('MONGODB_URI is not defined. Add it to your .env file.');
    }

    client = new MongoClient(uri);

    connectionPromise = client
      .connect()
      .then(() => {
        const database = client.db();
        console.log(`MongoDB connected: ${database.databaseName}`);
        return database;
      })
      .catch((error) => {
        connectionPromise = null;
        client = null;
        throw error;
      });
  }

  return connectionPromise;
};

const getDB = () => {
  if (!client || !connectionPromise) {
    throw new Error('MongoDB is not connected. Call connectDB() first.');
  }

  return client.db();
};

const closeDB = async () => {
  if (client) {
    await client.close();
    client = null;
    connectionPromise = null;
  }
};

module.exports = { connectDB, getDB, closeDB };

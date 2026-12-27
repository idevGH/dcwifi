require("dotenv").config();
const { MongoClient } = require("mongodb");

let cachedDb = null;

async function connectToDatabase() {
  if (cachedDb) return cachedDb;
  const client = new MongoClient(
    `mongodb://ernestbaahfosu_db_user:FxQwO6M4IQ5OJu2w@ac-r24q5ra-shard-00-00.jp5gtms.mongodb.net:27017,ac-r24q5ra-shard-00-01.jp5gtms.mongodb.net:27017,ac-r24q5ra-shard-00-02.jp5gtms.mongodb.net:27017/?ssl=true&replicaSet=atlas-c55c9q-shard-0&authSource=admin`,
  );
  await client.connect();
  console.log("Connected to MongoDB");
  cachedDb = client.db(`dcwifi`);
  return cachedDb;
}

module.exports = { connectToDatabase };

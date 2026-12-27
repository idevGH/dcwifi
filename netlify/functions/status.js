const { MongoClient } = require("mongodb");

let cachedDb = null;
async function connectToDatabase() {
  if (cachedDb) return cachedDb;
  const client = new MongoClient(
    `mongodb://ernestbaahfosu_db_user:FxQwO6M4IQ5OJu2w@ac-r24q5ra-shard-00-00.jp5gtms.mongodb.net:27017,ac-r24q5ra-shard-00-01.jp5gtms.mongodb.net:27017,ac-r24q5ra-shard-00-02.jp5gtms.mongodb.net:27017/?ssl=true&replicaSet=atlas-c55c9q-shard-0&authSource=admin`,
  );
  await client.connect();

  cachedDb = client.db(`dcwifi`);
  return cachedDb;
}

exports.handler = async (event) => {
  const reference = event.queryStringParameters?.reference;
  if (!reference) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: "Missing reference" }),
    };
  }

  const db = await connectToDatabase();
  const tx = await db
    .collection("transactions")
    .findOne(
      { reference },
      { projection: { _id: 0, status: 1, voucherCode: 1, name: 1 } },
    );

  if (!tx) {
    return {
      statusCode: 404,
      body: JSON.stringify({ error: "Transaction not found" }),
    };
  }

  return { statusCode: 200, body: JSON.stringify(tx) };
};

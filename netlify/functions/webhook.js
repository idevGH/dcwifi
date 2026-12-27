const crypto = require("crypto");
const { MongoClient } = require("mongodb");
const sendVoucherSms = require("./sendSms");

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
  console.log("Webhook event received:", event);
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  // 1. Verify Paystack signature
  const signature = event.headers["x-paystack-signature"];
  const paystackSecretKey = "sk_test_c3ec55e6de65f57982f4ca668f898c31ab472907";
  const hash = crypto
    .createHmac("sha512", paystackSecretKey)
    .update(event.body)
    .digest("hex");

  if (hash !== signature) {
    return { statusCode: 401, body: "Invalid signature" };
  }

  const payload = JSON.parse(event.body);
  if (payload.event !== "charge.success") {
    return { statusCode: 200, body: "Ignored" };
  }

  const reference = payload.data.reference;
  const db = await connectToDatabase();

  // 2. Find the transaction and prevent duplicate voucher assignment
  const tx = await db.collection("transactions").findOne({ reference });
  if (!tx || tx.status === "success") {
    return { statusCode: 200, body: "Already processed" };
  }

  // 3. Atomically claim one unused voucher from MongoDB
  const voucher = await db
    .collection("vouchers")
    .findOneAndUpdate(
      { planHours: tx.planHours, sold: false },
      { $set: { sold: true, reference, soldTo: tx.name, soldAt: new Date() } },
      { returnDocument: "after" },
    );

  const voucherCode = voucher?.value?.code || voucher?.code || null;

  // Adding sending SMS functionality after voucher assignment
  if (voucherCode) {
    const smsResult = await sendVoucherSms({
      phone: tx.phone,
      name: tx.name,
      voucherCode,
      planHours: tx.planHours,
    });
  }

  // 4. Update transaction record
  await db.collection("transactions").updateOne(
    { reference },
    {
      $set: {
        status: "success",
        voucherCode,
        paidAt: new Date(),
      },
    },
  );

  return { statusCode: 200, body: "OK" };
};

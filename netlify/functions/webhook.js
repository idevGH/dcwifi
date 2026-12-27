const crypto = require("crypto");
const { MongoClient } = require("mongodb");
// const sendVoucherSms = require("./sendSms");

// 1. Connect to MongoDB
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
// 2. Send SMS function
/////////////////////////////////

async function sendVoucherSms({ phone, name, voucherCode, planHours }) {
  console.log(
    "Sending SMS to:",
    phone,
    "Voucher Code:",
    voucherCode,
    name,
    planHours,
  );
  const sender = process.env.GIANTSMS_SENDER_ID || "D.C WIFI";
  const username = process.env.GIANTSMS_CLIENT_KEY || `LdaVRtuH`;
  const password = process.env.GIANTSMS_CLIENT_SECRET || `lAjprWbOnh`;

  if (!phone || !voucherCode) {
    console.warn("GiantSMS skipped: missing phone or voucher code");
    return { sent: false, reason: "missing_params" };
  }

  // Normalize Ghana phone number to 233XXXXXXXXX format
  const digits = String(phone).replace(/\D/g, "");
  const formattedPhone = digits.startsWith("0")
    ? `233${digits.slice(1)}`
    : digits.startsWith("233")
      ? digits
      : `233${digits}`;

  const msg = `Hello ${name || "Customer"}, payment confirmed! Your D.C WIFI (${planHours}h) voucher code is: ${voucherCode}. Enjoy fast internet!`;

  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };

  if (username && password) {
    const basicAuth = Buffer.from(`${username}:${password}`).toString("base64");
    headers.Authorization = `Basic ${basicAuth}`;
  }

  const response = await fetch("https://api.giantsms.com/api/v1/send", {
    method: "POST",
    headers,
    body: JSON.stringify({
      from: sender,
      to: formattedPhone,
      msg,
    }),
  });

  const data = await response.json();
  console.log("GiantSMS response:", data);

  if (!response.ok || data.status === false) {
    return { sent: false, response: data };
  }

  return { sent: true, response: data };
}

/////////////////////////////////
/// 2. Handle Paystack webhook

exports.handler = async (event) => {
  console.log("Webhook event received:", event);
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  // 1. Verify Paystack signature
  const signature = event.headers["x-paystack-signature"];
  const paystackSecretKey = "sk_test_fc251a5f546e26130792db94365557d8b3cda304";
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
  // if (voucherCode) {
  //   const smsResult = await sendVoucherSms({
  //     phone: tx.phone,
  //     name: tx.name,
  //     voucherCode,
  //     planHours: tx.planHours,
  //   });
  // }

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

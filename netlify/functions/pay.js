require("dotenv").config();
const crypto = require("crypto");

const { MongoClient } = require("mongodb");

let cachedDb = null;
async function connectToDatabase() {
  if (cachedDb) return cachedDb;
  const client = new MongoClient(
    `mongodb://ernestbaahfosu_db_user:FxQwO6M4IQ5OJu2w@ac-r24q5ra-shard-00-00.jp5gtms.mongodb.net:27017,ac-r24q5ra-shard-00-01.jp5gtms.mongodb.net:27017,ac-r24q5ra-shard-00-02.jp5gtms.mongodb.net:27017/?ssl=true&replicaSet=atlas-c55c9q-shard-0&authSource=admin`,
  );
  await client.connect();
  console.log("Connected to MongoDB 02");
  cachedDb = client.db(`dcwifi`);
  return cachedDb;
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  try {
    const { name, phone, amount, planHours } = JSON.parse(event.body);
    if (!name || !phone || !amount || !planHours) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Missing required fields" }),
      };
    }

    const reference = `DCWIFI_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const db = await connectToDatabase();

    // 1. Check if an unused voucher exists for this plan before charging
    const available = await db.collection("vouchers").findOne({
      planHours: Number(planHours),
      sold: false,
    });
    if (!available) {
      return {
        statusCode: 400,
        body: JSON.stringify({
          error: "Out of vouchers for this plan. Please try another plan.",
        }),
      };
    }

    const email = `${phone.replace(/\D/g, "")}@dcwifi.com`;

    // 2. Save pending transaction with the customer's name
    await db.collection("transactions").insertOne({
      reference,
      name: name.trim(),
      phone: phone.trim(),
      provider: "paystack_ui",
      amount: Number(amount),
      currency: "GHS",
      planHours: Number(planHours),
      status: "pending",
      voucherCode: null,
      gateway: "paystack",
      createdAt: new Date(),
    });

    alert("Transaction saved successfully");

    // 3. Initialize Paystack transaction for the official Payment UI
    const paysstackKey = `sk_test_c3ec55e6de65f57982f4ca668f898c31ab472907`;
    const paystackRes = await fetch(
      "https://api.paystack.co/transaction/initialize",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${paysstackKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email,
          amount: Number(amount), // in pesewas (e.g. 200 = GHS 2.00)
          currency: "GHS",
          reference,
          channels: ["mobile_money"], // add 'card' if you also want cards enabled
          metadata: {
            customer_name: name.trim(),
            customer_phone: phone.trim(),
            plan_hours: Number(planHours),
          },
        }),
      },
    );

    const data = await paystackRes.json();
    console.log("Paystack response:", data);
    console.log("Reference:", reference);
    if (!data.status) {
      return {
        statusCode: 400,
        body: JSON.stringify({
          error: data.message || "Could not initialize payment",
        }),
      };
    }

    return {
      statusCode: 200,
      body: JSON.stringify({
        reference,
        email,
        amount: Number(amount),
        accessCode: data.data.access_code,
        authorizationUrl: data.data.authorization_url,
      }),
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};

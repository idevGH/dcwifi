require("dotenv").config();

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

const crypto = require("crypto");
// const { connectToDatabase } = require("./db");

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  try {
    const { name, phone, provider, amount, planHours } = JSON.parse(event.body);
    if (!name || !phone || !provider || !amount || !planHours) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Missing required fields" }),
      };
    }

    const reference = `DCWIFI_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const db = await connectToDatabase();

    // Optional: check if an unused voucher exists for this plan before charging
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

    // Save pending transaction with the customer's name
    await db.collection("transactions").insertOne({
      reference,
      name: name.trim(),
      phone: phone.trim(),
      provider,
      amount: Number(amount),
      planHours: Number(planHours),
      status: "pending",
      voucherCode: null,
      createdAt: new Date(),
    });

    // Trigger Paystack Mobile Money
    const paystackSecretKey =
      "sk_test_8e5ddc6e715198f2768434be774b4f77bf882cb1"; // Replace with your actual Paystack secret key
    const paystackRes = await fetch(
      "https://api.paystack.co/transaction/initialize",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${paystackSecretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: `${phone.replace(/\D/g, "")}@dcwifi.com`,
          amount: Number(amount), // in pesewas (e.g., 500 = GHS 5.00)
          currency: "GHS",
          reference,
          mobile_money: {
            phone: phone.trim(),
            provider, // 'mtn', 'vod', or 'atl'
          },
          metadata: {
            customer_name: name.trim(),
            plan_hours: Number(planHours),
          },
        }),
      },
    );

    console.log("Paystack response status:", paystackRes);

    if (!paystackRes.ok) {
      const errorData = await paystackRes.json();
      return {
        statusCode: 400,
        body: JSON.stringify({
          error: errorData.message || "Could not initiate MoMo prompt",
        }),
      };
    }

    const data = await paystackRes.json();
    if (!data.status) {
      return {
        statusCode: 400,
        body: JSON.stringify({
          error: data.message || "Could not initiate MoMo prompt",
        }),
      };
    }

    return {
      statusCode: 200,
      body: JSON.stringify({
        reference,
        message: "Approve the Mobile Money prompt on your phone.",
      }),
    };
  } catch (err) {
    console.error("Error in pay.js:", err);
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};

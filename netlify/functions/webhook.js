const crypto = require("crypto");
const { connectToDatabase } = require("./db");

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  // 1. Verify Paystack signature
  const signature = event.headers["x-paystack-signature"];
  const hash = crypto
    .createHmac("sha512", process.env.PAYSTACK_SECRET_KEY)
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

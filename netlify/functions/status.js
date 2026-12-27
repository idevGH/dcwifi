const { connectToDatabase } = require("./db");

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

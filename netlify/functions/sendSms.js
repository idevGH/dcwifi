async function sendVoucherSms({ phone, name, voucherCode, planHours }) {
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

module.exports = { sendVoucherSms };

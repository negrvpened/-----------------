import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import nodemailer from "nodemailer";

const app = express();
app.disable("x-powered-by");
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(express.json({ limit: "20kb" }));

const allowedOrigins = (process.env.ALLOWED_ORIGIN || "")
  .split(",").map((value) => value.trim()).filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS, GET");
  }
  if (req.method === "OPTIONS") return res.sendStatus(origin && !allowedOrigins.includes(origin) ? 403 : 204);
  if (origin && allowedOrigins.length && !allowedOrigins.includes(origin)) {
    return res.status(403).json({ error: "Origin is not allowed" });
  }
  next();
});

const requestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Слишком много заявок. Попробуйте позже." }
});

app.get("/health", (_req, res) => res.json({ ok: true, service: "blik-requests" }));

// MAX sends chat events here. Keep the webhook secret in Render Environment.
app.post("/webhook", (req, res) => {
  const expected = process.env.MAX_WEBHOOK_SECRET;
  const received = req.get("X-Max-Bot-Api-Secret");
  if (!expected || received !== expected) {
    return res.sendStatus(401);
  }
  const update = req.body || {};
  const message = update.message || {};
  const recipient = message.recipient || {};

  console.log("MAX_UPDATE", JSON.stringify({
    update_type: update.update_type,
    chat_id: recipient.chat_id || update.chat_id || null,
    chat_type: recipient.chat_type || null,
    timestamp: update.timestamp
  }));
  return res.sendStatus(200);
});

app.post("/api/requests", requestLimiter, async (req, res) => {
  const { name, phone, service, address, comment = "" } = req.body || {};
  const clean = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";
  const data = {
    name: clean(name, 100),
    phone: clean(phone, 40),
    service: clean(service, 120),
    address: clean(address, 250),
    comment: clean(comment, 1500)
  };

  if (!data.name || !data.phone || !data.address || !data.service) {
    return res.status(400).json({ error: "Заполните имя, телефон, услугу и адрес." });
  }
  if (!/[0-9+()\\-\\s]{6,40}/.test(data.phone)) {
    return res.status(400).json({ error: "Проверьте номер телефона." });
  }

  const lines = [
    "Новая заявка с сайта «Блик»",
    "",
    "Имя: " + data.name,
    "Телефон: " + data.phone,
    "Услуга: " + data.service,
    "Адрес: " + data.address,
    "Комментарий: " + (data.comment || "не указан")
  ];
  const message = lines.join("\n");
  const jobs = [];

  if (process.env.MAX_BOT_TOKEN && process.env.MAX_CHAT_ID) {
    jobs.push((async () => {
      const response = await fetch("https://platform-api2.max.ru/messages?chat_id=" +
        encodeURIComponent(process.env.MAX_CHAT_ID), {
        method: "POST",
        headers: {
          "Authorization": process.env.MAX_BOT_TOKEN,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ text: message }),
        signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error("MAX API " + response.status + ": " + detail.slice(0, 300));
      }
    })());
  }

  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS &&
      process.env.REQUEST_EMAIL_TO) {
    jobs.push((async () => {
      const port = Number(process.env.SMTP_PORT || 465);
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: process.env.SMTP_SECURE !== "false",
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      });
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: process.env.REQUEST_EMAIL_TO,
        subject: "Новая заявка с сайта «Блик»",
        text: message
      });
    })());
  }

  if (!jobs.length) {
    return res.status(503).json({ error: "Каналы отправки ещё не настроены." });
  }

  const results = await Promise.allSettled(jobs);
  const succeeded = results.filter((item) => item.status === "fulfilled").length;
  if (succeeded === 0) {
    console.error("All notification channels failed:", results.map((item) =>
      item.status === "rejected" ? String(item.reason) : "ok"));
    return res.status(502).json({ error: "Не удалось отправить заявку. Попробуйте позже." });
  }

  if (succeeded !== jobs.length) {
    console.error("Partial notification failure:", results.map((item) =>
      item.status === "rejected" ? String(item.reason) : "ok"));
  }
  return res.status(200).json({ ok: true, delivered: succeeded, channels: jobs.length });
});

const port = Number(process.env.PORT || 10000);
app.listen(port, "0.0.0.0", () => {
  console.log("Blik requests server listening on port " + port);
  registerMaxWebhook();
});

async function registerMaxWebhook() {
  const token = process.env.MAX_BOT_TOKEN;
  const secret = process.env.MAX_WEBHOOK_SECRET;
  if (!token || !secret) {
    console.log("MAX webhook registration skipped: MAX_BOT_TOKEN or MAX_WEBHOOK_SECRET is missing");
    return;
  }
  try {
    const response = await fetch("https://platform-api2.max.ru/subscriptions", {
      method: "POST",
      headers: {
        "Authorization": token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        url: "https://blik-requests-api.onrender.com/webhook",
        update_types: ["message_created", "bot_added"],
        secret
      }),
      signal: AbortSignal.timeout(15000)
    });
    const result = await response.text();
    console.log("MAX webhook registration:", response.status, result.slice(0, 500));
  } catch (error) {
    console.error("MAX webhook registration failed:", String(error), "cause:", error?.cause?.code || "", error?.cause?.message || "");
  }
}

import express from "express";
import dotenv from "dotenv";

dotenv.config();
const app = express();
app.use(express.json({ limit: "30kb" }));
app.use(express.static("public"));

const PORT = process.env.PORT || 3000;

async function askGemini(message) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("Falta configurar GEMINI_API_KEY en el archivo .env");
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: message }] }]
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || `Gemini devolvió HTTP ${response.status}`);
  return data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "Gemini no devolvió texto.";
}

async function askOpenAI(message) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("ChatGPT API aún no está configurada. Hace falta una clave API de OpenAI.");
  const model = process.env.OPENAI_MODEL || "gpt-4.1-mini";
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${key}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ model, input: message })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || `OpenAI devolvió HTTP ${response.status}`);
  const output = (data.output || [])
    .filter(item => item.type === "message")
    .flatMap(item => item.content || [])
    .filter(item => item.type === "output_text")
    .map(item => item.text)
    .join("\n");
  return output || "ChatGPT no devolvió texto.";
}

app.post("/api/chat", async (req, res) => {
  const message = String(req.body?.message || "").trim();
  if (!message) return res.status(400).json({ error: "Escribe un mensaje." });
  if (message.length > 3000) return res.status(400).json({ error: "Máximo 3000 caracteres." });

  const results = await Promise.allSettled([
    askGemini(message),
    askOpenAI(message)
  ]);

  res.json({
    replies: [
      results[0].status === "fulfilled"
        ? { name: "Gemini", status: "ok", text: results[0].value }
        : { name: "Gemini", status: "error", text: results[0].reason.message },
      results[1].status === "fulfilled"
        ? { name: "ChatGPT (API de OpenAI)", status: "ok", text: results[1].value }
        : { name: "ChatGPT (API de OpenAI)", status: "error", text: results[1].reason.message }
    ]
  });
});

app.get("/api/status", (_req, res) => {
  res.json({
    gemini: Boolean(process.env.GEMINI_API_KEY),
    openai: Boolean(process.env.OPENAI_API_KEY)
  });
});

app.listen(PORT, () => {
  console.log(`IA Grupo Real disponible en http://localhost:${PORT}`);
});
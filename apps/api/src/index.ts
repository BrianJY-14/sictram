import "dotenv/config";
import express from "express";
import { z } from "zod";

const app = express();
const port = z.coerce.number().int().min(1).max(65535).default(4000).parse(process.env.PORT);

app.disable("x-powered-by");
app.get("/api/v1/salud", (_request, response) => {
  response.json({ servicio: "SICTRAM", estado: "disponible" });
});

app.listen(port, () => {
  console.log(`API de SICTRAM disponible en el puerto ${port}`);
});

import fs from "fs";
import * as dotenv from "dotenv";
import { DefaultAzureCredential } from "@azure/identity";
import { SecretClient } from "@azure/keyvault-secrets";

// Reliable Kubernetes detection
const runningInKubernetes = fs.existsSync(
  "/var/run/secrets/kubernetes.io/serviceaccount/token"
);

console.log("🔑 runningInKubernetes:", runningInKubernetes);
console.log("NODE_ENV:", process.env.NODE_ENV);

// -------------------- LOCAL MODE --------------------
if (!runningInKubernetes) {
  const ENV_PATH = process.env.NODE_ENV
    ? `./config/.env.${process.env.NODE_ENV}`
    : "./config/.env.local";

  if (fs.existsSync(ENV_PATH)) {
    dotenv.config({ path: ENV_PATH });
    console.log(`🔒 Loaded env from ${ENV_PATH}`);
  } else {
    console.warn(`⚠️ Env file not found at ${ENV_PATH}`);
  }
}

// -------------------- AKS MODE --------------------
else {
  console.log("🔑 Running inside AKS — loading secrets from Azure Key Vault...");

  const keyVaultUrl = process.env.KEYVAULT_URI;
  if (!keyVaultUrl) {
    console.error("❌ KEYVAULT_URI not provided in Deployment.");
    process.exit(1);
  }

  const credential = new DefaultAzureCredential({
    managedIdentityClientId: process.env.AZURE_CLIENT_ID,
  });

  const client = new SecretClient(keyVaultUrl, credential);

  const SECRET_NAMES = [
    "MONGO-URI",
    "DB-NAME",
    "ACS-CONNECTION-STRING",
    "PORT",
    "HOST",
    "CORS-ORIGIN",
    "EMAIL-SENDER",
    "EMAIL-VERIFY-TTL-MINUTES",
    "CODE-TTL-MINUTES",
    "ELASTICSEARCH-HOST",
    "ELASTICSEARCH-USERNAME",
    "ELASTICSEARCH-PASSWORD",
    "SENDBIRD-APP-ID",
    "SENDBIRD-API-TOKEN",
    "JWT-SECRET",
  ];

  for (const name of SECRET_NAMES) {
    try {
      const secret = await client.getSecret(name); // IMPORTANT: use exact casing!
      const envKey = name.replace(/-/g, "_").toUpperCase();
      process.env[envKey] = secret.value;
      console.log(`🔒 Loaded secret: ${name} → ${envKey}`);
    } catch (err) {
      console.warn(`⚠️ Failed to load secret '${name}':`, err.message);
    }
  }
}

console.log("🌿 Running from branch/environment::", process.env.NODE_ENV);
// Show some critical envs so we know they're loaded
console.log("📩 EMAIL DEBUG:", {
  ACS_CONNECTION_STRING: process.env.ACS_CONNECTION_STRING,
  EMAIL_SENDER: process.env.EMAIL_SENDER,
});

// Show some critical envs so we know they're loaded
console.log("📩 AZURE DEBUG:", {
  AZURE_STORAGE_CONNECTION_STRING: process.env.AZURE_STORAGE_CONNECTION_STRING,
  AZURE_CONTAINER_NAME: process.env.AZURE_CONTAINER_NAME,
});

// -------------------- IMPORTS --------------------
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import morgan from "morgan";
import mongoose from "mongoose";
import swaggerUi from "swagger-ui-express";
import swaggerjsonFile from "./docs/swagger.json" with { type: "json" };

// -------------------- ELASTICSEARCH CLIENT --------------------
import { getEsClient, getEsIndexName, initElasticsearch } from "./config/elasticsearch.js";
export { getEsClient, getEsIndexName };

// -------------------- ROUTES --------------------
import issuerRoutes from "./routes/issuerRoutes.js";
import allocatorRoutes from "./routes/allocatorRoutes.js";
import portfolioRoutes from "./routes/portfolioRoutes.js";
import homeRoutes from "./routes/homeRoutes.js";
import sendbirdRoutes from "./routes/sendbirdRoutes.js";
import matchingRoutes from "./routes/matchingRoutes.js";
import dealsRoutes from "./routes/dealRoutes.js"; 
import blockchain from "./routes/blockchain.js";
import bulkUploadRoutes from './routes/bulkUploadRoutes.js';
import offeringRoutes from './routes/offeringRoutes.js';
import v1AuthRoutes from "./v1/routes/auth.js";
import userRoutes from "./routes/userRoutes.js";

import * as profileRoutesModule from "./routes/profileRoutes.js";
const profileRoutes =
  profileRoutesModule.default ?? profileRoutesModule.router;
if (!profileRoutes) {
  throw new Error(
    "routes/profileRoutes.js must export default or a named `router`"
  );
}

const NODE_ENV = process.env.NODE_ENV || "local";
const PORT = Number(process.env.PORT) || 5000;
const HOST = "0.0.0.0";

const app = express();

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// -------------------- CORS CONFIGURATION --------------------
const allowedOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map(o => o.trim().replace(/\/$/, "").toLowerCase()) // normalize
  .filter(Boolean);

console.log("🌐 Allowed Origins:", allowedOrigins);
app.use((req, res, next) => {
  console.log("📡  Pre-CORS request:", req.method, req.path, "Origin:", req.headers.origin);
  next();
});

app.use(
  cors({
    origin: function (origin, callback) {
      const normalized = (origin || "").trim().replace(/\/$/, "").toLowerCase();
      console.log("CORS raw origin:", origin);
      console.log("CORS normalized:", normalized);
      console.log("Allowed list:", allowedOrigins);
      if (!origin) return callback(null, true); // allow curl / internal
      console.log("CORS check for origin:", normalized);
      if (allowedOrigins.includes(normalized)) {
        console.log(`✅ CORS allowed for origin: ${normalized}`);
        callback(null, true);
      } else {
        console.warn(`🚫 CORS blocked for origin: ${normalized}`);
        console.warn(`Allowed origins: ${JSON.stringify(allowedOrigins)}`);
        callback(new Error(`Not allowed by CORS`));
      }
    },
    credentials: true,
    methods: "GET,PUT,POST,PATCH,DELETE,OPTIONS",
    allowedHeaders: ["Content-Type", "Authorization", "Cache-Control", "Pragma"],
  })
);

app.use(cookieParser());
app.use(morgan("dev"));

// -------------------- INITIALIZE ELASTICSEARCH --------------------
// Check ES connection on startup (non-blocking)
initElasticsearch().then(health => {
  if (health.connected) {
    console.log(`✅ Elasticsearch ready: ${health.cluster_name}`);
  }
});

// -------------------- HEALTH CHECK --------------------
app.get(["/", "/health"], async (_req, res) => {
  let elasticsearchStatus = "disconnected";
  try {
    const health = await getEsClient().cluster.health();
    elasticsearchStatus = health.status;
  } catch (_err) {
    elasticsearchStatus = "disconnected";
  }

  res.status(200).json({
    ok: true,
    env: NODE_ENV,
    message: "Server is healthy and running! 🚀",
    services: {
      mongodb:
        mongoose.connection.readyState === 1
          ? "connected"
          : "disconnected",
      elasticsearch: elasticsearchStatus,
    },
  });
});

// -------------------- API DOCS --------------------
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerjsonFile));

// -------------------- ROUTES --------------------
app.use("/api/auth", v1AuthRoutes);
app.use("/api/profiles", profileRoutes);
app.use("/api/deals", dealsRoutes);
app.use("/api/offerings", offeringRoutes);
app.use("/api/portfolios", portfolioRoutes);

// 🏢 Issuer dashboard endpoints
app.use("/api/issuer", issuerRoutes);

// 💼 Allocator dashboard endpoints
app.use("/api/allocator", allocatorRoutes);

app.use("/api/home", homeRoutes);
app.use("/api/sendbird", sendbirdRoutes);
app.use("/api/matching", matchingRoutes);

// 🔗 Blockchain / Tokenization
app.use("/api/blockchain", blockchain);

// For uploading datasets to our mongo tables
app.use("/api/bulkUploader", bulkUploadRoutes);

app.use("/api/users",userRoutes);

app.use(cors());
// -------------------- START SERVER FIRST --------------------
// We start listening before Mongo finishes so /health works even if DB is down.
app.listen(PORT, HOST, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
  console.log(`   ENV: ${NODE_ENV}`);
});

// -------------------- MONGODB CONNECTION --------------------
const mongoUri = process.env.MONGO_URI;
const dbName = process.env.DB_NAME;

if (!mongoUri) {
  console.error("❌ MONGO_URI is not set. Check your .env file.");
} else if (!dbName) {
  console.error("❌ DB_NAME is not set. Check your .env file.");
} else {
  mongoose
    .connect(mongoUri, { dbName })
    .then(() => {
      console.log("✅ MongoDB connected");
    })
    .catch((err) => {
      console.error(
        "❌ MongoDB connection error:",
        err?.message || err
      );
    });
}

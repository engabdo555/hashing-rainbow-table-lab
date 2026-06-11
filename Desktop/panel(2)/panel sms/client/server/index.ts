import "dotenv/config";
import express, { type Request, Response, NextFunction } from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import { db } from "./db";
import { storage } from "./storage";
import { messages, messageOwnership, withdrawRequests, auditLogs, apiConnections, platformInfo, users, httpIncomingProviders, systemFlags } from "@shared/schema";
import { sql, eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import crypto from "crypto";
import path from "path";
import { spawnSync } from "child_process";

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
    requestId: string;
  }
}

declare module "express-session" {
  interface SessionData {
    userId: string;
    userRole: string;
  }
}

const app = express();
app.set("trust proxy", 1);
app.set("etag", false);
const httpServer = createServer(app);

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.get("/mgs_migration.sql", (_req, res) => {
  const filePath = path.join(process.cwd(), "public", "mgs_migration.sql");
  res.setHeader("Content-Disposition", "attachment; filename=mgs_migration.sql");
  res.setHeader("Content-Type", "application/sql");
  res.sendFile(filePath);
});

app.get("/migration_part1_tables.sql", (_req, res) => {
  const filePath = path.join(process.cwd(), "public", "migration_part1_tables.sql");
  res.setHeader("Content-Disposition", "attachment; filename=migration_part1_tables.sql");
  res.setHeader("Content-Type", "application/sql");
  res.sendFile(filePath);
});

app.get("/migration_part2_data.sql", (_req, res) => {
  const filePath = path.join(process.cwd(), "public", "migration_part2_data.sql");
  res.setHeader("Content-Disposition", "attachment; filename=migration_part2_data.sql");
  res.setHeader("Content-Type", "application/sql");
  res.sendFile(filePath);
});

app.get("/migration_part3_constraints.sql", (_req, res) => {
  const filePath = path.join(process.cwd(), "public", "migration_part3_constraints.sql");
  res.setHeader("Content-Disposition", "attachment; filename=migration_part3_constraints.sql");
  res.setHeader("Content-Type", "application/sql");
  res.sendFile(filePath);
});

let appReady = false;
app.get("/", (req, res, next) => {
  if (!appReady) {
    return res.status(200).send("Starting...");
  }
  next();
});



// Request ID — attached early so every handler/log can reference it
app.use((req, _res, next) => {
  req.requestId = crypto.randomUUID();
  next();
});

// ── /incoming: raw body reader — runs BEFORE global parsers ───────────────
// Some IPRN providers send no Content-Type or text/plain. We intercept the
// raw stream, parse manually (JSON → URL-encoded → leave as-is), then hand off.
app.use("/incoming", (req: any, _res: any, next: any) => {
  // If body was already parsed by a previous middleware, skip
  if (req.body) return next();
  let raw = "";
  req.on("data", (chunk: Buffer) => { raw += chunk.toString("utf8"); });
  req.on("end", () => {
    if (!raw.trim()) return next();
    // 1. Try JSON
    try {
      req.body = JSON.parse(raw);
      return next();
    } catch {}
    // 2. Try URL-encoded (key=val&key2=val2)
    try {
      const params = new URLSearchParams(raw);
      const obj: Record<string, string> = {};
      params.forEach((v: string, k: string) => { obj[k] = v; });
      if (Object.keys(obj).length > 0) {
        req.body = obj;
        return next();
      }
    } catch {}
    // 3. Fallback: store raw text so handler can inspect it
    req.body = { _raw: raw };
    next();
  });
  req.on("error", () => next());
});

app.use(
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);
app.use(express.urlencoded({ extended: true }));

app.use("/uploads", express.static(path.join(process.cwd(), "uploads")));
app.use("/images", express.static(path.join(process.cwd(), "client", "public", "images")));

// Disable caching on API responses
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});

// Session
const PgSession = connectPgSimple(session);
const sessionSecret = process.env.SESSION_SECRET
  || (process.env.NODE_ENV === "production"
    ? (() => { throw new Error("SESSION_SECRET is required in production"); })()
    : crypto.randomBytes(32).toString("hex"));

const pgSessionStore = new PgSession({
  conObject: {
    connectionString: process.env.DATABASE_URL || process.env.SUPABASE_URL,
    ssl: { rejectUnauthorized: false },
  },
  createTableIfMissing: true,
  errorLog: (err: Error) => {
    console.error("[session-store] Error:", err.message);
  },
});

pgSessionStore.on("error", (err: Error) => {
  console.error("[session-store] Store error:", err.message);
});

app.use(
  session({
    store: pgSessionStore,
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    proxy: true,
    cookie: {
      secure: "auto",
      httpOnly: true,
      maxAge: parseInt(process.env.SESSION_MAX_AGE_DAYS || "7", 10) * 86_400_000,
      sameSite: "lax",
    },
  })
);

// Rate limiting on auth endpoints
const rateLimitWindowMs = parseInt(process.env.RATE_LIMIT_WINDOW_MS || "900000", 10);
const authLimiter = rateLimit({
  windowMs: rateLimitWindowMs,
  max: parseInt(process.env.RATE_LIMIT_MAX || "20", 10),
  message: { message: `Too many attempts, try again in ${Math.round(rateLimitWindowMs / 60000)} min` },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);

// Structured logger
export function log(message: string, source = "express") {
  const ts = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
  console.log(`${ts} [${source}] ${message}`);
}

// Request logging
const SENSITIVE_PATHS = [
  "/api/auth", "/api/admin/users", "/api/admin/system-accounts",
  "/api/credit-requests", "/api/telegram-bot-config",
  "/api/payment-methods", "/api/support", "/api/admin/support", "/api/clients",
];

app.use((req, res, next) => {
  const start = Date.now();
  const reqPath = req.path;
  let capturedBody: Record<string, any> | undefined;

  const origJson = res.json;
  res.json = function (body, ...args) {
    capturedBody = body;
    return origJson.apply(res, [body, ...args]);
  };

  res.on("finish", () => {
    if (!reqPath.startsWith("/api")) return;

    const ms = Date.now() - start;
    let line = `${req.requestId?.slice(0, 8)} ${req.method} ${reqPath} ${res.statusCode} ${ms}ms`;

    const isSensitive = SENSITIVE_PATHS.some(p => reqPath.startsWith(p));
    if (capturedBody && !isSensitive && process.env.NODE_ENV !== "production") {
      const json = JSON.stringify(capturedBody);
      line += ` :: ${json.length > 200 ? json.slice(0, 200) + "…" : json}`;
    }

    log(line);
  });

  next();
});

// Auto-sync database schema on startup so fresh deployments work without manual intervention
try {
  console.log("[db-sync] Running schema sync...");
  const result = spawnSync("npx", ["drizzle-kit", "push", "--force"], {
    env: { ...process.env },
    encoding: "utf8",
    timeout: 60000,
  });
  if (result.status === 0) {
    console.log("[db-sync] Schema sync complete");
  } else {
    console.warn("[db-sync] Schema sync exited with code", result.status, result.stderr?.slice(0, 300));
  }
} catch (syncErr: any) {
  console.warn("[db-sync] Schema sync skipped:", syncErr.message);
}

const port = parseInt(process.env.PORT || "5000", 10);
httpServer.listen({ port, host: "0.0.0.0", reusePort: true }, () => {
  log(`serving on port ${port} (accepting health checks)`);

  (async () => {
    try {
      await registerRoutes(httpServer, app);

      app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
        if (res.headersSent) return next(err);

        const status = err.status || err.statusCode || 500;
        console.error(`[error] ${err.message}`, err.stack);
        res.status(status).json({ message: err.message || "Internal Server Error" });
      });

      if (process.env.NODE_ENV === "production") {
        serveStatic(app);
      } else {
        try {
          const { setupVite } = await import("./vite");
          await setupVite(httpServer, app);
        } catch (viteErr: any) {
          if (viteErr.message?.includes("not available in production")) {
            serveStatic(app);
          } else {
            throw viteErr;
          }
        }
      }

      appReady = true;
      log(`application fully ready`);

      // Sync all agent balances from CDR data on every startup
      // This guarantees balance = sum(agentPayout from message_ownership) even after fresh deployments
      storage.recalculateAgentBalances()
        .then(() => log("[balance-sync] Agent balances recalculated from CDR data"))
        .catch((err: Error) => console.error("[balance-sync] Failed:", err.message));

      const { initAutoFetchService } = await import("./api-auto-fetch");
      initAutoFetchService();

      // Seed default accounts if they don't exist
      try {
        const adminCheck = await db.select().from(users).where(sql`LOWER(${users.username}) = 'admin'`);
        if (adminCheck.length === 0) {
          const adminHash = await bcrypt.hash("Admin@123", 10);
          await db.insert(users).values({
            username: "admin",
            password: adminHash,
            firstName: "Admin",
            secondName: "User",
            email: "admin@expresssms.com",
            role: "admin",
            isActive: true,
            uniqueCode: "ADMIN001",
            uniqueCodeGeneratedAt: new Date(),
          });
          console.log("[seed] Admin account created");
        } else {
          console.log("[seed] Admin account already exists, skipping");
        }

        const testerCheck = await db.select().from(users).where(sql`LOWER(${users.username}) = 'tester'`);
        if (testerCheck.length === 0) {
          const testerHash = await bcrypt.hash("Tester@123", 10);
          await db.insert(users).values({
            username: "tester",
            password: testerHash,
            firstName: "Tester",
            secondName: "Account",
            email: "tester@expresssms.com",
            role: "tester",
            isActive: true,
            uniqueCode: "TESTER001",
            uniqueCodeGeneratedAt: new Date(),
          });
          console.log("[seed] Tester account created");
        } else {
          console.log("[seed] Tester account already exists, skipping");
        }

        // Fix flysms provider IP whitelist — always ensure correct sending IPs are allowed
        const FLYSMS_IPS = "197.192.196.96,156.203.170.71,197.192.192.182";
        const flysmsProviders = await db.select().from(httpIncomingProviders)
          .where(sql`LOWER(${httpIncomingProviders.name}) = 'flysms'`);
        for (const provider of flysmsProviders) {
          const currentIps = (provider.ipAddresses || "").trim();
          const currentSet = new Set(currentIps.split(/[,\n;]/).map(s => s.trim()).filter(Boolean));
          const requiredIps = FLYSMS_IPS.split(",");
          const allPresent = requiredIps.every(ip => currentSet.has(ip));
          if (!allPresent) {
            const merged = Array.from(new Set([...requiredIps, ...currentSet])).filter(ip => !ip.startsWith("http")).join(",");
            await db.update(httpIncomingProviders)
              .set({ ipAddresses: merged })
              .where(eq(httpIncomingProviders.id, provider.id));
            console.log(`[seed] flysms provider IPs updated to: ${merged}`);
          } else {
            console.log("[seed] flysms provider IPs already correct, skipping");
          }
        }
      } catch (seedErr) {
        console.error("[seed] Failed to seed accounts:", seedErr);
      }

      setTimeout(async () => {
        try {
          // Ensure the system_flags table exists (drizzle-kit may not have created it yet on first run)
          await db.execute(sql`
            CREATE TABLE IF NOT EXISTS system_flags (
              key TEXT PRIMARY KEY,
              done_at TIMESTAMP DEFAULT NOW()
            )
          `);
          const existing = await db.select().from(systemFlags).where(eq(systemFlags.key, 'stats_reset_v2')).limit(1);
          if (existing.length === 0) {
            await db.delete(messageOwnership);
            await db.delete(messages);
            await db.delete(withdrawRequests);
            await db.delete(auditLogs);
            await db.delete(apiConnections);
            await db.insert(systemFlags).values({ key: 'stats_reset_v2' }).onConflictDoNothing();
            console.log(`[cleanup] One-time reset v2 complete: all data and API connections deleted`);
          } else {
            console.log(`[cleanup] Already reset v2, skipping`);
          }
        } catch (err) {
          console.error("[cleanup] Reset failed:", err);
        }
      }, 5000);
    } catch (err: any) {
      console.error("=".repeat(60));
      console.error("STARTUP ERROR:", err.message);
      if (err.routine === "aclcheck_error") {
        console.error("");
        console.error("Database permission error detected.");
        console.error("Run this SQL on your database to fix:");
        console.error("");
        console.error("  GRANT ALL PRIVILEGES ON DATABASE yourdb TO youruser;");
        console.error("  GRANT ALL ON SCHEMA public TO youruser;");
        console.error("");
        console.error("Or create the session table manually:");
        console.error("");
        console.error('  CREATE TABLE IF NOT EXISTS "session" (');
        console.error('    "sid" varchar NOT NULL PRIMARY KEY,');
        console.error("    \"sess\" json NOT NULL,");
        console.error('    "expire" timestamp(6) NOT NULL');
        console.error("  );");
        console.error('  CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");');
      }
      console.error("=".repeat(60));
      process.exit(1);
    }
  })();
});


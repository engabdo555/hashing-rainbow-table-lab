import type { Request, Response, NextFunction } from "express";
import { storage } from "../storage";
import { db } from "../db";
import { users } from "@shared/schema";
import { eq } from "drizzle-orm";

declare global {
  namespace Express {
    interface Request {
      tokenUser?: typeof users.$inferSelect;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.session?.userId) {
    return res.status(401).json({ message: "Authentication required" });
  }
  next();
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.session?.userId) {
    return res.status(401).json({ message: "Authentication required" });
  }
  const user = await storage.getUser(req.session.userId);
  if (!user) {
    return res.status(401).json({ message: "Authentication required" });
  }
  if (user.role !== "admin" && user.role !== "tester") {
    return res.status(403).json({ message: "Admin access required" });
  }
  if (req.session.userRole !== user.role) {
    req.session.userRole = user.role;
  }
  next();
}

export async function requireAdminOrSubAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.session?.userId) {
    return res.status(401).json({ message: "Authentication required" });
  }
  const user = await storage.getUser(req.session.userId);
  if (!user) {
    return res.status(401).json({ message: "Authentication required" });
  }
  if (user.role !== "admin" && user.role !== "tester" && user.role !== "sub_admin") {
    return res.status(403).json({ message: "Admin access required" });
  }
  next();
}

export async function requireAuthOrApiToken(req: Request, res: Response, next: NextFunction) {
  // Try API token auth first — attach user to req.tokenUser WITHOUT touching session
  const apiToken = req.headers["x-api-token"] as string;
  if (apiToken) {
    const [user] = await db.select().from(users).where(eq(users.uniqueCode, apiToken));
    if (user) {
      req.tokenUser = user;
      return next();
    }
    // Token provided but invalid — reject immediately, don't fall through to session
    return res.status(401).json({ message: "Invalid API token" });
  }

  // Fall back to session auth
  if (req.session?.userId) {
    return next();
  }

  return res.status(401).json({ message: "Authentication required" });
}

export function getEffectiveAdminId(user: any): string {
  if (user.role === "sub_admin" && user.createdBy) {
    return user.createdBy;
  }
  return user.id;
}

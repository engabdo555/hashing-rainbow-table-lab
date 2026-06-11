import { Router } from "express";
import { z } from "zod";
import { storage } from "../storage";
import { requireAuth, requireAdminOrSubAdmin } from "../middleware/auth";
import { insertAgentNumberRequestSchema } from "@shared/schema";

export function registerAgentRoutes(router: Router) {
  router.get("/admin/agent-requests", requireAdminOrSubAdmin, async (req, res) => {
    try {
      const requests = await storage.getAgentNumberRequests();
      res.json(requests);
    } catch (error) {
      res.status(500).json({ message: "Failed to get agent requests" });
    }
  });

  router.get("/agent-requests", requireAuth, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      if (!sessionUserId) {
        return res.status(401).json({ message: "Unauthorized" });
      }
      const requests = await storage.getAgentNumberRequestsByUser(sessionUserId);
      res.json(requests);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch agent requests" });
    }
  });

  router.post("/agent-requests", requireAuth, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      if (!sessionUserId) return res.status(401).json({ message: "Unauthorized" });
      const data = insertAgentNumberRequestSchema.parse({ ...req.body, userId: sessionUserId });
      const request = await storage.createAgentNumberRequest(data);
      res.json(request);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0].message });
      }
      res.status(500).json({ message: "Failed to create agent request" });
    }
  });

  router.patch("/admin/agent-requests/:id", requireAdminOrSubAdmin, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      if (!sessionUserId) {
        return res.status(401).json({ message: "Unauthorized" });
      }
      const { status } = req.body;
      const updated = await storage.updateAgentNumberRequestStatus(req.params.id as string, status, sessionUserId);

      if (status === "approved" && updated.rangeId && updated.userId && updated.quantity) {
        const rangeNumbers = await storage.getSmsNumbersByRange(updated.rangeId);
        const unassigned = rangeNumbers.filter(n => !n.userId);

        if (unassigned.length === 0) {
          return res.json({ ...updated, assignedCount: 0, warning: "No available numbers in this range" });
        }

        // جلب معلومات النطاق لمعرفة agentPayout
        const range = await storage.getSmsRange(updated.rangeId);
        const agentPayout = range?.agentPayout || range?.payout || "0.00";

        const toAssign = unassigned.slice(0, updated.quantity);
        let assignedCount = 0;
        for (const num of toAssign) {
          await storage.updateSmsNumber(num.id, { 
            userId: updated.userId,
            agentPayout: agentPayout // ✅ تعيين agentPayout
          });
          assignedCount++;
        }

        const warning = assignedCount < updated.quantity
          ? `Only ${assignedCount} of ${updated.quantity} numbers were available`
          : undefined;
        return res.json({ ...updated, assignedCount, warning });
      }

      res.json(updated);
    } catch (error) {
      res.status(500).json({ message: "Failed to update agent request" });
    }
  });

  router.post("/verify-agent-code", requireAuth, async (req, res) => {
    try {
      const { username, uniqueCode } = req.body;
      if (!username || !uniqueCode) {
        return res.status(400).json({ message: "Username and unique code are required" });
      }
      
      const user = await storage.getUserByUniqueCode(uniqueCode);
      if (!user) {
        return res.status(404).json({ message: "Invalid code" });
      }
      
      const now = new Date();
      const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const codeGeneratedAt = user.uniqueCodeGeneratedAt ? new Date(user.uniqueCodeGeneratedAt) : null;
      
      if (codeGeneratedAt && codeGeneratedAt < oneWeekAgo) {
        return res.status(400).json({ 
          message: "Code has expired. Please log in to your account to get a new code.",
          expired: true 
        });
      }
      
      if (user.username !== username && user.email !== username) {
        return res.status(400).json({ message: "Username does not match" });
      }
      
      res.json({
        valid: true,
        userId: user.id,
        name: `${user.firstName} ${user.secondName}`,
        usdBalance: user.usdBalance,
        eurBalance: user.eurBalance,
        gbpBalance: user.gbpBalance,
      });
    } catch (error) {
      res.status(500).json({ message: "Failed to verify agent code" });
    }
  });
}

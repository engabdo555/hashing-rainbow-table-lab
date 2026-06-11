import { Router } from "express";
import { storage } from "../storage";
import { requireAuth, requireAdmin } from "../middleware/auth";
import { insertNumberRequestSchema, insertActivationCodeSchema } from "@shared/schema";
import { z } from "zod";
import { getUsdToEgpRate, convertUsdToEgp } from "../exchange-rate";

export function registerAdminRoutes(router: Router) {
  router.get("/number-requests", requireAuth, async (req, res) => {
    try {
      const userId = req.session.userId;
      const requests = await storage.getNumberRequests(userId);
      res.json(requests);
    } catch (error) {
      res.status(500).json({ message: "Failed to get number requests" });
    }
  });

  router.get("/admin/number-requests", requireAdmin, async (req, res) => {
    try {
      const requests = await storage.getAllNumberRequests();
      res.json(requests);
    } catch (error) {
      res.status(500).json({ message: "Failed to get number requests" });
    }
  });

  router.post("/number-requests", requireAuth, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      if (!sessionUserId) return res.status(401).json({ message: "Unauthorized" });
      const data = insertNumberRequestSchema.parse({ ...req.body, userId: sessionUserId });
      const request = await storage.createNumberRequest(data);
      res.json(request);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0].message });
      }
      res.status(500).json({ message: "Failed to create number request" });
    }
  });

  router.patch("/admin/number-requests/:id", requireAdmin, async (req, res) => {
    try {
      const { status } = req.body;

      const updated = await storage.updateNumberRequestStatus(req.params.id as string, status);
      
      if (status === "approved" && updated.userId && updated.countryId) {
        const availableNumbers = await storage.getPhoneNumbersByCountry(updated.countryId);
        const unassigned = availableNumbers.filter(n => !n.userId);
        const toAssign = unassigned.slice(0, updated.quantity);
        await storage.assignPhoneNumbersToUser(toAssign.map(n => n.id), updated.userId);
        await storage.updateCountryNumberCount(updated.countryId);
        for (const num of toAssign) {
          await storage.recordNumberAssignment(
            updated.userId,
            num.number,
            undefined,
            num.payout || "0.00",
            false
          );
        }
      }

      res.json(updated);
    } catch (error) {
      res.status(500).json({ message: "Failed to update number request" });
    }
  });

  router.get("/admin/activation-codes", requireAdmin, async (req, res) => {
    try {
      const search = req.query.search as string | undefined;
      const codes = await storage.getActivationCodes(search);
      res.json(codes);
    } catch (error) {
      res.status(500).json({ message: "Failed to get activation codes" });
    }
  });

  router.post("/admin/activation-codes", requireAdmin, async (req, res) => {
    try {
      const { adminId, ...codeData } = req.body;
      const data = insertActivationCodeSchema.parse(codeData);
      const code = await storage.createActivationCode(data);
      res.json(code);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0].message });
      }
      res.status(500).json({ message: "Failed to create activation code" });
    }
  });

  router.get("/admin/api-keys", requireAdmin, async (req, res) => {
    try {
      const keys = await storage.getApiKeys();
      res.json(keys);
    } catch (error) {
      res.status(500).json({ message: "Failed to get API keys" });
    }
  });

  router.post("/admin/api-keys", requireAdmin, async (req, res) => {
    try {
      const { name, userId } = req.body;
      const sessionUserId = req.session.userId!;
      const key = await storage.createApiKey(userId || sessionUserId, name);
      res.json(key);
    } catch (error) {
      res.status(500).json({ message: "Failed to create API key" });
    }
  });

  router.post("/admin/api-keys/:id/revoke", requireAdmin, async (req, res) => {
    try {
      await storage.revokeApiKey(req.params.id as string);
      res.json({ message: "API key revoked" });
    } catch (error) {
      res.status(500).json({ message: "Failed to revoke API key" });
    }
  });

  router.get("/admin/settings-summary", requireAdmin, async (req, res) => {
    try {
      const allUsers = await storage.getUsers();
      const agents = allUsers.filter(u => u.role === "user");
      const admins = allUsers.filter(u => u.role === "admin");

      let totalAgentUsd = 0;
      let totalAgentEgp = 0;
      agents.forEach(a => {
        totalAgentUsd += parseFloat(a.usdBalance || "0");
        totalAgentEgp += parseFloat(a.egpBalance || "0");
      });

      const allMessages = await storage.getMessages();
      let totalPayoutUsd = 0;
      let totalPayoutEgp = 0;
      let totalClientPayoutUsd = 0;
      let totalClientPayoutEgp = 0;

      allMessages.forEach(m => {
        const payout = parseFloat(m.payout || "0");
        const clientPayout = parseFloat(m.clientPayout || "0");
        const isEgp = m.currency === "EGP" || m.currency === "£E";
        if (isEgp) {
          totalPayoutEgp += payout;
          totalClientPayoutEgp += clientPayout;
        } else {
          totalPayoutUsd += payout;
          totalClientPayoutUsd += clientPayout;
        }
      });

      const profitUsd = totalClientPayoutUsd - totalPayoutUsd;
      const profitEgp = totalClientPayoutEgp - totalPayoutEgp;

      const approvedRequests = (await storage.getCreditRequests()).filter(cr => cr.status === "approved");
      let totalWithdrawnUsd = 0;
      let totalWithdrawnEgp = 0;
      approvedRequests.forEach(cr => {
        const amt = parseFloat(cr.amount || "0");
        if (cr.currency === "EGP" || cr.currency === "£E") {
          totalWithdrawnEgp += amt;
        } else {
          totalWithdrawnUsd += amt;
        }
      });

      const remainingUsd = totalAgentUsd - totalWithdrawnUsd;
      const remainingEgp = totalAgentEgp - totalWithdrawnEgp;

      const adminCount = admins.length || 1;
      const perAdminUsd = profitUsd / adminCount;
      const perAdminEgp = profitEgp / adminCount;

      const rate = await getUsdToEgpRate();
      const totalProfitEgpConverted = convertUsdToEgp(profitUsd, rate) + profitEgp;
      const totalPayoutEgpConverted = convertUsdToEgp(totalPayoutUsd, rate) + totalPayoutEgp;
      const totalClientPayoutEgpConverted = convertUsdToEgp(totalClientPayoutUsd, rate) + totalClientPayoutEgp;

      res.json({
        profit: { usd: profitUsd.toFixed(2), egp: profitEgp.toFixed(2), totalEgp: totalProfitEgpConverted.toFixed(2) },
        totalPayout: { usd: totalPayoutUsd.toFixed(2), egp: totalPayoutEgp.toFixed(2), totalEgp: totalPayoutEgpConverted.toFixed(2) },
        totalClientPayout: { usd: totalClientPayoutUsd.toFixed(2), egp: totalClientPayoutEgp.toFixed(2), totalEgp: totalClientPayoutEgpConverted.toFixed(2) },
        totalAgentBalances: { usd: totalAgentUsd.toFixed(2), egp: totalAgentEgp.toFixed(2) },
        totalWithdrawn: { usd: totalWithdrawnUsd.toFixed(2), egp: totalWithdrawnEgp.toFixed(2) },
        remaining: { usd: remainingUsd.toFixed(2), egp: remainingEgp.toFixed(2) },
        exchangeRate: rate,
        adminCount,
        perAdmin: { usd: perAdminUsd.toFixed(2), egp: perAdminEgp.toFixed(2) },
        admins: admins.map(a => ({
          id: a.id,
          name: `${a.firstName} ${a.secondName}`,
          shareUsd: perAdminUsd.toFixed(2),
          shareEgp: perAdminEgp.toFixed(2),
        })),
      });
    } catch (error) {
      res.status(500).json({ message: "Failed to load settings summary" });
    }
  });

  // Recalculate all agent balances from CDR (message_ownership) data
  router.post("/admin/recalculate-balances", requireAdmin, async (_req, res) => {
    try {
      await storage.recalculateAgentBalances();
      res.json({ message: "Agent balances recalculated successfully from CDR data" });
    } catch (error) {
      console.error("[recalculate-balances]", error);
      res.status(500).json({ message: "Failed to recalculate balances" });
    }
  });
}

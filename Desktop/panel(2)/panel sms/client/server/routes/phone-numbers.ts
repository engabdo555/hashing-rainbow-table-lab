import { Router } from "express";
import { storage } from "../storage";
import { requireAuth, requireAdmin } from "../middleware/auth";
import { db } from "../db";
import { eq } from "drizzle-orm";
import { phoneNumbers } from "@shared/schema";

export function registerPhoneNumberRoutes(router: Router) {
  router.get("/phone-numbers", requireAuth, async (req, res) => {
    try {
      const countryId = req.query.countryId as string | undefined;
      if (countryId) {
        const phoneNumbers = await storage.getPhoneNumbersByCountry(countryId);
        res.json(phoneNumbers);
      } else {
        const phoneNumbers = await storage.getPhoneNumbers();
        res.json(phoneNumbers);
      }
    } catch (error) {
      res.status(500).json({ message: "Failed to get phone numbers" });
    }
  });

  router.get("/agent/my-numbers", requireAuth, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      if (!sessionUserId) {
        return res.status(401).json({ message: "Unauthorized" });
      }
      const user = await storage.getUser(sessionUserId);
      if (!user || (user.role !== "agent" && user.role !== "admin" && user.role !== "sub_admin" && user.role !== "tester")) {
        return res.status(403).json({ message: "Access denied" });
      }

      const agentSmsNumbers = await storage.getSmsNumbersByUser(sessionUserId);
      const allRanges = await storage.getSmsRanges();
      const rangeMap = new Map(allRanges.map(r => [r.id, r]));

      const result = agentSmsNumbers.map(sn => {
        const range = sn.rangeId ? rangeMap.get(sn.rangeId) : null;
        const payterm = range?.payterm || "7/1";
        const parts = payterm.split("/");
        let pattern = payterm;
        if (parts[0] === "7") pattern = "Weekly";
        else if (parts[0] === "30") pattern = "Monthly";
        else if (parts[0] === "1") pattern = "Daily";

        return {
          id: sn.id,
          number: sn.number,
          rangeName: range?.name || "-",
          rangeId: range?.id || "",
          prefix: range?.prefix || "-",
          pattern,
          payout: sn.payout || "0.00",
          smsLimitDay: range?.maxSmsLimitDay ?? 0,
          clientId: null as string | null,
          isTest: sn.isTest || false,
        };
      });

      const agentPhoneNumbers = await storage.getPhoneNumbers();
      const agentAssigned = agentPhoneNumbers.filter(p => p.userId === sessionUserId && p.clientId);
      for (const phone of agentAssigned) {
        const existing = result.find(r => r.number === phone.number);
        if (existing) {
          existing.clientId = phone.clientId;
        }
      }

      res.json(result);
    } catch (error) {
      res.status(500).json({ message: "Failed to get agent numbers" });
    }
  });

  router.post("/agent/assign-to-client", requireAuth, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      if (!sessionUserId) {
        return res.status(401).json({ message: "Unauthorized" });
      }
      const user = await storage.getUser(sessionUserId);
      if (!user || (user.role !== "agent" && user.role !== "admin" && user.role !== "sub_admin")) {
        return res.status(403).json({ message: "Access denied" });
      }

      const { smsNumberIds, clientId, payout } = req.body;
      if (!smsNumberIds || !Array.isArray(smsNumberIds) || smsNumberIds.length === 0) {
        return res.status(400).json({ message: "No numbers selected" });
      }
      if (!clientId) {
        return res.status(400).json({ message: "No client selected" });
      }

      if (user.role === "agent") {
        const agentClients = await storage.getClientsByAgent(sessionUserId);
        if (!agentClients.some(c => c.id === clientId)) {
          return res.status(403).json({ message: "Client does not belong to you" });
        }
      }

      const agentSmsNumbers = await storage.getSmsNumbersByUser(sessionUserId);
      const agentNumberMap = new Map(agentSmsNumbers.map(n => [n.id, n]));
      const allPhoneNumbers = await storage.getPhoneNumbers();
      const phoneNumberByNumber = new Map(allPhoneNumbers.map(p => [p.number, p]));

      let assignedCount = 0;
      for (const smsNumId of smsNumberIds) {
        const smsNum = agentNumberMap.get(smsNumId);
        if (!smsNum) continue;

        const existingPhone = phoneNumberByNumber.get(smsNum.number);

        let validatedPayout: string | undefined;
        if (payout !== undefined && payout !== null && payout !== "") {
          const payoutNum = parseFloat(payout);
          if (!isNaN(payoutNum) && payoutNum >= 0) {
            validatedPayout = payoutNum.toFixed(2);
          }
        }

        if (existingPhone && existingPhone.clientId && existingPhone.clientId !== clientId) {
          await storage.markNumberAssignmentRemoved(existingPhone.clientId, smsNum.number);
        }

        if (existingPhone) {
          await db.update(phoneNumbers).set({
            clientId,
            userId: sessionUserId,
            payout: validatedPayout || existingPhone.payout || smsNum.payout || "0.00",
          }).where(eq(phoneNumbers.id, existingPhone.id));
        } else {
          const range = smsNum.rangeId ? await storage.getSmsRange(smsNum.rangeId) : null;
          await storage.createPhoneNumber({
            number: smsNum.number,
            countryId: range?.countryId || null,
            isActive: true,
            userId: sessionUserId,
            clientId,
            payout: validatedPayout || smsNum.payout || "0.00",
          });
        }

        await storage.updateSmsNumber(smsNumId, {
          clientId,
          clientPayout: validatedPayout || smsNum.payout || "0.00",
        });

        await storage.recordNumberAssignment(clientId, smsNum.number, smsNum.rangeId || undefined, validatedPayout || smsNum.payout || "0.00", false);
        assignedCount++;
      }

      res.json({ success: true, assigned: assignedCount });
    } catch (error) {
      res.status(500).json({ message: "Failed to assign numbers to client" });
    }
  });

  router.get("/client/my-numbers", requireAuth, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      if (!sessionUserId) {
        return res.status(401).json({ message: "Unauthorized" });
      }

      const allPhoneNumbers = await storage.getPhoneNumbers();
      const clientPhoneNumbers = allPhoneNumbers.filter(p => p.clientId === sessionUserId);

      const allCountries = await storage.getCountries();
      const allRanges = await storage.getSmsRanges();

      const countryMap = new Map(allCountries.map(c => [c.id, c]));
      const rangeByCountry = new Map(allRanges.map(r => [r.countryId, r]));
      const rangeMap = new Map(allRanges.map(r => [r.id, r]));

      const result: any[] = [];

      for (const phone of clientPhoneNumbers) {
        const country = phone.countryId ? countryMap.get(phone.countryId) : null;
        const range = phone.countryId ? rangeByCountry.get(phone.countryId) : null;
        const payterm = range?.payterm || "7/1";
        const parts = payterm.split("/");
        let pattern = payterm;
        if (parts[0] === "7") pattern = "Weekly";
        else if (parts[0] === "30") pattern = "Monthly";
        else if (parts[0] === "1") pattern = "Daily";

        result.push({
          id: phone.id,
          number: phone.number,
          rangeName: range?.name || country?.name || "-",
          rangeId: range?.id || "",
          prefix: range?.prefix || "-",
          pattern,
          payout: phone.payout || "0.00",
          smsLimitDay: range?.maxSmsLimitDay ?? 0,
          smsLimitWeek: range?.maxSmsLimitWeek ?? 0,
          status: phone.isActive ? "available" : "used",
        });
      }

      const allSmsNumbers = await storage.getSmsNumbers();
      const clientSmsNumbers = allSmsNumbers.filter(n => n.clientId === sessionUserId && !n.deletedAt);
      const existingNumbers = new Set(result.map(r => r.number));

      for (const smsNum of clientSmsNumbers) {
        if (existingNumbers.has(smsNum.number)) continue;
        const range = smsNum.rangeId ? rangeMap.get(smsNum.rangeId) : null;
        const payterm = range?.payterm || "7/1";
        const parts = payterm.split("/");
        let pattern = payterm;
        if (parts[0] === "7") pattern = "Weekly";
        else if (parts[0] === "30") pattern = "Monthly";
        else if (parts[0] === "1") pattern = "Daily";

        result.push({
          id: smsNum.id,
          number: smsNum.number,
          rangeName: range?.name || "-",
          rangeId: range?.id || "",
          prefix: range?.prefix || "-",
          pattern,
          payout: smsNum.clientPayout || "0.00",
          smsLimitDay: range?.maxSmsLimitDay ?? 0,
          smsLimitWeek: range?.maxSmsLimitWeek ?? 0,
          status: "available",
        });
      }

      res.json(result);
    } catch (error) {
      res.status(500).json({ message: "Failed to get client numbers" });
    }
  });

  router.get("/phone-numbers/user/:userId", requireAuth, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      if (!sessionUserId) {
        return res.status(401).json({ message: "Unauthorized" });
      }
      const requestedUserId = req.params.userId as string;
      if (sessionUserId !== requestedUserId) {
        const currentUser = await storage.getUser(sessionUserId);
        if (!currentUser || (currentUser.role !== "admin" && currentUser.role !== "tester" && currentUser.role !== "sub_admin")) {
          return res.status(403).json({ message: "Access denied - you can only view your own numbers" });
        }
      }
      const phoneNumbers = await storage.getPhoneNumbersByUser(requestedUserId);
      res.json(phoneNumbers);
    } catch (error) {
      res.status(500).json({ message: "Failed to get phone numbers" });
    }
  });

  router.post("/admin/phone-numbers/bulk", requireAdmin, async (req, res) => {
    try {
      const { countryId, numbers } = req.body;

      const numberList = numbers.split('\n').map((n: string) => n.trim()).filter((n: string) => n);
      const phoneNumbersToCreate = numberList.map((number: string) => ({
        number,
        countryId,
        isActive: true,
        userId: null,
      }));

      const created = await storage.createPhoneNumbers(phoneNumbersToCreate);
      await storage.updateCountryNumberCount(countryId);
      
      res.json({ created: created.length });
    } catch (error) {
      res.status(500).json({ message: "Failed to add phone numbers" });
    }
  });

  router.post("/phone-numbers/assign-client", requireAdmin, async (req, res) => {
    try {
      const sessionUserId = req.session.userId!;
      const { phoneNumberIds, clientId, payout } = req.body;
      if (!phoneNumberIds || !Array.isArray(phoneNumberIds) || phoneNumberIds.length === 0) {
        return res.status(400).json({ message: "No phone numbers selected" });
      }
      if (!clientId || typeof clientId !== "string") {
        return res.status(400).json({ message: "No client selected" });
      }
      const reqUser = await storage.getUser(sessionUserId);
      if (reqUser && (reqUser.role === "agent" || reqUser.role === "user")) {
        const agentClients = await storage.getClientsByAgent(sessionUserId);
        const clientBelongsToAgent = agentClients.some(c => c.id === clientId);
        if (!clientBelongsToAgent) {
          return res.status(403).json({ message: "Client does not belong to you" });
        }
      }
      let validatedPayout: string | undefined;
      if (payout !== undefined && payout !== null && payout !== "") {
        const payoutNum = parseFloat(payout);
        if (isNaN(payoutNum) || payoutNum < 0) {
          return res.status(400).json({ message: "Invalid price value" });
        }
        validatedPayout = payoutNum.toFixed(2);
      }
      const phonesToAssign = await storage.getPhoneNumbers();
      for (const pId of phoneNumberIds) {
        const phone = phonesToAssign.find(p => p.id === pId);
        if (phone && phone.clientId && phone.clientId !== clientId) {
          await storage.markNumberAssignmentRemoved(phone.clientId, phone.number);
        }
        if (phone) {
          await storage.recordNumberAssignment(clientId, phone.number, undefined, validatedPayout || phone.payout || "0.00", false);
        }
      }
      await storage.assignPhoneNumbersToClient(phoneNumberIds, clientId, validatedPayout);
      res.json({ success: true, assigned: phoneNumberIds.length });
    } catch (error) {
      res.status(500).json({ message: "Failed to assign numbers to client" });
    }
  });
}

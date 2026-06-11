import { Router } from "express";
import { storage } from "../storage";
import { requireAuth, requireAdmin, requireAuthOrApiToken } from "../middleware/auth";
import { insertMessageSchema } from "@shared/schema";
import { z } from "zod";
import { dispatchWebhook } from "./webhook";
import { triggerHttpForwarding } from "../lib/http-forwarding";

export function registerMessageRoutes(router: Router) {
  router.get("/messages", requireAdmin, async (req, res) => {
    try {
      const messages = await storage.getMessages();
      res.json(messages);
    } catch (error) {
      res.status(500).json({ message: "Failed to get messages" });
    }
  });

  router.get("/messages/with-users", requireAuth, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      if (!sessionUserId) {
        return res.status(401).json({ message: "Unauthorized" });
      }
      
      // البحث عن المستخدم في جدول users أولاً
      let requester = await storage.getUser(sessionUserId);
      
      // إذا لم يتم العثور على المستخدم في جدول users، ابحث في جدول clients
      if (!requester) {
        console.log("⚠️ [with-users] User not found in users table, trying clients table...");
        const allClients = await storage.getClients();
        const client = allClients.find(c => c.id === sessionUserId);
        
        if (client) {
          console.log("✅ [with-users] Client found in clients table:", client.username);
          requester = {
            id: client.id,
            username: client.username,
            email: client.email,
            role: 'client',
            firstName: client.name || client.username,
            secondName: '',
            isActive: client.status === 'active',
            createdAt: client.createdAt,
          } as any;
        }
      }
      
      // إذا لم يتم العثور في clients، جرب البحث بالـ username في users
      if (!requester) {
        console.log("⚠️ [with-users] User not found by ID in either table, trying by username in users...");
        const allUsers = await storage.getUsers();
        requester = allUsers.find(u => u.username === sessionUserId);
        
        if (requester) {
          console.log("✅ [with-users] User found by username in users table:", requester.username);
        }
      }
      
      // إذا لم يتم العثور في users بالـ username، ابحث في clients بالـ username
      if (!requester) {
        console.log("⚠️ [with-users] User not found by username in users, trying clients by username...");
        const allClients = await storage.getClients();
        const client = allClients.find(c => c.username === sessionUserId);
        
        if (client) {
          console.log("✅ [with-users] Client found by username in clients table:", client.username);
          requester = {
            id: client.id,
            username: client.username,
            email: client.email,
            role: 'client',
            firstName: client.name || client.username,
            secondName: '',
            isActive: client.status === 'active',
            createdAt: client.createdAt,
          } as any;
        }
      }
      
      if (!requester) {
        console.log("❌ [with-users] User not found in any table with ID or username:", sessionUserId);
        return res.status(401).json({ message: "User not found" });
      }

      // استخدام معرف المستخدم الفعلي من قاعدة البيانات
      const actualUserId = requester.id;

      const { startDate, endDate, provider, searchNumber, searchCli } = req.query;
      const page = parseInt(req.query.page as string) || 1;
      const pageSize = Math.min(parseInt(req.query.pageSize as string) || 200, 500);

      const ownershipFilters: any = {
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        searchNumber: searchNumber as string,
        searchCli: searchCli as string,
        provider: provider as string,
        limit: pageSize,
        offset: (page - 1) * pageSize,
      };

      if (requester.role === "admin") {
        ownershipFilters.excludeTest = true;
      } else if (requester.role === "tester") {
        ownershipFilters.ownerUserId = actualUserId;
      } else if (requester.role === "agent") {
        ownershipFilters.agentId = actualUserId;
        ownershipFilters.includeAgentOwn = true;
      } else if (requester.role === "client") {
        ownershipFilters.clientId = actualUserId;
        ownershipFilters.ownerRole = "CLIENT";
      } else {
        ownershipFilters.ownerUserId = actualUserId;
      }

      const { messages: rows, total } = await storage.getMessagesWithOwnership(ownershipFilters);

      // دمج المستخدمين والعملاء للخريطة
      const allUsers = await storage.getUsers();
      const allClients = await storage.getClients();
      
      const userMap = new Map();
      allUsers.forEach(u => userMap.set(u.id, { 
        firstName: u.firstName, 
        secondName: u.secondName, 
        role: u.role, 
        username: u.username 
      }));
      allClients.forEach(c => userMap.set(c.id, { 
        firstName: c.name || c.username, 
        secondName: '', 
        role: 'client', 
        username: c.username 
      }));

      const messagesWithUsers = rows.map((msg: any) => {
        let agentName: string | null = null;
        if (msg.agentId) {
          const agentInfo = userMap.get(msg.agentId);
          if (agentInfo) {
            agentName = `${agentInfo.firstName || agentInfo.username || ''} ${agentInfo.secondName || ''}`.trim();
          }
        }
        let userName: string | null = null;
        if (msg.ownerUserId) {
          const ownerInfo = userMap.get(msg.ownerUserId);
          if (ownerInfo) {
            userName = `${ownerInfo.firstName || ownerInfo.username || ''} ${ownerInfo.secondName || ''}`.trim();
          }
        }
        let clientName: string | null = null;
        if (msg.clientId) {
          const clientInfo = userMap.get(msg.clientId);
          if (clientInfo) {
            clientName = `${clientInfo.firstName || clientInfo.username || ''}`.trim();
          }
        }
        return {
          ...msg,
          provider: requester.role === "sub_admin" ? undefined : msg.provider,
          range: msg.rangeName || '-',
          agentName,
          userName,
          clientName,
          userRole: msg.ownerUserId ? userMap.get(msg.ownerUserId)?.role || null : null,
        };
      });

      res.json(messagesWithUsers);
    } catch (error) {
      console.error("[messages/with-users] Error:", error);
      res.status(500).json({ message: "Failed to get messages with users" });
    }
  });

  router.get("/messages/cdr", requireAuthOrApiToken, async (req, res) => {
    try {
      // --- Resolve authenticated user ---
      // Priority: API token auth (req.tokenUser) → session auth (req.session.userId)
      let reqUser: any = null;

      if (req.tokenUser) {
        // Authenticated via X-API-Token header — use the token owner directly
        reqUser = req.tokenUser;
      } else {
        // Authenticated via session — look up the user from session ID
        const sessionUserId = req.session.userId;
        if (!sessionUserId) {
          return res.status(401).json({ message: "Unauthorized" });
        }

        reqUser = await storage.getUser(sessionUserId);

        // Session user not found in users table — check clients table
        if (!reqUser) {
          const allClients = await storage.getClients();
          const client = allClients.find(c => c.id === sessionUserId);
          if (client) {
            reqUser = {
              id: client.id,
              username: client.username,
              email: client.email,
              role: 'client',
              firstName: client.name || client.username,
              secondName: '',
              isActive: client.status === 'active',
              createdAt: client.createdAt,
            };
          }
        }

        if (!reqUser) {
          return res.status(401).json({ message: "User not found" });
        }
      }

      // --- Build ownership filters based on role ---
      const { startDate, endDate, cli, number, provider } = req.query;
      const page = parseInt(req.query.page as string) || 1;
      const pageSize = Math.min(parseInt(req.query.pageSize as string) || 200, 500);

      const ownershipFilters: any = {
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        searchNumber: number as string,
        searchCli: cli as string,
        provider: provider as string,
        limit: pageSize,
        offset: (page - 1) * pageSize,
      };

      const actualUserId = reqUser.id;

      if (reqUser.role === "admin" || reqUser.role === "sub_admin") {
        ownershipFilters.excludeTest = true;
      } else if (reqUser.role === "tester") {
        ownershipFilters.ownerUserId = actualUserId;
      } else if (reqUser.role === "agent") {
        ownershipFilters.agentId = actualUserId;
        ownershipFilters.includeAgentOwn = true;
      } else if (reqUser.role === "client") {
        ownershipFilters.clientId = actualUserId;
        ownershipFilters.ownerRole = "CLIENT";
      } else {
        ownershipFilters.ownerUserId = actualUserId;
      }

      const { messages: rows } = await storage.getMessagesWithOwnership(ownershipFilters);

      // --- Enrich rows with name lookups ---
      const allUsers = await storage.getUsers();
      const allClients = await storage.getClients();

      const userMap = new Map<string, any>();
      allUsers.forEach(u => userMap.set(u.id, { firstName: u.firstName, secondName: u.secondName, role: u.role, username: u.username }));
      allClients.forEach(c => userMap.set(c.id, { firstName: c.name || c.username, secondName: '', role: 'client', username: c.username }));

      const cdrWithLiveData = rows.map((msg: any) => {
        let agentName: string | null = null;
        if (msg.agentId) {
          const a = userMap.get(msg.agentId);
          if (a) agentName = `${a.firstName || a.username || ''} ${a.secondName || ''}`.trim();
        }
        let clientName: string | null = null;
        if (msg.clientId) {
          const c = userMap.get(msg.clientId);
          if (c) clientName = `${c.firstName || c.username || ''}`.trim();
        }
        let userName: string | null = null;
        if (msg.ownerUserId) {
          const o = userMap.get(msg.ownerUserId);
          if (o) userName = `${o.firstName || o.username || ''} ${o.secondName || ''}`.trim();
        }
        return {
          ...msg,
          provider: reqUser.role === "sub_admin" ? undefined : msg.provider,
          range: msg.rangeName || '-',
          agentName,
          clientName,
          userName,
          userRole: msg.ownerUserId ? userMap.get(msg.ownerUserId)?.role || null : null,
        };
      });

      res.json(cdrWithLiveData);
    } catch (error) {
      console.error("[CDR] Error:", error);
      res.status(500).json({ message: "Failed to get CDR messages" });
    }
  });

  router.post("/messages", requireAuth, async (req, res) => {
    try {
      const data = insertMessageSchema.parse(req.body);
      const numInfo = await storage.getNumberRegistrationInfo(data.number);
      if (!numInfo) {
        return res.status(400).json({ message: "Destination number is not registered in SMS Numbers" });
      }
      const receivedAt = data.time ? new Date(data.time) : new Date();
      const message = await storage.createMessage({
        ...data,
        range: numInfo.rangeName || data.range,
        userId: numInfo.userId || data.userId,
        clientName: numInfo.clientName || null,
        agentName: numInfo.agentName || null,
        clientPayout: numInfo.clientPayout || '0.00',
      });

      let ownership: any = null;
      try {
        ownership = await storage.resolveMessageOwnership(data.number, receivedAt);
        await storage.createMessageOwnership({
          messageId: message.id,
          ownerUserId: ownership.ownerUserId,
          ownerRole: ownership.ownerRole,
          agentId: ownership.agentId,
          clientId: ownership.clientId,
          rangeId: ownership.rangeId,
          rangeName: ownership.rangeName,
          numberId: ownership.numberId,
          payout: ownership.payout,
          agentPayout: ownership.agentPayout,
          clientPayout: ownership.clientPayout,
          currency: ownership.currency,
        });
      } catch (ownershipErr) {
        console.error(`[ownership] Messages route: failed for message ${message.id}:`, ownershipErr);
      }

      setImmediate(async () => {
        try {
          const webhookPayload = {
            event: "message_received",
            timestamp: new Date().toISOString(),
            data: {
              message_id: message.id,
              number: message.number,
              cli: message.cli,
              content: message.content,
              received_at: message.time,
              range: message.range,
              provider: message.provider,
            },
          };
          const userIds = new Set<string>();
          if (ownership?.agentId) userIds.add(ownership.agentId);
          if (ownership?.ownerUserId) userIds.add(ownership.ownerUserId);
          for (const uid of userIds) {
            const u = await storage.getUser(uid);
            if (u?.webhookUrl && u?.uniqueCode) {
              await dispatchWebhook(u.webhookUrl, u.uniqueCode, { ...webhookPayload, api_token: u.uniqueCode });
            }
          }

          // HTTP Forwarding Rules — auto-forward CDR to configured URLs by agent
          if (ownership?.agentId) {
            await triggerHttpForwarding(ownership.agentId, {
              message_id: message.id,
              number: message.number,
              cli: message.cllr,
              content: message.content,
              received_at: message.time,
              range: message.range,
              provider: message.provider,
            });
          }
        } catch {}
      });

      res.json(message);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0].message });
      }
      res.status(500).json({ message: "Failed to create message" });
    }
  });
}

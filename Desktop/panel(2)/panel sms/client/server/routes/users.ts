import { Router } from "express";
import { storage } from "../storage";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { createUserByAdminSchema, clients } from "@shared/schema";
import { requireAuth, requireAdmin, requireAdminOrSubAdmin } from "../middleware/auth";
import { upload } from "../middleware/upload";
import { db } from "../db";
import { eq } from "drizzle-orm";

export function registerUserRoutes(router: Router) {
  router.patch("/users/:id/profile", requireAuth, async (req, res) => {
    try {
      const id = req.params.id as string;
      if (req.session.userId !== id && req.session.userRole !== "admin") {
        return res.status(403).json({ message: "Access denied" });
      }
      const { firstName, email, countryId, contact, skypeId, companyName, address } = req.body;
      
      const user = await storage.getUser(id);
      if (user) {
        if (email && email !== user.email) {
          const existingUser = await storage.getUserByEmail(email);
          if (existingUser && existingUser.id !== id) {
            return res.status(400).json({ message: "Email already registered" });
          }
        }
        const updatedUser = await storage.updateUserProfile(id, { firstName, email, countryId, contact, skypeId, companyName, address });
        return res.json({ ...updatedUser, password: undefined });
      }
      const client = await storage.getClient(id);
      if (client) {
        if (email && email !== client.email) {
          const existingClient = await storage.getClientByEmail(email);
          if (existingClient && existingClient.id !== id) {
            return res.status(400).json({ message: "Email already registered" });
          }
        }
        const updatedClient = await storage.updateClient(id, { 
          name: firstName || client.name, 
          email: email || client.email,
          contact: contact || client.contact,
          skype: skypeId || client.skype,
          company: companyName || client.company,
          address: address || client.address,
          country: countryId || client.country,
        });
        return res.json({ 
          id: updatedClient.id,
          firstName: updatedClient.name || updatedClient.username,
          email: updatedClient.email,
          role: "client",
          username: updatedClient.username,
          contact: updatedClient.contact,
          skypeId: updatedClient.skype,
          companyName: updatedClient.company,
          address: updatedClient.address,
        });
      }
      return res.status(404).json({ message: "User not found" });
    } catch (error) {
      console.error("Failed to update profile:", error);
      res.status(500).json({ message: "Failed to update profile" });
    }
  });

  router.post("/users/:id/profile-picture", requireAuth, upload.single("profilePicture") as any, async (req: any, res: any) => {
    try {
      const id = req.params.id as string;
      if (req.session.userId !== id && req.session.userRole !== "admin") {
        return res.status(403).json({ message: "Access denied" });
      }
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded" });
      }
      const base64 = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;

      const user = await storage.getUser(id);
      if (user) {
        const updatedUser = await storage.updateUserProfilePicture(id, base64);
        return res.json({ ...updatedUser, password: undefined });
      }

      const client = await storage.getClient(id);
      if (client) {
        const [updatedClient] = await db.update(clients).set({ profilePicture: base64 }).where(eq(clients.id, id)).returning();
        return res.json({ ...updatedClient, password: undefined });
      }

      return res.status(404).json({ message: "User not found" });
    } catch (error) {
      console.error("Failed to upload profile picture:", error);
      res.status(500).json({ message: "Failed to upload profile picture" });
    }
  });

  router.patch("/users/:id/password", requireAuth, async (req, res) => {
    try {
      const id = req.params.id as string;
      if (req.session.userId !== id && req.session.userRole !== "admin") {
        return res.status(403).json({ message: "Access denied" });
      }
      const { currentPassword, newPassword } = req.body;
      
      const user = await storage.getUser(id);
      if (user) {
        const isPasswordValid = await bcrypt.compare(currentPassword, user.password);
        if (!isPasswordValid) {
          return res.status(400).json({ message: "Current password is incorrect" });
        }
        const hashedPassword = await bcrypt.hash(newPassword, 10);
        await storage.updateUserPassword(id, hashedPassword);
        return res.json({ message: "Password updated successfully" });
      }
      const client = await storage.getClient(id);
      if (client) {
        const isPasswordValid = await bcrypt.compare(currentPassword, client.password);
        if (!isPasswordValid) {
          return res.status(400).json({ message: "Current password is incorrect" });
        }
        const hashedPassword = await bcrypt.hash(newPassword, 10);
        await db.update(clients).set({ password: hashedPassword }).where(eq(clients.id, id));
        return res.json({ message: "Password updated successfully" });
      }
      return res.status(404).json({ message: "User not found" });
    } catch (error) {
      console.error("Failed to update password:", error);
      res.status(500).json({ message: "Failed to update password" });
    }
  });

  router.post("/admin/users", requireAdmin, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      const bodyData = { ...req.body, createdBy: req.body.createdBy || sessionUserId };
      const data = createUserByAdminSchema.parse(bodyData);
      
      const cleanEmail = data.email && data.email.trim() !== "" ? data.email.trim() : null;
      
      if (cleanEmail) {
        const existingUser = await storage.getUserByEmail(cleanEmail);
        if (existingUser) {
          return res.status(400).json({ message: "Email already registered" });
        }
      }

      if (data.username && data.username.trim() !== "") {
        const existingUsername = await storage.getUserByUsername(data.username);
        if (existingUsername) {
          return res.status(400).json({ message: "Username already taken" });
        }
      }

      const hashedPassword = await bcrypt.hash(data.password, 10);
      const user = await storage.createUserByAdmin({ ...data, email: cleanEmail, password: hashedPassword });
      res.json({ user: { ...user, password: undefined } });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0].message });
      }
      console.error("Failed to create user:", error);
      res.status(500).json({ message: "Failed to create user" });
    }
  });

  router.get("/admin/users/:adminId", requireAdmin, async (req, res) => {
    try {
      const users = await storage.getUsersByAdmin(req.params.adminId as string);
      const filtered = users.filter(u => u.role !== "sub_admin");
      res.json(filtered.map(u => ({ ...u, password: undefined })));
    } catch (error) {
      console.error("Failed to get users:", error);
      res.status(500).json({ message: "Failed to get users" });
    }
  });

  router.put("/admin/users/:id", requireAdmin, async (req, res) => {
    try {
      const { adminId, ...data } = req.body;
      
      if (data.password && data.password.trim() !== "") {
        data.password = await bcrypt.hash(data.password, 10);
      } else {
        delete data.password;
      }
      
      const user = await storage.updateUserByAdmin(req.params.id as string, data);
      res.json({ ...user, password: undefined });
    } catch (error) {
      console.error("Failed to update user:", error);
      res.status(500).json({ message: "Failed to update user" });
    }
  });

  router.delete("/admin/users/:id", requireAdmin, async (req, res) => {
    try {
      await storage.deleteUser(req.params.id as string);
      res.json({ success: true });
    } catch (error: any) {
      console.error("Failed to delete user:", error);
      if (error?.message?.includes("protected")) {
        res.status(403).json({ message: error.message });
      } else {
        res.status(500).json({ message: "Failed to delete user" });
      }
    }
  });

  router.post("/admin/users/bulk-delete", requireAdmin, async (req, res) => {
    try {
      const { ids } = req.body;
      
      await storage.deleteUsers(ids);
      res.json({ success: true });
    } catch (error: any) {
      console.error("Failed to delete users:", error);
      if (error?.message?.includes("protected")) {
        res.status(403).json({ message: error.message });
      } else {
        res.status(500).json({ message: "Failed to delete users" });
      }
    }
  });

  router.get("/admin/system-accounts", requireAdmin, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      if (!sessionUserId) {
        return res.status(401).json({ message: "Unauthorized" });
      }
      const allUsers = await storage.getUsers();
      const subAdmins = allUsers.filter(u => u.role === "sub_admin" && u.createdBy === sessionUserId);
      res.json(subAdmins.map(u => ({ ...u, password: undefined })));
    } catch (error) {
      res.status(500).json({ message: "Failed to get system accounts" });
    }
  });

  router.post("/admin/system-accounts", requireAdmin, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      if (!sessionUserId) {
        return res.status(401).json({ message: "Unauthorized" });
      }
      const { username, password, firstName, secondName, email, phone, activeFrom, activeTo } = req.body;
      
      if (!username || !password) {
        return res.status(400).json({ message: "Username and password are required" });
      }

      const fullUsername = `${username} support`;
      const existingUsername = await storage.getUserByUsername(fullUsername);
      if (existingUsername) {
        return res.status(400).json({ message: "Username already taken" });
      }

      if (email && email.trim() !== "") {
        const existingEmail = await storage.getUserByEmail(email);
        if (existingEmail) {
          return res.status(400).json({ message: "Email already registered" });
        }
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const user = await storage.createUserByAdmin({
        firstName: firstName || username,
        secondName: secondName || "",
        email: email && email.trim() !== "" ? email.trim() : null,
        password: hashedPassword,
        username: fullUsername,
        role: "sub_admin",
        createdBy: sessionUserId,
        isActive: true,
        verified: true,
        phone: phone || null,
        activeFrom: activeFrom && /^\d{2}:\d{2}$/.test(activeFrom) ? activeFrom : null,
        activeTo: activeTo && /^\d{2}:\d{2}$/.test(activeTo) ? activeTo : null,
      });
      res.json({ user: { ...user, password: undefined } });
    } catch (error) {
      console.error("Failed to create system account:", error);
      res.status(500).json({ message: "Failed to create system account" });
    }
  });

  router.put("/admin/system-accounts/:id", requireAdmin, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      const targetUser = await storage.getUser(req.params.id as string);
      if (!targetUser || targetUser.role !== "sub_admin" || targetUser.createdBy !== sessionUserId) {
        return res.status(404).json({ message: "System account not found" });
      }
      
      const { password, phone, firstName, secondName, email, activeFrom, activeTo, ...rest } = req.body;
      const updateData: any = {};
      if (firstName !== undefined) updateData.firstName = firstName;
      if (secondName !== undefined) updateData.secondName = secondName;
      if (email !== undefined) updateData.email = email;
      if (phone !== undefined) updateData.phone = phone || null;
      if (activeFrom !== undefined) updateData.activeFrom = activeFrom && /^\d{2}:\d{2}$/.test(activeFrom) ? activeFrom : null;
      if (activeTo !== undefined) updateData.activeTo = activeTo && /^\d{2}:\d{2}$/.test(activeTo) ? activeTo : null;
      
      if (password && password.trim() !== "") {
        updateData.password = await bcrypt.hash(password, 10);
      }
      
      const user = await storage.updateUserByAdmin(req.params.id as string, updateData);
      res.json({ ...user, password: undefined });
    } catch (error) {
      console.error("Failed to update system account:", error);
      res.status(500).json({ message: "Failed to update system account" });
    }
  });

  router.delete("/admin/system-accounts/:id", requireAdmin, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      const targetUser = await storage.getUser(req.params.id as string);
      if (!targetUser || targetUser.role !== "sub_admin" || targetUser.createdBy !== sessionUserId) {
        return res.status(404).json({ message: "System account not found" });
      }
      await storage.deleteUser(req.params.id as string);
      res.json({ success: true });
    } catch (error) {
      console.error("Failed to delete system account:", error);
      res.status(500).json({ message: "Failed to delete system account" });
    }
  });

  router.get("/admin/all-users", requireAdminOrSubAdmin, async (req, res) => {
    try {
      const users = await storage.getUsers();
      const filtered = users.filter(u => u.role !== "sub_admin");
      res.json(filtered.map(u => ({ ...u, password: undefined })));
    } catch (error) {
      res.status(500).json({ message: "Failed to get users" });
    }
  });

  router.get("/admin/recently-active-users", requireAdmin, async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 10;
      const recentUsers = await storage.getRecentlyActiveUsers(limit);
      const filtered = recentUsers.filter(u => u.role !== "sub_admin");
      res.json(filtered.map(u => ({ ...u, password: undefined })));
    } catch (error) {
      res.status(500).json({ message: "Failed to get recently active users" });
    }
  });
}

import { Router } from "express";
import { z } from "zod";
import { storage } from "../storage";
import { requireAuth, requireAdmin } from "../middleware/auth";
import { insertNewsSchema } from "@shared/schema";

export function registerNewsRoutes(router: Router) {
  router.get("/news", requireAuth, async (req, res) => {
    try {
      const { type } = req.query;
      let newsItems;
      if (type) {
        newsItems = await storage.getNewsByType(type as string);
      } else {
        newsItems = await storage.getNews();
      }
      res.json(newsItems);
    } catch (error) {
      res.status(500).json({ message: "Failed to get news" });
    }
  });

  router.get("/news/:id", requireAuth, async (req, res) => {
    try {
      const newsItem = await storage.getNewsItem(req.params.id as string);
      if (!newsItem) {
        return res.status(404).json({ message: "News not found" });
      }
      res.json(newsItem);
    } catch (error) {
      res.status(500).json({ message: "Failed to get news item" });
    }
  });

  router.post("/news", requireAdmin, async (req, res) => {
    try {
      const data = insertNewsSchema.parse(req.body);
      
      if (!data.createdBy) {
        data.createdBy = req.session.userId!;
      }
      
      const newsItem = await storage.createNews(data);
      res.json(newsItem);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0].message });
      }
      res.status(500).json({ message: "Failed to create news" });
    }
  });

  router.put("/news/:id", requireAdmin, async (req, res) => {
    try {
      const data = insertNewsSchema.partial().parse(req.body);
      const newsItem = await storage.updateNews(req.params.id as string, data);
      res.json(newsItem);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0].message });
      }
      res.status(500).json({ message: "Failed to update news" });
    }
  });

  router.patch("/news/:id/toggle", requireAdmin, async (req, res) => {
    try {
      const { isActive } = req.body;
      const newsItem = await storage.toggleNewsActive(req.params.id as string, isActive);
      res.json(newsItem);
    } catch (error) {
      res.status(500).json({ message: "Failed to toggle news status" });
    }
  });

  router.delete("/news/:id", requireAdmin, async (req, res) => {
    try {
      await storage.deleteNews(req.params.id as string);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ message: "Failed to delete news" });
    }
  });
}

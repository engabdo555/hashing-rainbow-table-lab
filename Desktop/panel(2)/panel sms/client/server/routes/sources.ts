import { Router } from "express";
import { requireAuth, requireAdmin } from "../middleware/auth";
import { db } from "../db";
import { sources, sourceRanges, smsRanges } from "@shared/schema";
import { eq, desc } from "drizzle-orm";
import { z } from "zod";
import multer from "multer";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

export function registerSourceRoutes(router: Router) {
  // GET all sources with their ranges (for agents)
  router.get("/sources", requireAuth, async (_req, res) => {
    try {
      const allSources = await db.select().from(sources).orderBy(desc(sources.createdAt));
      const result = await Promise.all(allSources.map(async (src) => {
        const ranges = await db
          .select({
            id: sourceRanges.id,
            sourceId: sourceRanges.sourceId,
            rangeId: sourceRanges.rangeId,
            isActive: sourceRanges.isActive,
            deliveryPercentage: sourceRanges.deliveryPercentage,
            rangeName: smsRanges.name,
            rangePrefix: smsRanges.prefix,
            rangePayout: smsRanges.payout,
          })
          .from(sourceRanges)
          .leftJoin(smsRanges, eq(sourceRanges.rangeId, smsRanges.id))
          .where(eq(sourceRanges.sourceId, src.id));
        return { ...src, ranges };
      }));
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: "Failed to get sources" });
    }
  });

  // CREATE source (admin)
  router.post("/admin/sources", requireAdmin, upload.single("image"), async (req, res) => {
    try {
      const schema = z.object({
        name: z.string().min(1),
        description: z.string().optional(),
        counterIncrement: z.coerce.number().int().min(1).default(2),
        counterBase: z.coerce.number().int().min(0).default(0),
        isCounterActive: z.string().optional(),
      });
      const data = schema.parse(req.body);
      let imageData: string | null = null;
      if (req.file) {
        imageData = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
      }
      const [created] = await db.insert(sources).values({
        name: data.name,
        description: data.description || "",
        counterIncrement: data.counterIncrement,
        counterBase: data.counterBase,
        isCounterActive: data.isCounterActive !== "false",
        image: imageData,
      }).returning();
      res.json(created);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.errors[0].message });
      res.status(500).json({ message: "Failed to create source" });
    }
  });

  // TOGGLE counter active (admin)
  router.patch("/admin/sources/:id/counter-toggle", requireAdmin, async (req, res) => {
    try {
      const schema = z.object({ isCounterActive: z.boolean() });
      const { isCounterActive } = schema.parse(req.body);
      const [updated] = await db.update(sources).set({ isCounterActive }).where(eq(sources.id, req.params.id)).returning();
      if (!updated) return res.status(404).json({ message: "Source not found" });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: "Failed to toggle counter" });
    }
  });

  // UPDATE source (admin)
  router.patch("/admin/sources/:id", requireAdmin, upload.single("image"), async (req, res) => {
    try {
      const schema = z.object({
        name: z.string().min(1).optional(),
        description: z.string().optional(),
        counterIncrement: z.coerce.number().int().min(1).optional(),
        counterBase: z.coerce.number().int().min(0).optional(),
        isCounterActive: z.string().optional(),
      });
      const data = schema.parse(req.body);
      const updateData: any = {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.counterIncrement !== undefined && { counterIncrement: data.counterIncrement }),
        ...(data.counterBase !== undefined && { counterBase: data.counterBase }),
        ...(data.isCounterActive !== undefined && { isCounterActive: data.isCounterActive !== "false" }),
      };
      if (req.file) {
        updateData.image = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
      }
      const [updated] = await db.update(sources).set(updateData).where(eq(sources.id, req.params.id)).returning();
      if (!updated) return res.status(404).json({ message: "Source not found" });
      res.json(updated);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.errors[0].message });
      res.status(500).json({ message: "Failed to update source" });
    }
  });

  // DELETE source (admin)
  router.delete("/admin/sources/:id", requireAdmin, async (req, res) => {
    try {
      await db.delete(sources).where(eq(sources.id, req.params.id));
      res.json({ success: true });
    } catch {
      res.status(500).json({ message: "Failed to delete source" });
    }
  });

  // SET ranges for a source (admin) - replaces all existing ranges
  router.put("/admin/sources/:id/ranges", requireAdmin, async (req, res) => {
    try {
      const schema = z.object({
        ranges: z.array(z.object({
          rangeId: z.string(),
          isActive: z.boolean().default(true),
          deliveryPercentage: z.string().default("100"),
        })),
      });
      const { ranges: rangeList } = schema.parse(req.body);
      await db.delete(sourceRanges).where(eq(sourceRanges.sourceId, req.params.id));
      if (rangeList.length > 0) {
        await db.insert(sourceRanges).values(
          rangeList.map(r => ({
            sourceId: req.params.id,
            rangeId: r.rangeId,
            isActive: r.isActive,
            deliveryPercentage: r.deliveryPercentage,
          }))
        );
      }
      res.json({ success: true });
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.errors[0].message });
      res.status(500).json({ message: "Failed to update source ranges" });
    }
  });
}

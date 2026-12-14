/**
 * How a printed sticker looks. The design is stored beside the code and is never part of the signed payload:
 * changing it cannot change who gets paid. The safety line ("check the shop name") is always printed and is
 * deliberately not editable.
 */
import { z } from "zod";

export const STICKER_COLORS = ["green", "ink", "blue", "red", "amber", "purple"] as const;

export const stickerDesign = z.object({
  template: z.enum(["card", "poster", "minimal"]).default("card"),
  color: z.enum(STICKER_COLORS).default("green"),
  headline: z.string().trim().min(1).max(28).regex(/^[\p{L}\p{N} .,'!&?-]+$/u, "Letters, digits, spaces and . , ' ! & ? - only").default("Scan to pay"),
  showTill: z.boolean().default(true),
  size: z.enum(["small", "medium", "large"]).default("medium"),
}).strict();

export type StickerDesign = z.infer<typeof stickerDesign>;

export const DEFAULT_DESIGN: StickerDesign = stickerDesign.parse({});

export const codeName = z.string().trim().min(1).max(40).regex(/^[\p{L}\p{N} .,'&()#/-]+$/u, "Letters, digits, spaces and . , ' & ( ) # / - only");

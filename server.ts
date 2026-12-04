import dotenv from "dotenv";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import type { AestheticProfile, PhotographerLead } from "./types.ts";
import {
  ApiError,
  analyzeAestheticServer,
  findPhotographersServer,
  refineOutreachServer,
  resolveLocationServer,
  reverseGeocodeServer,
} from "./server/gemini.ts";

dotenv.config({ path: ".env.local" });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isNonEmptyString = (val: unknown, maxLength = 2000): val is string =>
  typeof val === "string" && val.trim().length > 0 && val.length <= maxLength;

const asBoundedString = (val: unknown, fallback = "", maxLength = 2000): string =>
  typeof val === "string" ? val.slice(0, maxLength) : fallback;

const asStringArray = (val: unknown, maxItems = 20, maxLen = 200): string[] => {
  if (!Array.isArray(val)) return [];
  return val
    .filter((item): item is string => typeof item === "string")
    .slice(0, maxItems)
    .map((item) => item.slice(0, maxLen));
};

const formatUpstreamErrorMessage = (err: unknown, status: number): string => {
  const rawMessage =
    err instanceof Error && err.message
      ? err.message
      : "An unexpected server error occurred.";

  let parsedMessage = rawMessage;
  let reason = "";
  try {
    const parsed = JSON.parse(rawMessage);
    if (typeof parsed?.error?.message === "string") {
      parsedMessage = parsed.error.message;
    }
    const details = parsed?.error?.details;
    if (Array.isArray(details)) {
      const info = details.find((d: { reason?: unknown }) => typeof d?.reason === "string");
      if (info?.reason) reason = info.reason;
    }
  } catch {
    // Keep rawMessage when not JSON
  }

  if (
    status === 401 ||
    status === 403 ||
    reason === "API_KEY_INVALID" ||
    reason === "ACCESS_TOKEN_TYPE_UNSUPPORTED"
  ) {
    return "Your Gemini API key is not valid for the Gemini API. Please select or update a valid Gemini API key in Settings > Secrets.";
  }

  return parsedMessage;
};

const sendRouteError = (res: express.Response, err: unknown) => {
  const status =
    err instanceof ApiError
      ? err.status
      : typeof err === "object" &&
          err !== null &&
          typeof (err as { status?: unknown }).status === "number" &&
          (err as { status: number }).status >= 400 &&
          (err as { status: number }).status < 600
        ? (err as { status: number }).status
        : 500;

  const message = formatUpstreamErrorMessage(err, status);

  console.error(`[API Error ${status}]`, message);
  res.status(status).json({ error: message });
};

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: "20mb" }));

  app.post("/api/gemini/resolve-location", async (req, res) => {
    try {
      const { query } = req.body ?? {};
      if (typeof query !== "string" || query.length > 200) {
        return res.status(400).json({ error: "Invalid location query." });
      }
      const suggestions = await resolveLocationServer(query);
      return res.json({ suggestions });
    } catch (err) {
      return sendRouteError(res, err);
    }
  });

  app.post("/api/gemini/reverse-geocode", async (req, res) => {
    try {
      const { lat, lng } = req.body ?? {};
      if (
        typeof lat !== "number" ||
        typeof lng !== "number" ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        return res.status(400).json({ error: "Invalid geographic coordinates." });
      }
      const location = await reverseGeocodeServer(lat, lng);
      return res.json({ location });
    } catch (err) {
      return sendRouteError(res, err);
    }
  });

  app.post("/api/gemini/analyze-aesthetic", async (req, res) => {
    try {
      const { description, base64Images } = req.body ?? {};
      if (typeof description !== "string" || description.length > 4000) {
        return res.status(400).json({ error: "Invalid aesthetic description." });
      }
      if (base64Images !== undefined && !Array.isArray(base64Images)) {
        return res.status(400).json({ error: "Invalid reference images payload." });
      }
      const images = Array.isArray(base64Images)
        ? base64Images
            .filter((img: unknown): img is string => typeof img === "string")
            .slice(0, 3)
        : [];
      const profile = await analyzeAestheticServer(description, images);
      return res.json({ profile });
    } catch (err) {
      return sendRouteError(res, err);
    }
  });

  app.post("/api/gemini/find-photographers", async (req, res) => {
    try {
      const { location, eventType, profile, userName, tags, date } = req.body ?? {};
      if (!isNonEmptyString(location, 200) || !isNonEmptyString(eventType, 100)) {
        return res.status(400).json({ error: "Location and event type are required." });
      }
      const safeProfile: AestheticProfile = {
        lighting: asStringArray(profile?.lighting),
        composition: asStringArray(profile?.composition),
        colorPalette: asStringArray(profile?.colorPalette),
        mood: asStringArray(profile?.mood),
        aestheticKeywords: asStringArray(profile?.aestheticKeywords),
      };
      const result = await findPhotographersServer(
        location.trim(),
        eventType.trim(),
        safeProfile,
        asBoundedString(userName, "User A", 120) || "User A",
        asStringArray(tags, 20, 80),
        asBoundedString(date, "TBD", 80) || "TBD"
      );
      return res.json(result);
    } catch (err) {
      return sendRouteError(res, err);
    }
  });

  app.post("/api/gemini/refine-outreach", async (req, res) => {
    try {
      const {
        lead,
        userInstructions,
        specialRequests,
        missingContext,
        userName,
        location,
        eventType,
        date,
        budget,
        additionalNotes,
      } = req.body ?? {};

      if (!lead || typeof lead !== "object" || !isNonEmptyString(lead.name, 200)) {
        return res.status(400).json({ error: "Valid photographer lead is required." });
      }

      const safeMissingContext: Record<string, string> = {};
      if (missingContext && typeof missingContext === "object" && !Array.isArray(missingContext)) {
        for (const [k, v] of Object.entries(missingContext).slice(0, 20)) {
          if (typeof v === "string") {
            safeMissingContext[k.slice(0, 100)] = v.slice(0, 500);
          }
        }
      }

      const safeLead: PhotographerLead = {
        ...(lead as PhotographerLead),
        name: asBoundedString(lead.name, "", 200),
        personalizedSnippet: asBoundedString(lead.personalizedSnippet, "", 4000),
      };

      const message = await refineOutreachServer(
        safeLead,
        asBoundedString(userInstructions, "", 1000),
        asBoundedString(specialRequests, "", 2000),
        safeMissingContext,
        asBoundedString(userName, "User A", 120) || "User A",
        asBoundedString(location, "Location", 200) || "Location",
        asBoundedString(eventType, "Event", 100) || "Event",
        asBoundedString(date, "TBD", 80) || "TBD",
        asBoundedString(budget, "Flexible", 80) || "Flexible",
        asBoundedString(additionalNotes, "", 2000)
      );
      return res.json({ message });
    } catch (err) {
      return sendRouteError(res, err);
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

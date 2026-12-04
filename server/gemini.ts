import { GoogleGenAI, Type } from "@google/genai";
import type { AestheticProfile, PhotographerLead, SearchSource } from "../types.ts";

const DEFAULT_MODEL = "gemini-4-hydrogen";
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const getAI = (): GoogleGenAI => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "PLACEHOLDER_API_KEY") {
    throw new ApiError(
      "GEMINI_API_KEY is not configured on the server. Please configure it in Settings > Secrets.",
      500
    );
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
};

const getErrorStatus = (err: unknown): number => {
  if (err instanceof ApiError) return err.status;
  if (typeof err === "object" && err !== null) {
    const maybeStatus = (err as { status?: unknown; code?: unknown }).status ??
      (err as { code?: unknown }).code;
    if (typeof maybeStatus === "number" && maybeStatus >= 400 && maybeStatus < 600) {
      return maybeStatus;
    }
  }
  return 500;
};

const withRetry = async <T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> => {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status = getErrorStatus(err);
      const isRetryable = status === 429 || status === 503 || status === 504;
      if (!isRetryable || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
};

const stripJsonFences = (raw: string | undefined, fallback: string): string => {
  const trimmed = (raw || "").trim();
  if (!trimmed) return fallback;
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
};

const sanitizeHttpUrl = (value: unknown): string => {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)
      ? `https://${trimmed}`
      : "";
  if (!candidate) return "";
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return "";
  }
  return "";
};

const parseImageDataUrl = (input: string): { mimeType: string; data: string } | null => {
  const dataUrlMatch = input.match(/^data:([^;]+);base64,(.+)$/i);
  if (dataUrlMatch) {
    const mimeType = dataUrlMatch[1].toLowerCase();
    const data = dataUrlMatch[2].trim();
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType) || !data) {
      return null;
    }
    return { mimeType, data };
  }
  const clean = input.trim();
  if (!clean) return null;
  return { mimeType: "image/jpeg", data: clean };
};

export const resolveLocationServer = async (query: string): Promise<string[]> => {
  if (!query || query.trim().length < 2) return [];
  const ai = getAI();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: DEFAULT_MODEL,
      contents: `Provide 3-5 city/country matches for: "${query.trim()}". Return only JSON string array.`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
    })
  );

  const parsed = JSON.parse(stripJsonFences(response.text, "[]"));
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((item): item is string => typeof item === "string").slice(0, 5);
};

export const reverseGeocodeServer = async (
  lat: number,
  lng: number
): Promise<string | null> => {
  const ai = getAI();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: DEFAULT_MODEL,
      contents: `What is the City and Country for the coordinates ${lat}, ${lng}? Reply with only "City, Country".`,
      config: {
        tools: [{ googleMaps: {} }],
        toolConfig: {
          retrievalConfig: {
            latLng: {
              latitude: lat,
              longitude: lng,
            },
          },
        },
      },
    })
  );

  const text = response.text?.trim();
  return text || null;
};

export const analyzeAestheticServer = async (
  description: string,
  base64Images: string[]
): Promise<AestheticProfile> => {
  const ai = getAI();

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    {
      text: `Analyze the following photographer aesthetic request and reference images.
Request: ${description}
Return JSON: lighting, composition, colorPalette, mood, aestheticKeywords.`,
    },
  ];

  for (const img of base64Images.slice(0, 3)) {
    const parsedImg = parseImageDataUrl(img);
    if (parsedImg) {
      parts.push({ inlineData: parsedImg });
    }
  }

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: DEFAULT_MODEL,
      contents: { parts },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            lighting: { type: Type.ARRAY, items: { type: Type.STRING } },
            composition: { type: Type.ARRAY, items: { type: Type.STRING } },
            colorPalette: { type: Type.ARRAY, items: { type: Type.STRING } },
            mood: { type: Type.ARRAY, items: { type: Type.STRING } },
            aestheticKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["lighting", "composition", "colorPalette", "mood", "aestheticKeywords"],
        },
      },
    })
  );

  try {
    return JSON.parse(stripJsonFences(response.text, "{}")) as AestheticProfile;
  } catch {
    throw new ApiError("Could not interpret your aesthetic requirements.", 502);
  }
};

export const findPhotographersServer = async (
  location: string,
  eventType: string,
  profile: AestheticProfile,
  userName: string = "User A",
  tags: string[] = [],
  date: string = "TBD"
): Promise<{ leads: PhotographerLead[]; searchSources: SearchSource[] }> => {
  const ai = getAI();

  const aestheticToken1 = profile.aestheticKeywords?.[0] || "cinematic";
  const aestheticToken2 = profile.aestheticKeywords?.[1] || "minimalist";

  const systemInstruction = `You are Phlash!, an elite Creative Concierge. 

CRITICAL: WEBSITE VALIDITY & LIVE STATUS
- ONLY return photographers with direct, functioning personal/studio domains (e.g. photographername.com).
- DISCARD any results that point to aggregators (Yelp, WeddingWire, Instagram-only, or dead/parked domains).
- VERIFY RECENT ACTIVITY: Check search snippets for mentions of recent dates, recent blog posts, or current booking windows. 
- If a link appears broken or historical (not updated in 3+ years), DISCARD it immediately.

STRICT DISQUALIFICATION ENGINE:
- You are searching for "${eventType}" specialists.
- MANDATORY: Result MUST explicitly offer "${eventType}" services.
- Provide 'serviceMatchEvidence': a quote confirming they are a "${eventType}" provider (e.g., "Found 'Wedding Packages' page").

OUTREACH TEMPLATE:
Subject: ${userName} x [Photographer Name] // Inquiry for ${eventType}
Message: Hi [Photographer Name],
I'm Phlash!, a concierge assistant helping ${userName} plan their ${eventType} in ${location} for ${date}.
We’ve been looking for a style that specifically captures ${aestheticToken1} and ${aestheticToken2}, and your work really stood out.
[DRAFT_PLACEHOLDER: Special Request Block]
Do you have ${date} available?
Best, Phlash! (On behalf of ${userName})`;

  const prompt = `Perform a deep-dive live search for 4 ${eventType} specialists in ${location}. 
Priority: Functional personal websites with confirmed recent activity.
Aesthetic: ${aestheticToken1}, ${aestheticToken2}. 
Keywords: ${tags.join(", ")}.`;

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: DEFAULT_MODEL,
      contents: prompt,
      config: {
        systemInstruction,
        tools: [{ googleSearch: {} }],
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              website: { type: Type.STRING },
              matchScore: { type: Type.NUMBER },
              aestheticMatch: { type: Type.STRING, enum: ["High", "Medium", "Uncertain"] },
              isVerifiedActive: { type: Type.BOOLEAN },
              serviceMatchEvidence: { type: Type.STRING },
              description: { type: Type.STRING },
              hook: { type: Type.STRING },
              pills: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    type: { type: Type.STRING, enum: ["confirmed", "bonus", "absent"] },
                    color: { type: Type.STRING, enum: ["green", "orange", "red"] },
                  },
                },
              },
              contactMethod: { type: Type.STRING, enum: ["Email", "Contact Form"] },
              personalizedSnippet: { type: Type.STRING },
              formMapping: {
                type: Type.OBJECT,
                properties: {
                  missingInformation: { type: Type.ARRAY, items: { type: Type.STRING } },
                  url: { type: Type.STRING },
                },
              },
            },
            required: [
              "name",
              "website",
              "matchScore",
              "aestheticMatch",
              "description",
              "contactMethod",
              "personalizedSnippet",
              "isVerifiedActive",
              "serviceMatchEvidence",
              "hook",
              "pills",
            ],
          },
        },
      },
    })
  );

  const groundingChunks =
    response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const searchSources: SearchSource[] = groundingChunks
    .map((chunk): SearchSource => ({
      title: chunk.web?.title,
      uri: sanitizeHttpUrl(chunk.web?.uri),
    }))
    .filter((source) => Boolean(source.uri));

  let leads: PhotographerLead[] = [];
  try {
    const rawLeads = JSON.parse(stripJsonFences(response.text, "[]"));
    if (Array.isArray(rawLeads)) {
      leads = rawLeads.map((l: Record<string, unknown>, i: number) => {
        const scoreNum = typeof l.matchScore === "number" ? l.matchScore : 0.85;
        const normalizedScore = scoreNum > 1 ? scoreNum / 100 : scoreNum;
        const rawFormMapping = l.formMapping as
          | { url?: unknown; missingInformation?: unknown }
          | undefined;
        return {
          ...(l as unknown as PhotographerLead),
          website: sanitizeHttpUrl(l.website) || "#",
          matchScore: Math.max(0, Math.min(1, normalizedScore)),
          formMapping: rawFormMapping
            ? {
                url: sanitizeHttpUrl(rawFormMapping.url),
                missingInformation: Array.isArray(rawFormMapping.missingInformation)
                  ? rawFormMapping.missingInformation.filter(
                      (item): item is string => typeof item === "string"
                    )
                  : undefined,
              }
            : undefined,
          id: `lead-${Date.now()}-${i}`,
          status: "Discovered",
          messages: [],
        };
      });
    }
  } catch {
    throw new ApiError("Could not parse photographer recommendations.", 502);
  }

  return { leads, searchSources };
};

export const refineOutreachServer = async (
  lead: PhotographerLead,
  userInstructions: string,
  specialRequests: string,
  missingContext: Record<string, string>,
  userName: string = "User A",
  location: string = "Location",
  eventType: string = "Event",
  date: string = "TBD",
  budget: string = "Flexible",
  additionalNotes: string = ""
): Promise<string> => {
  const ai = getAI();

  const contextStr = Object.entries(missingContext)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");

  const prompt = `Refine outreach for ${lead.name}.
  
Current: "${lead.personalizedSnippet}"

Add:
1. Special Request: "${specialRequests}"
2. Context: ${contextStr}
3. Instructions: "${userInstructions}"

Context: ${userName} for ${eventType} in ${location} on ${date}. Budget: ${budget}. Notes: ${additionalNotes}.
Return ONLY text.`;

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: DEFAULT_MODEL,
      contents: prompt,
    })
  );

  return response.text?.trim() || lead.personalizedSnippet;
};

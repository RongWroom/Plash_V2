import { AestheticProfile, PhotographerLead, SearchSource } from "../types";

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errorMessage =
      typeof payload?.error === "string" && payload.error
        ? payload.error
        : `Request failed with status ${response.status}`;
    throw new Error(errorMessage);
  }

  return payload as T;
}

/**
 * Disambiguates a location string into real-world geographic entities.
 */
export const resolveLocation = async (query: string): Promise<string[]> => {
  if (!query || query.length < 2) return [];

  try {
    const data = await postJson<{ suggestions: string[] }>(
      "/api/gemini/resolve-location",
      { query }
    );
    return Array.isArray(data.suggestions) ? data.suggestions : [];
  } catch (e) {
    console.error("Location resolution failed", e);
    return [];
  }
};

/**
 * Converts lat/lng into a readable city string via the server.
 */
export const reverseGeocode = async (
  lat: number,
  lng: number
): Promise<string | null> => {
  try {
    const data = await postJson<{ location: string | null }>(
      "/api/gemini/reverse-geocode",
      { lat, lng }
    );
    return data.location ?? null;
  } catch (e) {
    console.error("Reverse geocoding failed", e);
    return null;
  }
};

export const analyzeAesthetic = async (
  description: string,
  base64Images: string[]
): Promise<AestheticProfile> => {
  const data = await postJson<{ profile: AestheticProfile }>(
    "/api/gemini/analyze-aesthetic",
    { description, base64Images }
  );
  return data.profile;
};

/**
 * Finds photographers with service verification filter and live link check via the server.
 */
export const findPhotographers = async (
  location: string,
  eventType: string,
  profile: AestheticProfile,
  userName: string = "User A",
  tags: string[] = [],
  date: string = "TBD"
): Promise<{ leads: PhotographerLead[]; searchSources: SearchSource[] }> => {
  return postJson<{ leads: PhotographerLead[]; searchSources: SearchSource[] }>(
    "/api/gemini/find-photographers",
    { location, eventType, profile, userName, tags, date }
  );
};

export const refineOutreach = async (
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
  const data = await postJson<{ message: string }>(
    "/api/gemini/refine-outreach",
    {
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
    }
  );
  return data.message || lead.personalizedSnippet;
};
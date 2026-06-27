const DEFAULT_BASE_URL = "https://social.start-win.fr";

export class SocialApiClient {
  constructor({ apiKey, baseUrl = DEFAULT_BASE_URL } = {}) {
    const key = String(apiKey ?? process.env.SOCIAL_API_KEY ?? "").trim();
    if (!key) {
      throw new Error("SOCIAL_API_KEY est requis.");
    }
    this.apiKey = key;
    this.baseUrl = String(baseUrl ?? process.env.SOCIAL_API_BASE ?? DEFAULT_BASE_URL).replace(/\/$/, "");
  }

  async request(method, path, body) {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = payload?.error ?? `Erreur HTTP ${response.status}`;
      throw new Error(message);
    }
    return payload;
  }

  listConnections() {
    return this.request("GET", "/api/v1/connections");
  }

  createPost(body) {
    return this.request("POST", "/api/v1/posts", body);
  }

  uploadMedia(body) {
    return this.request("POST", "/api/v1/media", body);
  }

  listScheduledPosts({ limit } = {}) {
    const params = new URLSearchParams();
    if (limit) params.set("limit", String(limit));
    const query = params.toString();
    return this.request("GET", `/api/v1/posts/scheduled${query ? `?${query}` : ""}`);
  }

  getScheduledPost(id) {
    return this.request("GET", `/api/v1/posts/scheduled/${encodeURIComponent(id)}`);
  }

  cancelScheduledPost(id) {
    return this.request("DELETE", `/api/v1/posts/scheduled/${encodeURIComponent(id)}`);
  }

  getPostHistory({ limit, search } = {}) {
    const params = new URLSearchParams();
    if (limit) params.set("limit", String(limit));
    if (search) params.set("q", search);
    const query = params.toString();
    return this.request("GET", `/api/v1/posts/history${query ? `?${query}` : ""}`);
  }

  suggestOptimalSlots({ networks, timezone } = {}) {
    const params = new URLSearchParams();
    if (networks?.length) params.set("networks", networks.join(","));
    if (timezone) params.set("timezone", timezone);
    const query = params.toString();
    return this.request("GET", `/api/v1/posts/optimal-slots${query ? `?${query}` : ""}`);
  }
}

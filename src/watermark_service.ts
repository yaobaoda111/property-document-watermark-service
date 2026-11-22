import { z } from "zod";

export type MaintenanceRequest = {
  requestId: string;
  tenantName: string;
  documentBase64: string;
  externalShare: boolean;
};

type Envelope<T> = { ok: boolean; data?: T; error?: { code?: string; message?: string }; metadata?: unknown };

class InfraiError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const apiKey = process.env.INFRAI_API_KEY;
const baseUrl = process.env.INFRAI_BASE_URL ?? "https://api.infrai.cc";
const bucket = process.env.INFRAI_BUCKET ?? "property-documents";
const maintenanceRequestSchema = z.object({
  requestId: z.string().min(1),
  tenantName: z.string().min(1),
  documentBase64: z.string().min(1),
  externalShare: z.boolean(),
});

async function request<T>(path: string, body?: unknown, method = "POST"): Promise<T> {
  if (!apiKey) throw new Error("INFRAI_API_KEY is required");
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const envelope = await response.json() as Envelope<T>;
    if (envelope.ok) return envelope.data as T;
    if (response.status === 429 && attempt < 3) {
      const retryAfter = Number(response.headers.get("retry-after") ?? "0");
      const delay = retryAfter > 0 ? retryAfter * 1000 : 250 * (2 ** attempt);
      await new Promise((resolve) => setTimeout(resolve, delay));
      continue;
    }
    throw new InfraiError(envelope.error?.code ?? "unknown", envelope.error?.message ?? "Infrai request rejected", response.status);
  }
  throw new Error("request retries exhausted");
}

export function watermarkLabel(input: Pick<MaintenanceRequest, "tenantName" | "requestId">): string {
  return `PRIVATE | ${input.tenantName} | maintenance ${input.requestId}`;
}

export async function watermarkAndShare(input: MaintenanceRequest): Promise<{ downloadUrl: string; label: string }> {
  maintenanceRequestSchema.parse(input);
  if (!input.externalShare) throw new Error("externalShare must be true for a shared copy");
  const label = watermarkLabel(input);
  // pdf.watermark is the single document transformation in this workflow.
  const watermarked = await request<{ url: string }>("/v1/pdf/watermark", {
    pdf: input.documentBase64,
    text: label,
    opacity: 0.22,
    position: "center",
  });
  const pdfResponse = await fetch(watermarked.url);
  if (!pdfResponse.ok) throw new Error(`Watermarked PDF download failed: HTTP ${pdfResponse.status}`);
  const pdf = await pdfResponse.arrayBuffer();
  const signed = await request<{ url: string }>(`/v1/storage/object/presign/${encodeURIComponent(bucket)}/${encodeURIComponent(input.requestId + ".pdf")}`, {
    op: "put",
    expires_seconds: 300,
    content_type: "application/pdf",
    idempotency_key: input.requestId,
  });
  const upload = await fetch(signed.url, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: pdf });
  if (!upload.ok) throw new Error(`PDF upload failed: HTTP ${upload.status}`);
  const download = await request<{ url: string }>(`/v1/storage/object/presign/${encodeURIComponent(bucket)}/${encodeURIComponent(input.requestId + ".pdf")}`, {
    op: "get",
    expires_seconds: 300,
    response_disposition: "attachment",
  });
  return { downloadUrl: download.url, label };
}

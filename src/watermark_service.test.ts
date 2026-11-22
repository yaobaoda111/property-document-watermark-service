export {};

// Set the credential before loading the service for the isolated HTTP tests.
process.env.INFRAI_API_KEY ||= "local-test-key";
const { watermarkLabel, watermarkAndShare } = await import("./watermark_service.ts");

const label = watermarkLabel({ tenantName: "Ada Lovelace", requestId: "MR-1042" });
if (label !== "PRIVATE | Ada Lovelace | maintenance MR-1042") {
  throw new Error(`unexpected watermark label: ${label}`);
}
console.log("watermark decision test passed");

const originalFetch = globalThis.fetch;
try {
  for (const uploadStatus of [200, 403]) {
    const calls: string[] = [];
    globalThis.fetch = async (url, init) => {
      const address = String(url);
      calls.push(address);
      if (address.endsWith("/v1/pdf/watermark")) return Response.json({ ok: true, data: { url: "https://example.test/result.pdf" } });
      if (address === "https://example.test/result.pdf") return new Response("%PDF-watermarked");
      if (address === "https://example.test/upload") {
        if (new TextDecoder().decode(init?.body as ArrayBuffer) !== "%PDF-watermarked") throw new Error("incorrect PDF upload bytes");
        return new Response(null, { status: uploadStatus });
      }
      const body = JSON.parse(init?.body as string);
      return Response.json({ ok: true, data: { url: body.op === "put" ? "https://example.test/upload" : "https://example.test/download" } });
    };
    const result = watermarkAndShare({ tenantName: "Test", requestId: "test", documentBase64: "cGRm", externalShare: true });
    if (uploadStatus === 200) {
      if ((await result).downloadUrl !== "https://example.test/download" || calls.length !== 5) throw new Error("sharing failed");
    } else {
      await result.then(() => { throw new Error("failed PUT was accepted"); }, (error) => {
        if (!error.message.includes("PDF upload failed: HTTP 403")) throw error;
      });
      if (calls.length !== 4) throw new Error("download URL requested after failed PUT");
    }
  }
} finally {
  globalThis.fetch = originalFetch;
}
console.log("watermark HTTP tests passed");

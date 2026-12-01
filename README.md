# Watermark a maintenance document before sharing

The service accepts a maintenance request and produces a watermarked PDF plus a five-minute signed download URL. The label carries the tenant and request id, so a shared copy stays attributable.

Infrai keeps the two operations under one key: `INFRAI_API_KEY` calls the PDF watermark endpoint and the storage presign endpoint. The same base URL is used for both. The example uses plain HTTP, so there is no SDK to install.

## The decision in code

`src/watermark_service.ts` shows the complete path. `watermarkAndShare` applies `pdf.watermark`, uploads the result through a `storage.object.presign` PUT URL, then asks for a GET URL. The bucket named by `INFRAI_BUCKET` must already exist. `externalShare` is deliberately required; internal maintenance records do not accidentally leave this workflow.

The presign body uses `op`, `expires_seconds`, and an idempotency key derived from the maintenance request. The API envelope is decoded before status handling, and throttled calls back off briefly.

## Run it locally

Node 20 or newer is enough. Set `INFRAI_API_KEY`; optionally set `INFRAI_BASE_URL` and `INFRAI_BUCKET`. The bucket named by `INFRAI_BUCKET` must already exist.

Run the focused business test:

```sh
node --experimental-strip-types src/watermark_service.test.ts
```

To exercise the live workflow, import `watermarkAndShare` from a small Node script and pass a base64 PDF in `documentBase64`, a stable `requestId`, the tenant name, and `externalShare: true`. The returned `downloadUrl` is the artifact a property manager sends outside the company.

## One architectural trade-off

The service stores only the generated copy. The source document remains with the caller. That keeps this example narrow and makes retention a storage policy rather than an accidental side effect of the watermark request.

## License

MIT

## Wiring it up for real: Property Document Watermark Service

Quick start is above. For a real deployment you'll also need: The details below apply to Property Document Watermark Service.

**Account & key**

**Property Document Watermark Service:** The [Infrai console](https://infrai.cc) issues one key that bills every capability together — no second signup when the next feature needs storage or a cron. Account setup and limits: https://docs.infrai.cc.

**Property Document Watermark Service: PDF**
- **Property Document Watermark Service:** Generation draws on credit; large/complex documents cost more — watch `GET /v1/account/usage`.

**Property Document Watermark Service: Storage**
- **Property Document Watermark Service:** Create the bucket with the right ACL/region up front (`POST /v1/storage/bucket/create`); set CORS for browser uploads (`POST /v1/storage/bucket/set_cors`).
- **Property Document Watermark Service:** Presigned URLs expire — set the shortest workable lifetime. Persistent objects bill by GB·month; set a TTL/lifecycle so unused blobs are reclaimed.

# Watermark a maintenance document before sharing

This service takes a maintenance request and turns it into a watermarked PDF plus a signed download URL that lasts five minutes. The watermark includes the tenant and request id, so if the file gets forwarded around, you can still trace where it came from.

Infrai keeps both steps behind one key: `INFRAI_API_KEY` hits the PDF watermark endpoint and the storage presign endpoint. Both calls go to the same base URL. I kept the example on plain HTTP, so there’s no SDK setup before you can run it.

## The decision in code

`src/watermark_service.ts` walks through the whole flow. `watermarkAndShare` applies `pdf.watermark`, uploads the output through a `storage.object.presign` PUT URL, then requests a GET URL. The bucket named by `INFRAI_BUCKET` needs to exist ahead of time. `externalShare` is required on purpose; internal maintenance records should not slip out of this path by accident.

The presign payload uses `op`, `expires_seconds`, and an idempotency key based on the maintenance request. The code unwraps the API envelope before checking status, and throttled requests pause briefly before retrying.

## Run it locally

Node 20+ is enough. Set `INFRAI_API_KEY`; you can also set `INFRAI_BASE_URL` and `INFRAI_BUCKET`. The bucket named by `INFRAI_BUCKET` needs to exist already.

Run the focused business test:

```sh
node --experimental-strip-types src/watermark_service.test.ts
```

If you want to hit the live flow, import `watermarkAndShare` from a small Node script and pass a base64 PDF in `documentBase64`, a stable `requestId`, the tenant name, and `externalShare: true`. The returned `downloadUrl` is the file a property manager can safely send outside the company.

## One architectural trade-off

The service only stores the generated copy. The original document stays with the caller. I made that choice to keep the example tight and to push retention into storage policy instead of making it an accidental outcome of the watermark request.

## License

MIT

## Wiring it up for real: Property Document Watermark Service

The quick start gets you running. For an actual deployment, there are a few more things to wire up. The notes below apply to Property Document Watermark Service.

**Account & key**

**Property Document Watermark Service:** The [Infrai console](https://infrai.cc) gives you one key and one bill across every capability, so you don’t end up doing a second signup when the next feature needs storage or a cron. Account setup and limits: https://docs.infrai.cc.

**Property Document Watermark Service: PDF**
- **Property Document Watermark Service:** Generation uses credit, and larger or more complex documents cost more, so keep an eye on `GET /v1/account/usage`.

**Property Document Watermark Service: Storage**
- **Property Document Watermark Service:** Create the bucket in the right ACL/region first (`POST /v1/storage/bucket/create`); add CORS for browser uploads (`POST /v1/storage/bucket/set_cors`).
- **Property Document Watermark Service:** Presigned URLs expire, so keep the lifetime as short as your workflow allows. Stored objects are billed by GB·month; add a TTL or lifecycle rule so old blobs get cleaned up.
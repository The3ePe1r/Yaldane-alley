# Cinema storage: Cloudflare R2

The cinema video bytes are stored in a private Cloudflare R2 bucket. Supabase remains the metadata/state store; Vercel only authorizes the mayor and signs short-lived R2 requests. Browser uploads and playback do not proxy video bytes through Vercel.

## Create the bucket and credentials

1. In Cloudflare Dashboard, open **R2 Object Storage** and create a private Standard bucket named `yaldane-cinema`.
2. Open **Manage R2 API Tokens** and create S3 credentials scoped to this bucket with **Object Read & Write** permissions. Keep the Access Key ID and Secret Access Key private.
3. Copy the Cloudflare Account ID from the R2 overview.

## Vercel environment variables

Add these encrypted variables to the `yaldane-alley` Vercel project for both **Production** and **Preview**:

- `R2_ACCOUNT_ID`: Cloudflare account ID
- `R2_ACCESS_KEY_ID`: R2 S3 Access Key ID
- `R2_SECRET_ACCESS_KEY`: R2 S3 Secret Access Key
- `R2_BUCKET_NAME`: `yaldane-cinema`

Redeploy after adding them. Never put these credentials in browser code or commit them to Git.

## Bucket CORS

In the bucket's Settings > CORS Policy, configure:

```json
[
  {
    "AllowedOrigins": [
      "https://yaldane.ir",
      "https://yaldane-alley.vercel.app"
    ],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["Content-Type", "Range", "If-Range"],
    "ExposeHeaders": [
      "ETag",
      "Content-Length",
      "Content-Range",
      "Accept-Ranges"
    ],
    "MaxAgeSeconds": 3600
  }
]
```

Add the exact preview origin only if browser testing from that preview is needed.

## Request flow

- `POST /api/cinema` with `uploadUrl`: existing server-side player token validation and mayor authorization run first; a 15-minute R2 presigned PUT URL is returned.
- Browser sends the file directly to R2 with the signed `Content-Type`; Vercel never receives the file bytes.
- `complete`: the API verifies object size and MIME type with R2 `HeadObject`, then marks the existing Supabase movie metadata row ready.
- Playback: only an online player currently inside the cinema receives a 15-minute presigned R2 GET URL. Browser video requests can use HTTP Range for seeking.
- Delete: the API deletes the R2 object and then the existing Supabase metadata row.

Supabase continues to store player state, movie metadata and authorization-related data. Existing player accounts and cinema state are not migrated or deleted by this change.

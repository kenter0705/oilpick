# OILPICK secure API (Cloudflare Workers)

GitHub Pages cannot store private API keys. This Worker proxies Opinet over HTTPS.

## Deploy
1. Cloudflare dashboard → Workers & Pages → Create Worker, name it \`oilpick-api\`.
2. Paste \`worker.js\` and deploy. Or use Wrangler.
3. Settings → Variables and Secrets → Add secret: \`OPINET_API_KEY\` (the Opinet credential; do not store it in GitHub).
4. Optionally set \`ALLOWED_ORIGIN\` to \`https://kenter0705.github.io\`.
5. Open \`https://<YOUR-WORKER>.workers.dev/api/health\`; expected: \`opinetConfigured:true\`.
6. In the OILPICK website, enter the public Worker URL (no key) into the API server field, then click Connect.

### Endpoints
- GET \`/api/health\`
- GET \`/api/prices/average\`
- GET \`/api/prices/lowest?fuel=gasoline|diesel|premium|kerosene|lpg\`

Worker protects the secret from being embedded in shipped JavaScript. CORS is a browser policy, not authentication or quota protection. Add Cloudflare rate limits, WAF and restricted routes before scaling. The public Worker URL is not a secret.

### Kakao
Kakao JavaScript SDK keys are necessarily transmitted to browser clients and cannot be truly secret there. Restrict allowed domains to \`https://kenter0705.github.io\`. Never put the REST or Native key in client-side code. For Kakao REST API, add a Worker secret \`KAKAO_REST_API_KEY\` and implement server-side proxy endpoints after validating usage.

### Important
This is code only. Deployment, provider credentials, quota/rate limits, and live API responses have not been verified. If a REST API credential has been pasted into chats or public artifacts, consider rotating it.

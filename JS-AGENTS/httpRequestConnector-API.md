# HTTP Request Connector – API Reference
"agentId": "http-request-connector"
**Port:** `3039` | **Base URL:** `http://localhost:3039`

Use this connector when the orchestrator needs to call any HTTP/HTTPS endpoint directly, or any GET, POST, etc api:i.e. hitting a REST API without spinning up a full browser. Think of it as `curl` accessible over HTTP to do api calls.

---

## Quick Reference

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/request` | Execute a single HTTP request |
| POST | `/batch` | Execute up to 20 requests sequentially |
| POST | `/probe` | Reachability check for up to 10 URLs (no body parse, parallel) |

---

## Endpoints

POST /request

Does one api call and returns the full response. Use this for calling an api or getting response of a url or when testing a localhost api. It acts like a curl tool for apis.

Sample Payload:
```json
{
  "url":      "https://api.example.com/users",
  "method":   "POST",
  "headers":  { "Authorization": "Bearer abc123", "X-Custom": "value" },
  "body":     { "name": "Alice", "role": "admin" },
  "timeout":  10000,
  "rawBody":  false
}
```

| Field | Type | Required | Default | Notes |
|-------|------|----------|---------|-------|
| `url` | string | ✅ | — | Full URL including protocol |
| `method` | string | — | `GET` | GET, POST, PUT, PATCH, DELETE |
| `headers` | object | — | `{}` | Merged with auto-set `Content-Type` / `Content-Length` |
| `body` | object \| string | — | — | Object → serialised as JSON; string → sent as-is |
| `timeout` | number | — | `30000` | Milliseconds before request is aborted |
| `rawBody` | boolean | — | `false` | `true` = skip JSON parsing, always return raw string |

Sample Response:
```json
{
  "status": 200,
  "message": "Request completed",
  "request": {
    "url": "https://api.example.com/users",
    "method": "POST",
    "headers": { "Authorization": "Bearer abc123" }
  },
  "response": {
    "statusCode": 201,
    "statusMessage": "Created",
    "headers": { "content-type": "application/json", "x-request-id": "abc" },
    "body": { "id": 42, "name": "Alice" },
    "rawBody": "{\"id\":42,\"name\":\"Alice\"}",
    "contentType": "application/json",
    "elapsedMs": 134
  }
}
```

`body` is auto-parsed as JSON when the response `Content-Type` is `application/json`. For all other types (HTML, plain text, XML) `body` and `rawBody` are both the raw string.
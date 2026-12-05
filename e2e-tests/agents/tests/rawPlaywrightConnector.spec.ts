import { test, expect } from '@playwright/test';

const baseURL = 'http://127.0.0.1:3036';

function parseExecutionResult(body: unknown): any {
  const response = body as { success: boolean; result: string };
  return typeof response.result === 'string'
    ? JSON.parse(response.result)
    : response.result;
}

test.describe.serial('Raw Playwright Connector API', () => {
  test('GET / returns usage information and example', async ({ request }) => {
    const response = await request.get(`${baseURL}/`);

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/json');

    const body = await response.json();
    expect(body.usage.endpoint).toBe('POST /execute');
    expect(body.usage.contentType).toContain('text/plain');
    expect(body.usage.body_json).toEqual({ code: 'Your raw Playwright JS code' });
    expect(body.example_code).toContain('createDriver()');
  });

  test('GET /health reports the connector is up', async ({ request }) => {
    const response = await request.get(`${baseURL}/health`);

    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({
      status: 'UP',
      version: '1.0',
      port: 3036,
    });
  });

  test('GET /apidoc returns the markdown API documentation', async ({ request }) => {
    const response = await request.get(`${baseURL}/apidoc`);

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/markdown');

    const body = await response.text();
    expect(body).toContain('Raw Playwright Connector - Agent API Docs');
    expect(body).toContain('POST http://localhost:3036/execute');
  });

  test('POST /execute accepts a JSON code payload and runs Playwright', async ({ request }) => {
    const code = `
const driver = await createDriver();
await driver.get('https://cloud-pc-templates.com');
const title = await driver.getTitle();
await driver.quit();
let results = { title };
return results;
`;

    const response = await request.post(`${baseURL}/execute`, {
      data: { code },
    });

    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);

    const result = parseExecutionResult(body);
    expect(typeof result.title).toBe('string');
    expect(result.title).toBe('Cloud Pc Templates');
    expect(result.title.length).toBeGreaterThan(0);
  });

  test('POST /execute accepts a plain-text code payload', async ({ request }) => {
    const code = `
const driver = await createDriver(false);
await driver.get('data:text/html,<html><head><title>Plain Text</title></head></html>');
const title = await driver.getTitle();
await driver.quit();
let results = { title };
return results;
`;

    const response = await request.post(`${baseURL}/execute`, {
      headers: { 'content-type': 'text/plain' },
      data: code,
    });

    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);

    const result = parseExecutionResult(body);
    expect(result.title).toBe('Plain Text');
  });

  test('POST /execute rejects a JSON payload without code', async ({ request }) => {
    const response = await request.post(`${baseURL}/execute`, {
      data: {},
    });

    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({
      success: false,
      error: 'No code provided. Send raw JS code as text/plain or JSON { "code": "..." }',
    });
  });

  test('POST /execute rejects an empty plain-text payload', async ({ request }) => {
    const response = await request.post(`${baseURL}/execute`, {
      headers: { 'content-type': 'text/plain' },
      data: '',
    });

    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({
      success: false,
      error: 'No code provided. Send raw JS code as text/plain or JSON { "code": "..." }',
    });
  });

  test('POST /execute reports a sandboxed execution error in out.txt', async ({ request }) => {
    const response = await request.post(`${baseURL}/execute`, {
      data: { code: `throw new Error('intentional test failure');` },
    });

    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);

    const result = parseExecutionResult(body);
    expect(result.error).toBe('intentional test failure');
  });

  test('GET /insights tracks root and execute API hits', async ({ request }) => {
    const beforeResponse = await request.get(`${baseURL}/insights`);
    expect(beforeResponse.status()).toBe(200);
    const before = await beforeResponse.json();

    await request.get(`${baseURL}/`);
    await request.post(`${baseURL}/execute`, {
      data: {},
    });

    const afterResponse = await request.get(`${baseURL}/insights`);
    expect(afterResponse.status()).toBe(200);
    const after = await afterResponse.json();

    expect(after.apiHitCounts['GET /']).toBeGreaterThan(before.apiHitCounts['GET /']);
    expect(after.apiHitCounts['POST /execute']).toBeGreaterThan(before.apiHitCounts['POST /execute']);
  });

  test('OPTIONS /execute supports CORS preflight', async ({ request }) => {
    const response = await request.fetch(`${baseURL}/execute`, {
      method: 'OPTIONS',
      headers: {
        origin: 'http://example.test',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    });

    expect(response.status()).toBe(204);
    expect(response.headers()['access-control-allow-origin']).toBe('*');
    expect(response.headers()['access-control-allow-methods']).toContain('POST');
  });
});

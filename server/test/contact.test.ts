import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { app as honoApp } from '../../functions/app.ts';
import { createContactRouter, ContactPayload } from '../routes/contact.ts';
import { resetRateLimitsForTests as resetExpressLimits } from '../lib/rate-limit.ts';
import { resetRateLimitsForTests as resetEdgeLimits } from '../../functions/lib/rate-limit.ts';

describe('SITEPOINT Direct Contact Email Route (Hono & Express)', () => {
  test('Hono /api/contact exists (does not return 404 API route not found) and validates input', async () => {
    resetEdgeLimits();
    const res = await honoApp.request('http://localhost/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Aksh',
        email: 'bad-email',
        message: 'Checking route registration',
      }),
    });
    assert.equal(res.status, 400);
    const data = (await res.json()) as any;
    assert.equal(data.code, 'INVALID_EMAIL');
  });

  test('Hono /api/contact returns 503 EMAIL_NOT_CONFIGURED instead of 404 when no RESEND_API_KEY is bound', async () => {
    resetEdgeLimits();
    const res = await honoApp.request(
      'http://localhost/api/contact',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Aksh Bhayani',
          email: 'visitor@example.com',
          company: 'Apex Builders',
          message: 'Would like a walkthrough for four active sites.',
        }),
      },
      {}
    );
    assert.equal(res.status, 503);
    const data = (await res.json()) as any;
    assert.equal(data.code, 'EMAIL_NOT_CONFIGURED');
  });

  test('Express /api/contact sanitizes HTML, strips header injection chars, traps honeypot, and rate-limits', async () => {
    resetExpressLimits();
    const captures: ContactPayload[] = [];
    const app = express();
    app.use(express.json());
    app.use(
      '/api',
      createContactRouter(async (payload) => {
        captures.push(payload);
        return { provider: 'custom' };
      })
    );

    const server = app.listen(0);
    const addr = server.address() as any;
    const url = `http://127.0.0.1:${addr.port}/api/contact`;

    try {
      const botRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Spam Bot',
          email: 'bot@example.com',
          message: 'Spam link inside body',
          website: 'https://spam.example.com',
        }),
      });
      assert.equal(botRes.status, 200);
      assert.equal(captures.length, 0);

      const okRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Ravi\r\nBcc:evil@example.com',
          email: 'ravi@builders.com',
          company: '<b>Tower 4</b>',
          message: 'Need setup help <script>alert(1)</script>',
        }),
      });
      assert.equal(okRes.status, 200);
      assert.equal(captures.length, 1);
      const sent = captures[0];
      assert.ok(!sent.subject.includes('\r') && !sent.subject.includes('\n'));
      assert.ok(!sent.html.includes('<script>'));
      assert.ok(sent.html.includes('&lt;script&gt;'));
      assert.ok(sent.html.includes('&lt;b&gt;Tower 4&lt;/b&gt;'));

      for (let i = 0; i < 3; i++) {
        await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'X', email: 'bad', message: 'short' }),
        });
      }
      const limitedRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'X', email: 'bad', message: 'short' }),
      });
      assert.equal(limitedRes.status, 429);
    } finally {
      server.close();
    }
  });
});

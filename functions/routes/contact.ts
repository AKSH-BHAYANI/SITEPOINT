/**
 * SITEPOINT — Cloudflare Pages Functions Direct Contact Email Route (Hono)
 * Uses native fetch() so it runs cleanly on Cloudflare Workers & Node runtimes.
 */

import { Hono } from 'hono';
import { AppEnv } from '../lib/types.ts';
import { checkRateLimitAsync, getClientIp, CONTACT_RATE_LIMITS } from '../lib/rate-limit.ts';
import { getEnvValue } from '../lib/super-admin-auth.ts';
import { normalizeEnvConfigValue } from '../lib/url.ts';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DEFAULT_RECIPIENT = 'akshbhayani23@gmail.com';

function stripHeaderControls(input: string): string {
  return input.replace(/[\r\n\t]+/g, ' ').trim();
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildEmailContent(name: string, email: string, company: string, message: string) {
  const safeSubjectCompany = company ? ` (${company})` : '';
  const subject = stripHeaderControls(`SITEPOINT Inquiry from ${name}${safeSubjectCompany}`);

  const textLines = [
    `New message sent from the SITEPOINT website:`,
    ``,
    `Name: ${name}`,
    `Email: ${email}`,
    company ? `Company / Site: ${company}` : null,
    ``,
    `Message:`,
    message,
  ].filter((line): line is string => line !== null);

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; background: #0B0B0F; color: #F4F4F5; border: 1px solid #262632; border-radius: 12px; overflow: hidden;">
      <div style="height: 3px; background: linear-gradient(90deg, #EA580C, #F97316, #FDBA74);"></div>
      <div style="padding: 24px 28px;">
        <p style="margin: 0 0 6px; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #FB923C; font-weight: 700;">SITEPOINT Website Inquiry</p>
        <h2 style="margin: 0 0 18px; font-size: 20px; color: #FFFFFF;">New message from ${escapeHtml(name)}</h2>
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 13px;">
          <tr>
            <td style="padding: 6px 0; color: #A1A1AA; width: 120px;">From</td>
            <td style="padding: 6px 0; color: #FFFFFF; font-weight: 600;">${escapeHtml(name)}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #A1A1AA;">Reply Email</td>
            <td style="padding: 6px 0; color: #FB923C;">${escapeHtml(email)}</td>
          </tr>
          ${
            company
              ? `<tr>
                  <td style="padding: 6px 0; color: #A1A1AA;">Company / Site</td>
                  <td style="padding: 6px 0; color: #FFFFFF;">${escapeHtml(company)}</td>
                </tr>`
              : ''
          }
        </table>
        <div style="padding: 16px; background: #14141A; border: 1px solid #262632; border-radius: 8px; font-size: 14px; line-height: 1.6; color: #E4E4E7; white-space: pre-wrap;">${escapeHtml(message)}</div>
      </div>
    </div>
  `;

  return { subject, text: textLines.join('\n'), html };
}

export const contactRoute = new Hono<AppEnv>();

contactRoute.post('/contact', async (c) => {
  try {
    const clientIp = getClientIp(c.req.raw.headers);
    const rate = await checkRateLimitAsync('contact:submit', clientIp, CONTACT_RATE_LIMITS.SUBMIT, c.env);
    if (!rate.allowed) {
      c.header('Retry-After', String(rate.retryAfterSeconds));
      return c.json(
        {
          error: 'Too many messages sent from this device. Please wait a bit and try again.',
          code: 'RATE_LIMITED',
        },
        429
      );
    }

    const body = await c.req.json().catch(() => ({}));

    // Hidden honeypot catches automated spam bots quietly
    if (typeof body.website === 'string' && body.website.trim().length > 0) {
      return c.json({ sent: true }, 200);
    }

    const rawName = typeof body.name === 'string' ? stripHeaderControls(body.name) : '';
    const rawEmail = typeof body.email === 'string' ? stripHeaderControls(body.email).toLowerCase() : '';
    const rawCompany = typeof body.company === 'string' ? stripHeaderControls(body.company) : '';
    const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';

    if (rawName.length < 2 || rawName.length > 100) {
      return c.json(
        {
          error: 'Please enter your name (2 to 100 characters).',
          code: 'INVALID_NAME',
        },
        400
      );
    }

    if (!EMAIL_REGEX.test(rawEmail) || rawEmail.length > 254) {
      return c.json(
        {
          error: 'Please enter a valid email address so we can reply to you.',
          code: 'INVALID_EMAIL',
        },
        400
      );
    }

    if (rawCompany.length > 120) {
      return c.json(
        {
          error: 'Company or site name must be under 120 characters.',
          code: 'INVALID_COMPANY',
        },
        400
      );
    }

    if (rawMessage.length < 10 || rawMessage.length > 3000) {
      return c.json(
        {
          error: 'Please write a message between 10 and 3,000 characters.',
          code: 'INVALID_MESSAGE',
        },
        400
      );
    }

    const resendKey = normalizeEnvConfigValue(getEnvValue('RESEND_API_KEY', c.env));
    if (!resendKey) {
      return c.json(
        {
          error:
            'Direct mail is not configured on this deployment yet — add RESEND_API_KEY in environment secrets to deliver messages straight to the inbox.',
          code: 'EMAIL_NOT_CONFIGURED',
        },
        503
      );
    }

    const recipientEnv = normalizeEnvConfigValue(getEnvValue('CONTACT_TO_EMAIL', c.env));
    const recipient =
      recipientEnv && EMAIL_REGEX.test(recipientEnv) ? recipientEnv : DEFAULT_RECIPIENT;
    const fromEmail =
      normalizeEnvConfigValue(getEnvValue('CONTACT_FROM_EMAIL', c.env)) ||
      'SITEPOINT <onboarding@resend.dev>';

    const { subject, text, html } = buildEmailContent(rawName, rawEmail, rawCompany, rawMessage);

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [recipient],
        reply_to: rawEmail,
        subject,
        text,
        html,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => 'Unknown error');
      console.error(`[SITEPOINT Contact] Resend error (${response.status}):`, errText.slice(0, 200));
      const userMessage =
        response.status === 401
          ? 'RESEND_API_KEY was rejected (invalid or pasted incorrectly). Check your re_ key in environment secrets.'
          : response.status === 403
          ? 'Resend test sender (onboarding@resend.dev) can only send to the email registered on your Resend account, or verify a custom domain in Resend.'
          : 'Could not send your message right now. Please try again in a moment or call us directly.';
      return c.json(
        {
          error: userMessage,
          code: response.status === 401 || response.status === 403 ? 'EMAIL_PROVIDER_REJECTED' : 'EMAIL_SEND_FAILED',
        },
        502
      );
    }

    return c.json(
      {
        sent: true,
        message: 'Message sent! We will get back to you shortly.',
      },
      200
    );
  } catch (error: any) {
    console.error('[SITEPOINT Contact] Failed to send inquiry email:', error?.message || 'Unknown error');
    return c.json(
      {
        error: 'Could not send your message right now. Please try again in a moment or call us directly.',
        code: 'EMAIL_SEND_FAILED',
      },
      502
    );
  }
});

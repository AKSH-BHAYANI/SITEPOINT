/**
 * SITEPOINT — Direct Website Contact Email Route
 * Sends contact form messages straight to the configured inbox from the server
 * (Resend HTTPS API or SMTP via nodemailer) without opening the user's mail app.
 */

import { Router, Request, Response } from 'express';
import nodemailer from 'nodemailer';
import { checkRateLimit, getExpressClientIp, CONTACT_RATE_LIMITS } from '../lib/rate-limit.ts';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DEFAULT_RECIPIENT = 'akshbhayani23@gmail.com';

export interface ContactPayload {
  name: string;
  email: string;
  company: string;
  message: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}

export type ContactSender = (payload: ContactPayload) => Promise<{ provider: 'resend' | 'smtp' | 'custom' }>;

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

async function sendViaConfiguredTransport(payload: ContactPayload): Promise<{ provider: 'resend' | 'smtp' }> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const fromEmail = process.env.CONTACT_FROM_EMAIL?.trim() || 'SITEPOINT <onboarding@resend.dev>';
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [payload.to],
        reply_to: payload.email,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => 'Unknown error');
      console.error(`[SITEPOINT Contact] Resend error (${response.status}):`, errText.slice(0, 200));
      throw new Error('EMAIL_SEND_FAILED');
    }

    return { provider: 'resend' };
  }

  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  if (smtpUser && smtpPass) {
    const smtpHost = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
    const rawPort = Number(process.env.SMTP_PORT || '465');
    const smtpPort = Number.isFinite(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 465;
    const secure =
      process.env.SMTP_SECURE !== undefined
        ? process.env.SMTP_SECURE === 'true'
        : smtpPort === 465;
    const fromEmail = process.env.CONTACT_FROM_EMAIL?.trim() || `"SITEPOINT Website" <${smtpUser}>`;

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    await transporter.sendMail({
      from: fromEmail,
      to: payload.to,
      replyTo: payload.email,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    });

    return { provider: 'smtp' };
  }

  const notConfiguredError = new Error('EMAIL_NOT_CONFIGURED');
  throw notConfiguredError;
}

export function isContactEmailConfigured(): boolean {
  return Boolean(
    process.env.RESEND_API_KEY?.trim() ||
      (process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim())
  );
}

export function createContactRouter(customSender?: ContactSender): Router {
  const router = Router();

  router.post('/contact', async (req: Request, res: Response) => {
    try {
      const clientIp = getExpressClientIp(req);
      const rate = checkRateLimit('contact:submit', clientIp, CONTACT_RATE_LIMITS.SUBMIT);
      if (!rate.allowed) {
        res.setHeader('Retry-After', String(rate.retryAfterSeconds));
        return res.status(429).json({
          error: 'Too many messages sent from this device. Please wait a bit and try again.',
          code: 'RATE_LIMITED',
        });
      }

      const body = req.body || {};

      // Hidden honeypot catches automated spam bots quietly
      if (typeof body.website === 'string' && body.website.trim().length > 0) {
        return res.status(200).json({ sent: true });
      }

      const rawName = typeof body.name === 'string' ? stripHeaderControls(body.name) : '';
      const rawEmail = typeof body.email === 'string' ? stripHeaderControls(body.email).toLowerCase() : '';
      const rawCompany = typeof body.company === 'string' ? stripHeaderControls(body.company) : '';
      const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';

      if (rawName.length < 2 || rawName.length > 100) {
        return res.status(400).json({
          error: 'Please enter your name (2 to 100 characters).',
          code: 'INVALID_NAME',
        });
      }

      if (!EMAIL_REGEX.test(rawEmail) || rawEmail.length > 254) {
        return res.status(400).json({
          error: 'Please enter a valid email address so we can reply to you.',
          code: 'INVALID_EMAIL',
        });
      }

      if (rawCompany.length > 120) {
        return res.status(400).json({
          error: 'Company or site name must be under 120 characters.',
          code: 'INVALID_COMPANY',
        });
      }

      if (rawMessage.length < 10 || rawMessage.length > 3000) {
        return res.status(400).json({
          error: 'Please write a message between 10 and 3,000 characters.',
          code: 'INVALID_MESSAGE',
        });
      }

      const recipientEnv = process.env.CONTACT_TO_EMAIL?.trim();
      const recipient =
        recipientEnv && EMAIL_REGEX.test(recipientEnv) ? recipientEnv : DEFAULT_RECIPIENT;

      const { subject, text, html } = buildEmailContent(rawName, rawEmail, rawCompany, rawMessage);
      const sender = customSender || sendViaConfiguredTransport;

      await sender({
        name: rawName,
        email: rawEmail,
        company: rawCompany,
        message: rawMessage,
        to: recipient,
        subject,
        text,
        html,
      });

      return res.status(200).json({
        sent: true,
        message: 'Message sent! We will get back to you shortly.',
      });
    } catch (error: any) {
      if (error?.message === 'EMAIL_NOT_CONFIGURED') {
        return res.status(503).json({
          error:
            'Direct mail is almost ready — add SMTP_USER & SMTP_PASS (e.g., a Gmail App Password) or RESEND_API_KEY in server Secrets to deliver messages automatically.',
          code: 'EMAIL_NOT_CONFIGURED',
        });
      }

      console.error('[SITEPOINT Contact] Failed to send inquiry email:', error?.message || 'Unknown error');
      return res.status(502).json({
        error: 'Could not send your message right now. Please try again in a moment or call us directly.',
        code: 'EMAIL_SEND_FAILED',
      });
    }
  });

  return router;
}

export const contactRouter = createContactRouter();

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

function normalizeEnvValue(raw?: string): string {
  if (typeof raw !== 'string') return '';
  let trimmed = raw.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    const quote = trimmed[0];
    if (trimmed.indexOf(quote, 1) === trimmed.length - 1) {
      trimmed = trimmed.slice(1, -1).trim();
    }
  }
  return trimmed;
}

class ContactDeliveryError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  constructor(code: string, message: string, statusCode: number = 502) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
  }
}

async function sendViaConfiguredTransport(payload: ContactPayload): Promise<{ provider: 'resend' | 'smtp' }> {
  const resendKey = normalizeEnvValue(process.env.RESEND_API_KEY);
  const smtpUser = normalizeEnvValue(process.env.SMTP_USER);
  const rawSmtpPass = normalizeEnvValue(process.env.SMTP_PASS);
  const hasSmtp = Boolean(smtpUser && rawSmtpPass);

  let resendFailure: ContactDeliveryError | null = null;

  if (resendKey) {
    const fromEmail = normalizeEnvValue(process.env.CONTACT_FROM_EMAIL) || 'SITEPOINT <onboarding@resend.dev>';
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

    if (response.ok) {
      return { provider: 'resend' };
    }

    const errText = await response.text().catch(() => 'Unknown error');
    console.error(`[SITEPOINT Contact] Resend error (${response.status}):`, errText.slice(0, 200));

    if (response.status === 401) {
      resendFailure = new ContactDeliveryError(
        'EMAIL_PROVIDER_REJECTED',
        'RESEND_API_KEY was rejected (invalid or pasted incorrectly). Remove extra quotes/spaces or generate a fresh key starting with re_.',
        502
      );
    } else if (response.status === 403) {
      resendFailure = new ContactDeliveryError(
        'EMAIL_PROVIDER_REJECTED',
        'Resend test sender (onboarding@resend.dev) can only send to the email address you signed into Resend with. Either sign up on Resend using akshbhayani23@gmail.com or verify a custom domain in Resend.',
        502
      );
    } else {
      resendFailure = new ContactDeliveryError(
        'EMAIL_SEND_FAILED',
        'Could not send your message via Resend right now. Please try again in a moment or call us directly.',
        502
      );
    }

    if (!hasSmtp) {
      throw resendFailure;
    }
  }

  if (hasSmtp) {
    const smtpHost = normalizeEnvValue(process.env.SMTP_HOST) || 'smtp.gmail.com';
    // Gmail App Passwords are displayed in 4-char space-separated groups; strip spaces for Gmail.
    const smtpPass = smtpHost.toLowerCase().includes('gmail.com')
      ? rawSmtpPass.replace(/\s+/g, '')
      : rawSmtpPass;

    const explicitPort = normalizeEnvValue(process.env.SMTP_PORT);
    const rawPort = Number(explicitPort || '465');
    const smtpPort = Number.isFinite(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 465;
    const explicitSecure = normalizeEnvValue(process.env.SMTP_SECURE);
    const secure = explicitSecure ? explicitSecure === 'true' : smtpPort === 465;
    const fromEmail = normalizeEnvValue(process.env.CONTACT_FROM_EMAIL) || `"SITEPOINT Website" <${smtpUser}>`;

    const attemptSend = async (port: number, useTls: boolean) => {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port,
        secure: useTls,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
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
    };

    try {
      await attemptSend(smtpPort, secure);
    } catch (err: any) {
      const isAuthErr = err?.code === 'EAUTH' || err?.responseCode === 535 || err?.responseCode === 534;
      if (isAuthErr) {
        console.error('[SITEPOINT Contact] SMTP authentication failed:', err?.responseCode || err?.code);
        throw new ContactDeliveryError(
          'EMAIL_AUTH_FAILED',
          'Email login failed on the server — make sure SMTP_USER matches your Gmail address and SMTP_PASS is a 16-character Google App Password.',
          502
        );
      }

      // If default port 465 failed with a network/TLS timeout, fall back to 587 STARTTLS once
      if (!explicitPort && smtpPort === 465) {
        try {
          await attemptSend(587, false);
          return { provider: 'smtp' };
        } catch (fallbackErr: any) {
          console.error('[SITEPOINT Contact] SMTP 587 fallback failed:', fallbackErr?.code || fallbackErr?.message);
          throw fallbackErr;
        }
      }
      throw err;
    }

    return { provider: 'smtp' };
  }

  throw new ContactDeliveryError(
    'EMAIL_NOT_CONFIGURED',
    'Direct mail is almost ready — add SMTP_USER & SMTP_PASS (e.g., a Gmail App Password) or RESEND_API_KEY in server Secrets to deliver messages automatically.',
    503
  );
}

export function isContactEmailConfigured(): boolean {
  return Boolean(
    normalizeEnvValue(process.env.RESEND_API_KEY) ||
      (normalizeEnvValue(process.env.SMTP_USER) && normalizeEnvValue(process.env.SMTP_PASS))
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

      const recipientEnv = normalizeEnvValue(process.env.CONTACT_TO_EMAIL);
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
      if (error instanceof ContactDeliveryError) {
        return res.status(error.statusCode).json({
          error: error.message,
          code: error.code,
        });
      }

      console.error('[SITEPOINT Contact] Failed to send inquiry email:', error?.code || error?.message || 'Unknown error');
      return res.status(502).json({
        error: 'Could not send your message right now. Please try again in a moment or call us directly.',
        code: 'EMAIL_SEND_FAILED',
      });
    }
  });

  return router;
}

export const contactRouter = createContactRouter();

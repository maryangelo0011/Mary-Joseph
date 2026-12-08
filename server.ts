import 'dotenv/config';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSmtpTransporter,
  DEFAULT_RECIPIENT_EMAIL,
  isValidEmail,
  sendInquiryEmail,
  type ContactInquiry,
  type SmtpConfig,
} from './lib/inquiry-email.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const envPort = process.env.PORT;
const nginxPort = process.env.NGINX_PORT;
const resolvedPort =
  envPort && nginxPort && envPort === nginxPort
    ? Number(process.env.DEFAULT_APP_PORT || 3000)
    : Number(envPort || process.env.DEFAULT_APP_PORT || 3000);

const isProduction = process.env.NODE_ENV === 'production';
const INQUIRIES_DIR = path.join(__dirname, 'data');
const INQUIRIES_FILE = path.join(INQUIRIES_DIR, 'inquiries.json');
function stripWrappingQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function getSmtpConfig(): { config: SmtpConfig | null; missing: string[] } {
  const host = stripWrappingQuotes(process.env.SMTP_HOST || '');
  const user = stripWrappingQuotes(process.env.SMTP_USER || '').trim();
  const rawPass = stripWrappingQuotes(process.env.SMTP_PASS || '');
  const pass = host.toLowerCase().includes('gmail.com')
    ? rawPass.replace(/\s+/g, '')
    : rawPass;
  const rawPort = stripWrappingQuotes(process.env.SMTP_PORT || '');
  const rawSecure = stripWrappingQuotes(process.env.SMTP_SECURE || '').toLowerCase();
  const recipientEmail =
    stripWrappingQuotes(process.env.CONTACT_RECIPIENT_EMAIL || DEFAULT_RECIPIENT_EMAIL) ||
    DEFAULT_RECIPIENT_EMAIL;

  const missing: string[] = [];
  if (!host) missing.push('SMTP_HOST');
  if (!user) missing.push('SMTP_USER');
  if (!pass) missing.push('SMTP_PASS');

  if (missing.length > 0) {
    return { config: null, missing };
  }

  const parsedPort = rawPort ? Number(rawPort) : rawSecure === 'false' ? 587 : 465;
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 465;
  const secure =
    port === 465 ? true : port === 587 ? false : rawSecure ? rawSecure === 'true' : false;
  const from =
    stripWrappingQuotes(process.env.SMTP_FROM || '') ||
    `"Moses Community Architect" <${user}>`;

  return {
    config: {
      host,
      port,
      secure,
      user,
      pass,
      from,
      recipientEmail,
    },
    missing: [],
  };
}

async function persistInquiry(inquiry: ContactInquiry): Promise<void> {
  await fs.mkdir(INQUIRIES_DIR, { recursive: true });
  let existing: ContactInquiry[] = [];
  try {
    const raw = await fs.readFile(INQUIRIES_FILE, 'utf-8');
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      existing = parsed as ContactInquiry[];
    }
  } catch {
    existing = [];
  }
  existing.push(inquiry);
  await fs.writeFile(INQUIRIES_FILE, JSON.stringify(existing, null, 2), 'utf-8');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', async (req, res) => {
    const { config, missing } = getSmtpConfig();
    if (req.query.verify === '1' && config) {
      try {
        await createSmtpTransporter(config).verify();
        res.json({
          status: 'ok',
          service: 'moses-community-architect',
          smtpConfigured: true,
          smtpVerified: true,
          host: config.host,
          port: config.port,
          secure: config.secure,
          passLength: config.pass.length,
        });
        return;
      } catch (err) {
        res.json({
          status: 'ok',
          service: 'moses-community-architect',
          smtpConfigured: true,
          smtpVerified: false,
          host: config.host,
          port: config.port,
          secure: config.secure,
          passLength: config.pass.length,
          smtpError: err instanceof Error ? err.message : 'Verification failed',
        });
        return;
      }
    }
    res.json({
      status: 'ok',
      service: 'moses-community-architect',
      smtpConfigured: Boolean(config),
      missingSmtpVars: missing.length > 0 ? missing : undefined,
    });
  });

  app.post('/api/contact', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
      const email = typeof body.email === 'string' ? body.email.trim() : '';
      const service = typeof body.service === 'string' ? body.service.trim() : '';
      const projectDetails =
        typeof body.projectDetails === 'string' ? body.projectDetails.trim() : '';
      const source =
        typeof body.source === 'string' && body.source.trim()
          ? body.source.trim()
          : 'Project Inquiry Form';

      if (!fullName || fullName.length < 2) {
        res.status(400).json({ error: 'Please enter your full name.' });
        return;
      }

      if (!email || !isValidEmail(email)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }

      if (!service) {
        res.status(400).json({ error: 'Please select a service.' });
        return;
      }

      if (!projectDetails || projectDetails.length < 10) {
        res.status(400).json({
          error: 'Please share a few details about your project (at least 10 characters).',
        });
        return;
      }

      const inquiry: ContactInquiry = {
        id: `inq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        fullName,
        email,
        service,
        projectDetails,
        source,
        submittedAt: new Date().toISOString(),
      };

      await persistInquiry(inquiry);

      const { config: smtpConfig, missing } = getSmtpConfig();
      let emailSent = false;
      let smtpDeliveryWarning = false;

      if (smtpConfig) {
        try {
          await sendInquiryEmail(smtpConfig, inquiry);
          emailSent = true;
        } catch (smtpError) {
          smtpDeliveryWarning = true;
          const errMessage =
            smtpError instanceof Error ? smtpError.message : 'Unknown SMTP error';
          if (errMessage.includes('535') || errMessage.toLowerCase().includes('invalid login')) {
            console.log(
              `[Contact] Saved inquiry ${inquiry.id} locally (SMTP login pending valid App Password for ${smtpConfig.user}).`
            );
          } else {
            console.log(
              `[Contact] Saved inquiry ${inquiry.id} locally (SMTP delivery skipped: ${errMessage}).`
            );
          }
        }
      } else {
        console.log(
          `[Contact] Saved inquiry ${inquiry.id} locally (awaiting SMTP variables: ${missing.join(', ')}).`
        );
      }

      const webhookUrl = process.env.CONTACT_WEBHOOK_URL;
      if (webhookUrl) {
        try {
          await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(inquiry),
          });
        } catch {
          // Inquiry is already persisted locally.
        }
      }

      res.status(201).json({
        success: true,
        emailSent,
        id: inquiry.id,
        submittedAt: inquiry.submittedAt,
        message: emailSent
          ? `Your project inquiry has been sent directly to ${smtpConfig?.recipientEmail || DEFAULT_RECIPIENT_EMAIL}.`
          : smtpDeliveryWarning
            ? `Your inquiry has been saved, though automated email delivery is currently unavailable. Please click "Open in Email App" below to send a copy directly to ${DEFAULT_RECIPIENT_EMAIL}.`
            : `Your inquiry has been saved. Automated email delivery to ${DEFAULT_RECIPIENT_EMAIL} will activate once SMTP settings are added on the server.`,
      });
    } catch {
      res.status(500).json({
        error: 'Unable to process your inquiry right now. Please email mosesautomations@gmail.com directly.',
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : undefined,
        watch: disableHmr ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(resolvedPort, '0.0.0.0', () => {
    console.log(`Moses Community Architect server running on http://0.0.0.0:${resolvedPort}`);
    const { config: smtpConfig, missing } = getSmtpConfig();
    if (smtpConfig) {
      createSmtpTransporter(smtpConfig)
        .verify()
        .then(() => {
          console.log(
            `SMTP verified (${smtpConfig.host}:${smtpConfig.port}) -> delivering inquiries to ${smtpConfig.recipientEmail}`
          );
        })
        .catch((err) => {
          console.log(
            `[SMTP] Verification paused until credentials are accepted (${err instanceof Error ? err.message : 'auth check failed'}).`
          );
        });
    } else {
      console.log(
        `SMTP delivery inactive until environment variables are configured (${missing.join(', ')}).`
      );
    }
  });
}

startServer();

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import nodemailer from 'nodemailer';
import {CONFIGURED_SOURCES, discoverInnovations} from './server/discovery.ts';
import {
  EMAIL_REGEX,
  type DeliveryResult,
  type PythonFileEntry,
} from './src/shared/radar.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const PYTHON_BUNDLE_ALLOWLIST: Array<{
  filename: PythonFileEntry['filename'];
  description: string;
}> = [
  {
    filename: 'app.py',
    description:
      'Complete Streamlit app: discovery, filtering, 10-field analysis, HTML newsletter, and Gmail SMTP sending.',
  },
  {
    filename: 'requirements.txt',
    description: 'All Python library dependencies.',
  },
  {
    filename: 'README.md',
    description:
      'Setup instructions, Gmail App Password guide, and step-by-step usage documentation.',
  },
];

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit: '2mb'}));

  // API: list configured sources (metadata only, no network call)
  app.get('/api/sources', (_req, res) => {
    res.json({
      sources: CONFIGURED_SOURCES.map((s) => ({
        name: s.name,
        kind: s.kind,
        homepage: s.homepage,
        defaultIndustry: s.defaultIndustry,
      })),
    });
  });

  // API: run live innovation discovery across all configured public sources
  app.post('/api/discover', async (req, res) => {
    try {
      const requestedCount = Number(req.body?.targetCount ?? 12);
      const safeSender =
        typeof req.body?.senderEmail === 'string' &&
        EMAIL_REGEX.test(req.body.senderEmail.trim())
          ? req.body.senderEmail.trim()
          : '';
      const result = await discoverInnovations(requestedCount, safeSender);
      res.json(result);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to complete discovery.';
      res.status(500).json({error: msg});
    }
  });

  // API: send individualized HTML newsletter emails via Gmail SMTP (port 587 STARTTLS)
  // Credentials are used strictly in-flight and never stored or logged.
  app.post('/api/send-newsletter', async (req, res) => {
    const senderEmail =
      typeof req.body?.senderEmail === 'string'
        ? req.body.senderEmail.trim().toLowerCase()
        : '';
    const appPassword =
      typeof req.body?.appPassword === 'string'
        ? req.body.appPassword.replace(/\s+/g, '').trim()
        : '';
    const subject =
      typeof req.body?.subject === 'string'
        ? req.body.subject.trim().slice(0, 180)
        : 'Innovation Radar';
    const htmlBody =
      typeof req.body?.html === 'string' ? req.body.html : '';
    const textBody =
      typeof req.body?.text === 'string' ? req.body.text : '';
    const rawRecipients: unknown[] = Array.isArray(req.body?.recipients)
      ? req.body.recipients
      : [];

    if (!EMAIL_REGEX.test(senderEmail)) {
      res.status(400).json({error: 'Please enter a valid Gmail address.'});
      return;
    }
    if (appPassword.length < 8) {
      res.status(400).json({
        error: 'Please enter your Gmail App Password (16 characters).',
      });
      return;
    }
    if (!htmlBody) {
      res.status(400).json({
        error: 'No newsletter content available. Fetch innovations first.',
      });
      return;
    }

    const recipients = Array.from(
      new Set(
        rawRecipients
          .filter((r): r is string => typeof r === 'string')
          .map((r) => r.trim().toLowerCase())
          .filter((r) => EMAIL_REGEX.test(r)),
      ),
    ).slice(0, 200);

    if (recipients.length === 0) {
      res.status(400).json({
        error: 'Add at least one valid subscriber email address.',
      });
      return;
    }

    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 587,
      secure: false,
      requireTLS: true,
      auth: {
        user: senderEmail,
        pass: appPassword,
      },
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 20000,
    });

    try {
      await transporter.verify();
    } catch (err) {
      const code = (err as {responseCode?: number})?.responseCode;
      const isAuth = code === 535 || code === 534;
      const fatalError = isAuth
        ? 'Gmail rejected the address or App Password. Verify 2-Step Verification is enabled and use a 16-character Gmail App Password.'
        : 'Could not connect to smtp.gmail.com:587 over STARTTLS. Verify outbound SMTP access and try again.';
      res.json({
        succeeded: [],
        failed: recipients.map((email) => ({
          email,
          reason: isAuth ? 'Authentication failed' : 'SMTP connection failed',
        })),
        results: recipients.map((email) => ({
          email,
          status: 'failed',
          reason: isAuth ? 'Authentication failed' : 'SMTP connection failed',
        })),
        fatalError,
      });
      transporter.close();
      return;
    }

    const succeeded: string[] = [];
    const failed: Array<{email: string; reason: string}> = [];
    const results: DeliveryResult[] = [];

    try {
      for (const recipient of recipients) {
        try {
          await transporter.sendMail({
            from: `Innovation Radar <${senderEmail}>`,
            to: recipient,
            replyTo: senderEmail,
            subject,
            text: textBody,
            html: htmlBody,
          });
          succeeded.push(recipient);
          results.push({email: recipient, status: 'sent'});
        } catch (err) {
          const reason =
            err instanceof Error
              ? err.message.slice(0, 140)
              : 'Delivery error';
          failed.push({email: recipient, reason});
          results.push({email: recipient, status: 'failed', reason});
        }
      }
    } finally {
      transporter.close();
    }

    res.json({succeeded, failed, results});
  });

  // API: safely expose allowlisted Python Streamlit deliverables for preview/download
  app.get('/api/python-bundle', (_req, res) => {
    const baseDir = path.resolve(__dirname);
    const files: PythonFileEntry[] = [];

    for (const entry of PYTHON_BUNDLE_ALLOWLIST) {
      const resolved = path.resolve(baseDir, entry.filename);
      if (!resolved.startsWith(baseDir + path.sep)) {
        continue;
      }
      if (!fs.existsSync(resolved)) {
        continue;
      }
      const content = fs.readFileSync(resolved, 'utf-8');
      files.push({
        filename: entry.filename,
        description: entry.description,
        content,
        sizeBytes: Buffer.byteLength(content, 'utf-8'),
      });
    }

    res.json({files});
  });

  if (!isProduction) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Innovation Radar listening on http://localhost:${PORT}`);
  });
}

createApp();

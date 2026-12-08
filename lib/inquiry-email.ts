import nodemailer from 'nodemailer';

export const DEFAULT_RECIPIENT_EMAIL = 'mosesautomations@gmail.com';

export interface ContactInquiry {
  id: string;
  fullName: string;
  email: string;
  service: string;
  projectDetails: string;
  source: string;
  submittedAt: string;
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  recipientEmail: string;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function sanitizeHeader(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function createSmtpTransporter(config: SmtpConfig) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 12_000,
    auth: {
      user: config.user,
      pass: config.pass,
    },
  });
}

export async function sendInquiryEmail(config: SmtpConfig, inquiry: ContactInquiry): Promise<void> {
  const transporter = createSmtpTransporter(config);

  const safeFullName = sanitizeHeader(inquiry.fullName);
  const safeEmail = sanitizeHeader(inquiry.email);
  const safeService = sanitizeHeader(inquiry.service);

  const textBody = [
    'New Project Inquiry — Moses Community Architect',
    '================================================',
    `Reference ID: ${inquiry.id}`,
    `Submitted At: ${inquiry.submittedAt}`,
    `Form Source:  ${inquiry.source}`,
    '',
    `Full Name:    ${inquiry.fullName}`,
    `Client Email: ${inquiry.email}`,
    `Service:      ${inquiry.service}`,
    '',
    'Project Details:',
    inquiry.projectDetails,
  ].join('\n');

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #071426; color: #FFFFFF; padding: 32px 20px;">
      <div style="max-width: 620px; margin: 0 auto; background-color: #0B1D38; border: 1px solid rgba(101,169,255,0.28); border-radius: 16px; overflow: hidden;">
        <div style="background: linear-gradient(135deg, #071426 0%, #102B54 100%); padding: 24px 28px; border-bottom: 1px solid rgba(255,255,255,0.12);">
          <p style="margin: 0; font-size: 12px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: #65A9FF;">
            Moses Community Architect
          </p>
          <h1 style="margin: 8px 0 0; font-size: 22px; font-weight: 800; color: #FFFFFF;">
            New Project Inquiry Received
          </h1>
        </div>
        <div style="padding: 28px;">
          <table role="presentation" style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
            <tr>
              <td style="padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,0.1); color: #65A9FF; font-size: 13px; font-weight: 700; width: 150px;">Client Name</td>
              <td style="padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,0.1); color: #FFFFFF; font-size: 15px; font-weight: 700;">${escapeHtml(inquiry.fullName)}</td>
            </tr>
            <tr>
              <td style="padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,0.1); color: #65A9FF; font-size: 13px; font-weight: 700;">Client Email</td>
              <td style="padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,0.1); color: #FFFFFF; font-size: 15px; font-weight: 700;">
                <a href="mailto:${escapeHtml(inquiry.email)}" style="color: #65A9FF; text-decoration: none;">${escapeHtml(inquiry.email)}</a>
              </td>
            </tr>
            <tr>
              <td style="padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,0.1); color: #65A9FF; font-size: 13px; font-weight: 700;">Service Required</td>
              <td style="padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,0.1); color: #FFFFFF; font-size: 15px; font-weight: 700;">${escapeHtml(inquiry.service)}</td>
            </tr>
            <tr>
              <td style="padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,0.1); color: #65A9FF; font-size: 13px; font-weight: 700;">Form Source</td>
              <td style="padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,0.1); color: #DCE5F0; font-size: 14px; font-weight: 600;">${escapeHtml(inquiry.source)}</td>
            </tr>
            <tr>
              <td style="padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,0.1); color: #65A9FF; font-size: 13px; font-weight: 700;">Reference ID</td>
              <td style="padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,0.1); color: #DCE5F0; font-size: 14px; font-family: monospace;">${escapeHtml(inquiry.id)}</td>
            </tr>
          </table>

          <div style="background-color: #071426; border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; padding: 18px;">
            <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: #65A9FF;">
              Project Details
            </p>
            <p style="margin: 0; font-size: 15px; line-height: 1.65; color: #DCE5F0; white-space: pre-wrap;">${escapeHtml(inquiry.projectDetails)}</p>
          </div>

          <p style="margin: 20px 0 0; font-size: 13px; color: #DCE5F0;">
            Reply directly to this email to respond to <strong>${escapeHtml(inquiry.fullName)}</strong> (${escapeHtml(inquiry.email)}).
          </p>
        </div>
      </div>
    </div>
  `;

  await transporter.sendMail({
    from: config.from,
    to: config.recipientEmail,
    replyTo: { name: safeFullName, address: safeEmail },
    subject: `[Project Inquiry] ${safeService} — ${safeFullName}`,
    text: textBody,
    html: htmlBody,
  });
}

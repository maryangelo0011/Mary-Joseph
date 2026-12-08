import { randomUUID } from 'node:crypto';
import type { FormSubmittedEvent } from '@netlify/functions';
import { DEFAULT_RECIPIENT_EMAIL, isValidEmail, sendInquiryEmail } from '../../lib/inquiry-email.ts';

export default {
  async formSubmitted({ data }: FormSubmittedEvent) {
    if (data['form-name'] && data['form-name'] !== 'project-inquiry') return;

    const source = data.source?.trim();
    if (source !== 'Project Inquiry Form' && !source?.startsWith('Project Inquiry Form (Similar to: ')) return;

    const fullName = data.fullName?.trim();
    const email = data.email?.trim();
    const service = data.service?.trim();
    const projectDetails = data.projectDetails?.trim();
    if (!fullName || !email || !isValidEmail(email) || !service || !projectDetails) return;

    const password = process.env.SMTP_PASS?.replace(/\s+/g, '');
    if (!password) {
      console.warn('Branded inquiry email is unavailable: Gmail App Password is not configured.');
      return;
    }

    try {
      await sendInquiryEmail({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        user: DEFAULT_RECIPIENT_EMAIL,
        pass: password,
        from: `"Moses Community Architect" <${DEFAULT_RECIPIENT_EMAIL}>`,
        recipientEmail: DEFAULT_RECIPIENT_EMAIL,
      }, {
        id: `inq_${randomUUID()}`,
        fullName,
        email,
        service,
        projectDetails,
        source,
        submittedAt: new Date().toISOString(),
      });
    } catch {
      throw new Error('Gmail did not accept the branded inquiry email. The submission remains in Netlify Forms.');
    }
  },
};

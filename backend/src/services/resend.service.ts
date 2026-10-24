import { Resend } from 'resend';
const apiKey = process.env.RESEND_API_KEY?.trim() || '';
const fromEmail = process.env.FROM_EMAIL?.trim() || '';
const configured = apiKey.startsWith('re_') && !/your|placeholder|xxxx|example/i.test(apiKey) && Boolean(fromEmail);
const resend = configured ? new Resend(apiKey) : null;
if (!configured) console.warn('Resend is not configured. Email delivery is disabled; message content will not be logged.');

export async function sendEmail(to: string, subject: string, html: string): Promise<boolean> {
  if (!resend) {
    console.warn('Email was not sent because Resend credentials or FROM_EMAIL are not configured.');
    return false;
  }
  try {
    const { data, error } = await resend.emails.send({ from: fromEmail, to, subject, html });
    if (error) { console.error('Resend API rejected the email:', error.message); return false; }
    console.log(`Email sent successfully via Resend. ID: ${data?.id}`);
    return true;
  } catch (err) {
    console.error('Resend email request failed:', err instanceof Error ? err.message : 'Unknown provider error');
    return false;
  }
}

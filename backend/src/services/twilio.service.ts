import twilio from 'twilio';
const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim() || '';
const authToken = process.env.TWILIO_AUTH_TOKEN?.trim() || '';
const fromPhone = process.env.TWILIO_PHONE_NUMBER?.trim() || '';
const fromWhatsApp = process.env.TWILIO_WHATSAPP_NUMBER?.trim() || '';
const validPhone = (value: string) => /^\+?[1-9]\d{7,14}$/.test(value);
const configured = /^AC[\da-f]{32}$/i.test(accountSid) && Boolean(authToken) && !/your|placeholder|xxxx/i.test(authToken);
const client = configured ? twilio(accountSid, authToken) : null;
if (!configured) console.warn('Twilio credentials are not configured. Voice and WhatsApp delivery are disabled.');

function escapeXml(value: string): string {
  const entities: Record<string, string> = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' };
  return value.replace(/[<>&"']/g, (ch) => entities[ch] || ch);
}
export async function sendWhatsApp(to: string, message: string): Promise<boolean> {
  const sender = fromWhatsApp.replace(/^whatsapp:/i, '');
  const recipient = to.replace(/^whatsapp:/i, '');
  if (!client || !validPhone(sender) || !validPhone(recipient)) {
    console.warn('WhatsApp message was not sent: Twilio credentials, sender, or destination are missing or invalid.');
    return false;
  }
  try {
    const result = await client.messages.create({ body: message, from: `whatsapp:${sender}`, to: `whatsapp:${recipient}` });
    console.log(`WhatsApp message sent successfully via Twilio. SID: ${result.sid}`);
    return true;
  } catch (err) {
    console.error('Twilio WhatsApp request failed:', err instanceof Error ? err.message : 'Unknown provider error');
    return false;
  }
}
export async function sendSms(to: string, message: string): Promise<boolean> {
  const recipient = to.replace(/^whatsapp:/i, '');
  if (!client || !validPhone(fromPhone) || !validPhone(recipient)) {
    console.warn('SMS was not sent: Twilio credentials, sender, or destination are missing or invalid.');
    return false;
  }
  try {
    const result = await client.messages.create({ body: message, from: fromPhone, to: recipient });
    console.log(`SMS sent successfully via Twilio. SID: ${result.sid}`);
    return true;
  } catch (err) {
    console.error('Twilio SMS request failed:', err instanceof Error ? err.message : 'Unknown provider error');
    return false;
  }
}
export async function triggerVoiceCall(to: string, message: string): Promise<boolean> {
  if (!client || !validPhone(fromPhone) || !validPhone(to)) {
    console.warn('Voice call was not placed: Twilio credentials, sender, or destination are missing or invalid.');
    return false;
  }
  try {
    const twiml = `<Response><Say voice="alice">${escapeXml(message)}</Say></Response>`;
    const result = await client.calls.create({ twiml, to, from: fromPhone });
    console.log(`Voice call triggered successfully via Twilio. SID: ${result.sid}`);
    return true;
  } catch (err) {
    console.error('Twilio voice call request failed:', err instanceof Error ? err.message : 'Unknown provider error');
    return false;
  }
}

import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
const enabled = (key: string) => process.env[key]?.trim().toLowerCase() === 'true';
const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phoneOk = /^\+?[1-9]\d{7,14}$/;

async function main() {
  if (!enabled('RUN_INTEGRATION_TESTS')) {
    console.error('No provider requests sent. Set RUN_INTEGRATION_TESTS=true to explicitly enable tests.');
    process.exitCode = 1; return;
  }
  const testEmail = enabled('TEST_RESEND');
  const testWa = enabled('TEST_TWILIO_WHATSAPP');
  const testVoice = enabled('TEST_TWILIO_VOICE');
  if (!testEmail && !testWa && !testVoice) {
    console.error('Choose TEST_RESEND, TEST_TWILIO_WHATSAPP, or TEST_TWILIO_VOICE by setting one to true.');
    process.exitCode = 1; return;
  }
  let failed = false;
  if (testEmail) {
    const key = process.env.RESEND_API_KEY?.trim() || '';
    const from = process.env.FROM_EMAIL?.trim() || '';
    const to = process.env.INTEGRATION_TEST_EMAIL_TO?.trim() || '';
    if (!key.startsWith('re_') || /your|placeholder|xxxx|example/i.test(key) || !from || !emailOk.test(to)) {
      console.error('Resend skipped: configure a real key, verified sender, and test inbox you control.'); failed = true;
    } else try {
      const { Resend } = await import('resend');
      const { data, error } = await new Resend(key).emails.send({ from, to, subject: 'PulseOps integration verification', html: '<p>Manual PulseOps integration test.</p>' });
      if (error) { console.error('Resend test failed:', error.message); failed = true; }
      else console.log(`Resend accepted the test. Message ID: ${data?.id}`);
    } catch (err) { console.error('Resend test failed:', err instanceof Error ? err.message : 'Unknown provider error'); failed = true; }
  }
  if (testWa || testVoice) {
    const sid = process.env.TWILIO_ACCOUNT_SID?.trim() || '';
    const token = process.env.TWILIO_AUTH_TOKEN?.trim() || '';
    if (!/^AC[\da-f]{32}$/i.test(sid) || !token || /your|placeholder|xxxx/i.test(token)) {
      console.error('Twilio skipped: configure a real Account SID and Auth Token.'); failed = true;
    } else try {
      const twilio = (await import('twilio')).default;
      const client = twilio(sid, token);
      if (testWa) {
        const from = (process.env.TWILIO_WHATSAPP_NUMBER?.trim() || '').replace(/^whatsapp:/i, '');
        const to = (process.env.INTEGRATION_TEST_WHATSAPP_TO?.trim() || '').replace(/^whatsapp:/i, '');
        if (!phoneOk.test(from) || !phoneOk.test(to)) { console.error('WhatsApp skipped: set Sandbox/approved sender and a phone destination you control.'); failed = true; }
        else {
          const result = await client.messages.create({ from: `whatsapp:${from}`, to: `whatsapp:${to}`, body: 'PulseOps manual integration test: WhatsApp delivery is working.' });
          console.log(`Twilio WhatsApp accepted the test. SID: ${result.sid}`);
        }
      }
      if (testVoice) {
        const from = process.env.TWILIO_PHONE_NUMBER?.trim() || '';
        const to = process.env.INTEGRATION_TEST_VOICE_TO?.trim() || '';
        if (!phoneOk.test(from) || !phoneOk.test(to)) { console.error('Voice skipped: set Voice-capable sender and a phone destination you control.'); failed = true; }
        else {
          const result = await client.calls.create({ from, to, twiml: '<Response><Say voice="alice">PulseOps manual integration test. Voice calling is working.</Say></Response>' });
          console.log(`Twilio queued the call. SID: ${result.sid}`);
        }
      }
    } catch (err) { console.error('Twilio test failed:', err instanceof Error ? err.message : 'Unknown provider error'); failed = true; }
  }
  if (failed) process.exitCode = 1;
}
main().catch((err) => { console.error('Integration test failed:', err instanceof Error ? err.message : 'Unknown error'); process.exitCode = 1; });

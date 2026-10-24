# Email and Twilio integration setup

Rotate credentials that were shared in chat, logs, or source control. Never paste secrets into chat, commit them, or put backend keys in frontend environment variables.

## Resend

1. Revoke the exposed key and create a sending-only API key, scoped to the sending domain when possible.
2. Verify a domain you control in Resend and complete its DNS setup.
3. In backend/.env, set RESEND_API_KEY and FROM_EMAIL to the new key and an address on the verified domain.
4. Set INTEGRATION_TEST_EMAIL_TO to an inbox you control.

## Twilio voice and WhatsApp

1. Rotate the exposed Auth Token: create a secondary token, update the backend environment, then promote it to disable the old token.
2. Set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN in backend/.env.
3. For voice, use a Twilio number with Voice capability for TWILIO_PHONE_NUMBER and set INTEGRATION_TEST_VOICE_TO to a phone you control.
4. For WhatsApp, configure the Twilio Sandbox, join it from your test phone, then set TWILIO_WHATSAPP_NUMBER to its whatsapp:+... sender and INTEGRATION_TEST_WHATSAPP_TO to the joined phone. A normal phone is not automatically a WhatsApp sender.

Trial accounts may only contact verified destinations and can have trial messaging limits.

## Run manual checks

In PowerShell, from the backend directory, enable only the test you want to run:

    cd backend
    $env:RUN_INTEGRATION_TESTS = "true"

    # Email
    $env:TEST_RESEND = "true"
    npm run test:integrations

    # WhatsApp (separate run)
    $env:TEST_RESEND = "false"
    $env:TEST_TWILIO_WHATSAPP = "true"
    npm run test:integrations

    # Voice places a real call to the destination configured above
    $env:TEST_TWILIO_WHATSAPP = "false"
    $env:TEST_TWILIO_VOICE = "true"
    npm run test:integrations

Set test destinations in the ignored local .env before running. Nothing is sent unless RUN_INTEGRATION_TESTS=true and a test selector is true. Missing configuration fails closed. Voice testing places a real call.

## Render

Add provider values to the Render backend service Environment using rotated credentials and verified senders. Keep test recipient variables out of production, and do not add secrets to the frontend service. Restart or redeploy after changes.

Unconfigured integrations return failure; the application no longer logs message bodies or reports mock delivery as success.

// Run only on a disposable local database with an empty schema.
const url = new URL(process.env.DATABASE_URL);
if (
  !["127.0.0.1", "localhost"].includes(url.hostname) ||
  process.env.PULSEOPS_TEST_DB !== "disposable"
) {
  throw Error(
    "Use a disposable localhost database and set PULSEOPS_TEST_DB=disposable",
  );
}
process.env.JWT_ACCESS_SECRET = crypto.randomUUID();
process.env.JWT_REFRESH_SECRET = crypto.randomUUID();
process.env.NODE_ENV = "test";
const app = require("./dist/app").default;
let server;
const p = require("./dist/lib/prisma").default,
  { analyzeIncident } = require("./dist/services/incidentAnalysis.service"),
  assert = require("node:assert/strict");
delete process.env.GEMINI_API_KEY;
(async () => {
  server = app.listen(0, "127.0.0.1");
  await require("node:events").once(server, "listening");
  const org = await p.organization.create({
    data: {
      name: "Demo",
      slug: crypto.randomUUID(),
      ownerId: crypto.randomUUID(),
    },
  });
  await p.user.create({
    data: {
      id: org.ownerId,
      orgId: org.id,
      name: "Demo",
      role: "owner",
      email: org.ownerId + "@example.invalid",
      passwordHash: "disabled",
    },
  });
  const { accessToken } = require("./dist/utils/jwt").generateTokens({
    userId: org.ownerId,
    orgId: org.id,
    role: "owner",
    tokenVersion: 0,
  });
  const headers = { Authorization: "Bearer " + accessToken };
  const base =
    "http://127.0.0.1:" + server.address().port + "/api/organizations/";
  for (const [type, code, time, msg] of [
    ["downtime", 503, 340, null],
    ["latency", 200, 2740, null],
    ["dns", null, null, "ENOTFOUND secret"],
  ]) {
    const api = await p.monitoredApi.create({
      data: {
        orgId: org.id,
        name: type,
        endpointUrl: "https://example.invalid",
        isActive: false,
      },
    });
    const incident = await p.incident.create({
      data: {
        orgId: org.id,
        apiId: api.id,
        title: "API Alert: Demo (" + type + ")",
        description: "test",
      },
    });
    for (let i = 4; i >= 0; i--)
      await p.apiCheck.create({
        data: {
          apiId: api.id,
          statusCode: i > 2 ? 200 : code,
          responseTimeMs: i > 2 ? 80 : time,
          errorMessage: i > 2 ? null : msg,
          checkedAt: new Date(Date.now() - i * 60000),
          isSuccess: i > 2 || code === 200,
        },
      });
    await assert.rejects(analyzeIncident(crypto.randomUUID(), incident.id), {
      statusCode: 404,
    });
    await analyzeIncident(org.id, incident.id);
    const path = base + org.id + "/incidents/" + incident.id;
    const response = await fetch(path + "/analysis", {
      method: "POST",
      headers,
    });
    assert.equal(response.status, 200);
    const r = (await response.json()).data;
    assert.equal(r.source, "local");
    assert.deepEqual(
      (await (await fetch(path, { headers })).json()).data.analysis,
      r,
    );
    assert.equal(
      (
        await fetch(
          base +
            crypto.randomUUID() +
            "/incidents/" +
            incident.id +
            "/analysis",
          { method: "POST", headers },
        )
      ).status,
      403,
    );
    assert.deepEqual(
      (await p.incident.findUnique({ where: { id: incident.id } })).analysis,
      r,
    );
    assert.equal(r.evidence.failed, code === 200 ? 0 : 3);
    console.log(type, r.summary);
    if (process.env.DEMO_OUTPUT)
      require("fs").writeFileSync(
        require("path").join(process.env.DEMO_OUTPUT, type + ".json"),
        JSON.stringify(r),
      );
  }
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    server?.close();
    return p.$disconnect();
  });

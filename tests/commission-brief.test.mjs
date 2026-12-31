import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/commission.js";

test("brief accepts short concepts, rejects blank input, and preserves other field limits", async t => {
  process.env.SUPABASE_URL = "https://db.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
  process.env.COMMISSION_RATE_LIMIT_SECRET = "test";
  process.env.DISCORD_WEBHOOK_URL = "https://discord.com/api/webhooks/test/mock";
  const saved = [];
  const fields = ["name", "contact", "license", "character"].map(system => ({
    id: system === "character" ? "brief" : system, system, required: true,
    label: system, type: system === "character" ? "textarea" : "text",
    minLength: system === "character" ? 20 : 2
  }));
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const path = new URL(url).pathname.split("/").pop();
    if (path === "consume_commission_rate_limit") return Response.json([{allowed:true}]);
    if (path === "services") return Response.json([{service_id:"bgm", name:"BGM"}]);
    if (path === "commission_form_versions") return Response.json([{
      form_version_id:"v1", form:{service_id:"bgm"}, schema:{fields}
    }]);
    if (path === "tos_versions") return Response.json([]);
    if (path === "commission_requests") saved.push(JSON.parse(options.body));
    else assert.equal(path, "mock");
    return new Response(null, {status:204});
  });
  async function send(brief, dynamic, name="Studio") {
    const common = {name, contact:"tester", license:"Content", termsAccepted:"yes"};
    const body = dynamic ? {service_id:"bgm", form_version_id:"v1", termsAccepted:"yes", answers:{...common, brief}}
      : {...common, type:"BGM", character:brief};
    const res = {status(code){this.code=code;return this},json(data){this.data=data}};
    await handler({method:"POST",headers:{"x-real-ip":"127.0.0.1"},body}, res);
    return res.code;
  }
  for (const dynamic of [false,true]) {
    assert.equal(await send("  ",dynamic),400);
    assert.equal(await send("Cute jazz BGM",dynamic),200);
  }
  assert.equal(await send("BGM",true,"A"),400);
  assert.deepEqual(saved.map(row=>row.brief.character),["Cute jazz BGM","Cute jazz BGM"]);
});

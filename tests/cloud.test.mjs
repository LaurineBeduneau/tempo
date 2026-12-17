import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("Le client transmet le jeton Google, enregistre puis conserve un conflit", async () => {
  const elements = {};
  const storage = {};
  let calls = 0;
  let revision = 0;
  let tick;
  const owner = crypto.randomUUID();
  const context = {
    console, URL, URLSearchParams, Headers, Request, Response, AbortController, WebSocket,
    AbortSignal, TextEncoder, TextDecoder, crypto, structuredClone, queueMicrotask,
    atob, btoa, setTimeout, clearTimeout, clearInterval,
    setInterval(callback, delay) {
      if (delay === 10000) tick = callback;
      else return setInterval(callback, delay).unref();
    },
    addEventListener() {}, removeEventListener() {},
    document: {
      visibilityState: "hidden",
      querySelector: id => elements[id] ??= {},
    },
    localStorage: {
      getItem: key => storage[key] ?? null,
      setItem: (key, value) => storage[key] = value,
      removeItem: key => delete storage[key],
    },
    tempoConfig: {url:"https://test.supabase.co",key:"sb_publishable_fake"},
    async fetch(input, options) {
      const url = String(input);
      const body = JSON.parse(options.body);
      if (url.includes("/auth/v1/token")) {
        assert.equal(body.id_token, "mock-google");
        return Response.json({
          access_token:"mock-access",refresh_token:"mock-refresh",expires_in:3600,
          token_type:"bearer",user:{id:owner,email:"a@example.org",user_metadata:{given_name:"A"}},
        });
      }
      assert.ok(url.includes("/rpc/tempo_space"));
      assert.equal(body.workspace, owner);
      assert.equal(new Headers(options.headers).get("authorization"), "Bearer mock-access");
      calls++;
      if (body.content) {
        if (body.expected !== revision) return Response.json({code:"PT409"}, {status:409});
        revision++;
      }
      const payload = !body.content && revision > body.expected ? {tasks:["mobile"]} : null;
      return Response.json({owner,revision,sub:"101",payload});
    }
  };
  context.window = context;
  vm.runInNewContext(await readFile("cloud.js","utf8"),context);
  const api = context.tempoCloud;
  assert.equal(await api.open(), null);
  assert.equal((await api.open("mock-google")).sub,"101");
  api.space.tasks = ["test"];
  api.change();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(revision,1);
  let editing = true;
  let displayed;
  api.canRefresh = () => !editing;
  api.onUpdate = () => displayed = api.space.tasks[0];
  revision++;
  context.document.visibilityState = "visible";
  tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(api.space.tasks[0],"test");
  editing = false;
  tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(displayed,"mobile");
  revision++;
  api.change();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls,4);
  assert.equal(elements["#resolve-sync"].hidden,false);
  assert.ok(Object.keys(storage).some(key => key.startsWith("tempo-pending:")));
});

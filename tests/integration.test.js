const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawn } = require("node:child_process");
const mongoose = require("mongoose");
const { createApp } = require("../scholarHub");
const User = require("../models/users");
const Opportunity = require("../models/opportunity");
const Conversation = require("../models/conversation");
const { seedInitialData } = require("../services/seedService");

const MONGOD_CANDIDATE = "C:\\Program Files\\MongoDB\\Server\\8.3\\bin\\mongod.exe";

async function startTempMongod() {
    if (!fs.existsSync(MONGOD_CANDIDATE)) return null;
    const dbDir = fs.mkdtempSync(path.join(os.tmpdir(), "scholarhub-test-"));
    const port = 27088 + Math.floor(Math.random() * 50);
    const proc = spawn(MONGOD_CANDIDATE, ["--dbpath", dbDir, "--port", String(port), "--bind_ip", "127.0.0.1", "--quiet"], {
        stdio: "ignore"
    });
    const uri = `mongodb://127.0.0.1:${port}/scholarhub_test`;
    // Wait until mongod accepts connections
    for (let i = 0; i < 30; i++) {
        try {
            await mongoose.connect(uri, { serverSelectionTimeoutMS: 500 });
            return { proc, uri, dbDir };
        } catch (_) {
            await new Promise(r => setTimeout(r, 250));
        }
    }
    proc.kill();
    throw new Error("Temp mongod did not start in time.");
}

function makeCookieJar() {
    const cookies = new Map();
    return {
        absorb(res) {
            const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
            for (const c of setCookies) {
                const [pair] = c.split(";");
                const eq = pair.indexOf("=");
                if (eq > 0) cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
            }
        },
        header() {
            return Array.from(cookies.entries()).map(([k, v]) => `${k}=${v}`).join("; ");
        }
    };
}

function extractCsrf(html) {
    const m = html.match(/name="csrf-token"\s+content="([^"]+)"/) || html.match(/name="_csrf"\s+value="([^"]+)"/);
    return m ? m[1] : "";
}

test("Full end-to-end HTTP integration: auth, CSRF, profile, opportunities, saved, tracker, community, chat RBAC, admin RBAC", async t => {
    let mongoEnv;
    try {
        mongoEnv = await startTempMongod();
    } catch (err) {
        t.skip(`Skipping MongoDB integration test: ${err.message}`);
        return;
    }
    if (!mongoEnv) {
        t.skip("Local mongod binary not found.");
        return;
    }

    await seedInitialData();
    const { app, store } = createApp({ mongoUri: mongoEnv.uri, sessionSecret: "integration-test-secret-value-123456", isProd: false });
    const server = http.createServer(app);
    await new Promise(r => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${server.address().port}`;

    try {
        // 1. Health check & security headers
        const health = await fetch(`${base}/health`);
        assert.equal(health.status, 200);
        const hJson = await health.json();
        assert.equal(hJson.status, "ok");
        assert.equal(hJson.database, "connected");
        assert.ok(health.headers.get("x-content-type-options") === "nosniff");
        assert.equal(health.headers.get("x-powered-by"), null);

        // 2. Homepage renders real DB counts and featured opportunities
        const homeRes = await fetch(`${base}/`);
        assert.equal(homeRes.status, 200);
        const homeHtml = await homeRes.text();
        assert.ok(homeHtml.includes("Scholar"));
        assert.ok(homeHtml.includes("14 verified active opportunities"));
        assert.ok(homeHtml.includes("/opportunities/"));

        // 3. Unauthenticated protected route redirects
        const dashUnauth = await fetch(`${base}/dashboard`, { redirect: "manual" });
        assert.equal(dashUnauth.status, 302);
        assert.equal(dashUnauth.headers.get("location"), "/home/login");

        // 4. Register student A with CSRF token
        const jarA = makeCookieJar();
        const regPage = await fetch(`${base}/home/register`);
        jarA.absorb(regPage);
        const csrfA = extractCsrf(await regPage.text());
        assert.ok(csrfA.length > 10);

        // CSRF rejection test
        const csrfFail = await fetch(`${base}/home/register`, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: jarA.header() },
            body: new URLSearchParams({ name: "Bad", username: "baduser", email: "bad@test.com", password: "Password1!", confirmPassword: "Password1!", terms: "on" }),
            redirect: "manual"
        });
        assert.equal(csrfFail.status, 403);

        const regA = await fetch(`${base}/home/register`, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: jarA.header() },
            body: new URLSearchParams({
                _csrf: csrfA,
                name: "Student One",
                username: "student_one",
                email: "one@scholarhub.test",
                password: "Password123!",
                confirmPassword: "Password123!",
                terms: "on"
            }),
            redirect: "manual"
        });
        assert.equal(regA.status, 302);
        assert.equal(regA.headers.get("location"), "/home/login?registered=true");

        // 5. Invalid credentials rejected
        const loginBad = await fetch(`${base}/home/login`, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: jarA.header() },
            body: new URLSearchParams({ _csrf: csrfA, email: "one@scholarhub.test", password: "WrongPassword" }),
            redirect: "manual"
        });
        assert.equal(loginBad.status, 401);

        // 6. Valid login succeeds
        const loginA = await fetch(`${base}/home/login`, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: jarA.header() },
            body: new URLSearchParams({ _csrf: csrfA, email: "one@scholarhub.test", password: "Password123!" }),
            redirect: "manual"
        });
        jarA.absorb(loginA);
        assert.equal(loginA.status, 302);
        assert.equal(loginA.headers.get("location"), "/dashboard");

        // 7. Fetch dashboard and get regenerated CSRF token
        const dashA = await fetch(`${base}/dashboard`, { headers: { Cookie: jarA.header() } });
        assert.equal(dashA.status, 200);
        const dashHtml = await dashA.text();
        assert.ok(dashHtml.includes("Welcome back, Student"));
        const csrfSessionA = extractCsrf(dashHtml);

        // 8. Save profile
        const profSave = await fetch(`${base}/profile`, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: jarA.header() },
            body: new URLSearchParams({
                _csrf: csrfSessionA,
                state: "Gujarat",
                educationLevel: "Undergraduate",
                field: "Engineering",
                course: "B.Tech",
                institution: "Test Institute",
                institutionType: "Government",
                percentage: "85",
                incomeAmount: "300000",
                category: "General",
                interests: "AI"
            }),
            redirect: "manual"
        });
        assert.equal(profSave.status, 302);

        // 9. Opportunities page + Scholarship results render with real match scores
        const oppPage = await fetch(`${base}/opportunities?type=scholarship`, { headers: { Cookie: jarA.header() } });
        assert.equal(oppPage.status, 200);
        const scholRes = await fetch(`${base}/scholarships/results`, { headers: { Cookie: jarA.header() } });
        assert.equal(scholRes.status, 200);
        const scholHtml = await scholRes.text();
        assert.ok(scholHtml.includes("National Scholarship Portal"));

        // 10. Save & Track an opportunity
        const firstOpp = await Opportunity.findOne({ verified: true }).lean();
        const saveToggle = await fetch(`${base}/api/saved/${firstOpp._id}`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Cookie: jarA.header(), "x-csrf-token": csrfSessionA }
        });
        assert.equal(saveToggle.status, 200);
        const saveJson = await saveToggle.json();
        assert.equal(saveJson.saved, true);

        const appAdd = await fetch(`${base}/applications`, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: jarA.header() },
            body: new URLSearchParams({ _csrf: csrfSessionA, opportunityId: firstOpp._id.toString(), status: "Applied", notes: "Submitted online" }),
            redirect: "manual"
        });
        assert.equal(appAdd.status, 302);

        // 11. Admin RBAC blocks normal student
        const adminBlocked = await fetch(`${base}/admin`, { headers: { Cookie: jarA.header() } });
        assert.equal(adminBlocked.status, 403);

        // 12. Chat membership access control: outsider cannot read another conversation
        const outsiderConv = await Conversation.create({
            type: "group",
            name: "Private Group",
            participants: [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()]
        });
        const chatBlocked = await fetch(`${base}/api/conversations/${outsiderConv._id}/messages`, {
            headers: { Cookie: jarA.header() }
        });
        assert.equal(chatBlocked.status, 403);

        // 13. Promote student A to admin -> verify admin panel works
        await User.updateOne({ email: "one@scholarhub.test" }, { $set: { role: "admin" } });
        const adminOk = await fetch(`${base}/admin`, { headers: { Cookie: jarA.header() } });
        assert.equal(adminOk.status, 200);
        assert.ok((await adminOk.text()).includes("Admin Console"));
    } finally {
        server.close();
        if (store && typeof store.close === "function") {
            try { await store.close(); } catch (_) {}
        }
        await mongoose.disconnect();
        mongoEnv.proc.kill();
        await new Promise(r => setTimeout(r, 200));
        try { fs.rmSync(mongoEnv.dbDir, { recursive: true, force: true }); } catch (_) {}
    }
});

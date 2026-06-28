const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");

const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";
const JWT_TTL_SECONDS = 60 * 60 * 24 * 7;
const DATA_DIR = path.join(__dirname, "data");
const DB_PATH = path.join(DATA_DIR, "db.json");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

function readDb() {
  if (!fs.existsSync(DB_PATH)) return { users: [], applications: [] };
  return JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
}

function writeDb(db) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function sendJson(res, status, payload) {
  const body = status === 204 ? "" : JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body)
  });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error("Request body is too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
  });
}

function base64Url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function signJwt(payload) {
  const header = { alg: "HS256", typ: "JWT" };
  const now = Math.floor(Date.now() / 1000);
  const claims = { ...payload, iat: now, exp: now + JWT_TTL_SECONDS };
  const unsigned = `${base64Url(JSON.stringify(header))}.${base64Url(JSON.stringify(claims))}`;
  const signature = crypto.createHmac("sha256", JWT_SECRET).update(unsigned).digest("base64url");
  return `${unsigned}.${signature}`;
}

function verifyJwt(token) {
  const [header, payload, signature] = String(token || "").split(".");
  if (!header || !payload || !signature) return null;

  const expected = crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${payload}`).digest("base64url");
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;

  const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  if (!claims.exp || claims.exp < Math.floor(Date.now() / 1000)) return null;
  return claims;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.pbkdf2Sync(password, salt, 120000, 32, "sha256").toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) return false;
  const candidate = hashPassword(password, salt).split(":")[1];
  return crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(hash));
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email };
}

function requireAuth(req, res) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const claims = verifyJwt(token);

  if (!claims) {
    sendJson(res, 401, { error: "Authentication required" });
    return null;
  }

  const db = readDb();
  const user = db.users.find((item) => item.id === claims.sub);
  if (!user) {
    sendJson(res, 401, { error: "Authentication required" });
    return null;
  }

  return user;
}

function normalizeApplication(input, existing = {}) {
  return {
    id: existing.id || input.id || crypto.randomUUID(),
    company: String(input.company || "").trim(),
    role: String(input.role || "").trim(),
    status: String(input.status || "Wishlist"),
    priority: String(input.priority || "Medium"),
    date: String(input.date || ""),
    deadline: String(input.deadline || ""),
    location: String(input.location || "").trim(),
    link: String(input.link || "").trim(),
    contact: String(input.contact || "").trim(),
    notes: String(input.notes || "").trim(),
    updatedAt: new Date().toISOString()
  };
}

async function handleApi(req, res, pathname) {
  if (req.method === "POST" && pathname === "/api/auth/register") {
    const body = await readJson(req);
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    if (!name || !email || password.length < 8) {
      sendJson(res, 400, { error: "Name, email, and an 8 character password are required" });
      return;
    }

    const db = readDb();
    if (db.users.some((user) => user.email === email)) {
      sendJson(res, 409, { error: "An account with that email already exists" });
      return;
    }

    const user = { id: crypto.randomUUID(), name, email, passwordHash: hashPassword(password) };
    db.users.push(user);
    writeDb(db);
    sendJson(res, 201, { token: signJwt({ sub: user.id }), user: publicUser(user) });
    return;
  }

  if (req.method === "POST" && pathname === "/api/auth/login") {
    const body = await readJson(req);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const db = readDb();
    const user = db.users.find((item) => item.email === email);

    if (!user || !verifyPassword(password, user.passwordHash)) {
      sendJson(res, 401, { error: "Invalid email or password" });
      return;
    }

    sendJson(res, 200, { token: signJwt({ sub: user.id }), user: publicUser(user) });
    return;
  }

  if (req.method === "GET" && pathname === "/api/me") {
    const user = requireAuth(req, res);
    if (!user) return;
    sendJson(res, 200, { user: publicUser(user) });
    return;
  }

  if (pathname === "/api/applications" && req.method === "GET") {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = readDb();
    sendJson(res, 200, { applications: db.applications.filter((item) => item.userId === user.id) });
    return;
  }

  if (pathname === "/api/applications" && req.method === "POST") {
    const user = requireAuth(req, res);
    if (!user) return;
    const body = await readJson(req);
    const application = { ...normalizeApplication(body), userId: user.id };
    if (!application.company || !application.role) {
      sendJson(res, 400, { error: "Company and role are required" });
      return;
    }
    const db = readDb();
    db.applications.unshift(application);
    writeDb(db);
    sendJson(res, 201, { application });
    return;
  }

  if (pathname === "/api/applications" && req.method === "PUT") {
    const user = requireAuth(req, res);
    if (!user) return;
    const body = await readJson(req);
    const nextApplications = Array.isArray(body.applications) ? body.applications : [];
    const db = readDb();
    db.applications = [
      ...db.applications.filter((item) => item.userId !== user.id),
      ...nextApplications.map((item) => ({ ...normalizeApplication(item), userId: user.id }))
    ];
    writeDb(db);
    sendJson(res, 200, { applications: db.applications.filter((item) => item.userId === user.id) });
    return;
  }

  const match = pathname.match(/^\/api\/applications\/([^/]+)$/);
  if (match && req.method === "PUT") {
    const user = requireAuth(req, res);
    if (!user) return;
    const body = await readJson(req);
    const db = readDb();
    const index = db.applications.findIndex((item) => item.id === match[1] && item.userId === user.id);
    if (index === -1) {
      sendJson(res, 404, { error: "Application not found" });
      return;
    }
    db.applications[index] = { ...normalizeApplication(body, db.applications[index]), userId: user.id };
    writeDb(db);
    sendJson(res, 200, { application: db.applications[index] });
    return;
  }

  if (match && req.method === "DELETE") {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = readDb();
    db.applications = db.applications.filter((item) => !(item.id === match[1] && item.userId === user.id));
    writeDb(db);
    sendJson(res, 204, {});
    return;
  }

  sendJson(res, 404, { error: "Not found" });
}

function serveStatic(req, res, pathname) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(__dirname, safePath));

  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    res.writeHead(200, { "content-type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream" });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, `http://${req.headers.host}`);

  try {
    if (pathname.startsWith("/api/")) {
      await handleApi(req, res, pathname);
      return;
    }

    serveStatic(req, res, pathname);
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Server error" });
  }
});

server.listen(PORT, () => {
  console.log(`Resume Tracker running at http://localhost:${PORT}`);
});

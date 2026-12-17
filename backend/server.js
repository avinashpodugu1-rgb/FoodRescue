const path = require("path");

require("dotenv").config({ path: path.join(__dirname, ".env") });

const crypto = require("crypto");
const fs = require("fs");
const { Readable, Transform, pipeline } = require("stream");

const bcrypt = require("bcryptjs");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const helmet = require("helmet");
const jwt = require("jsonwebtoken");
const multer = require("multer");

const db = require("./db");

const app = express();
const api = express.Router();
const isVercel = Boolean(process.env.VERCEL);

if (isVercel) {
  app.set("trust proxy", 1);
}

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        upgradeInsecureRequests: null,
      },
    },
  }),
);
app.use(express.json());
app.use("/api", api);
app.use(express.static(path.join(__dirname, "../frontend/dist")));

const uploads = isVercel
  ? path.join("/tmp", "uploads")
  : path.join(__dirname, "uploads");
fs.mkdirSync(uploads, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many login attempts. Please try again later." },
});

const DUMMY_HASH =
  "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

// --- Helpers ---

const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

function check(ok, status, message) {
  if (!ok) {
    const e = new Error(message);
    e.status = status;
    throw e;
  }
}

const safe = ({ passwordHash, ...user }) => user;
const same = (a, b) => String(a) === String(b);
const now = () => new Date().toISOString();
const available = (f) => f.status === "Available" && f.availableUntil > now();

function isValidId(id) {
  return (
    (typeof id === "string" && id.trim() !== "") ||
    (typeof id === "number" && Number.isFinite(id))
  );
}

function foodData(b) {
  const { foodName, category, location, quantity, availableUntil } = b || {};
  const cleanName = typeof foodName === "string" ? foodName.trim() : "";
  const cleanCategory = typeof category === "string" ? category.trim() : "";
  const cleanLocation = typeof location === "string" ? location.trim() : "";

  check(
    cleanName &&
      cleanCategory &&
      cleanLocation &&
      Number.isInteger(Number(quantity)) &&
      Number(quantity) > 0 &&
      Date.parse(availableUntil) > Date.now(),
    400,
    "Enter valid food details and future availability",
  );
  check(
    cleanName.length <= 100 &&
      cleanCategory.length <= 100 &&
      cleanLocation.length <= 100,
    400,
    "Food name, category, and location must be 100 characters or fewer",
  );

  return {
    foodName: cleanName,
    category: cleanCategory,
    location: cleanLocation,
    quantity: Number(quantity),
    availableUntil: new Date(availableUntil).toISOString(),
  };
}

async function owned(req) {
  const f = await db.get("food", req.params.id);
  check(f, 404, "Food not found");
  check(
    req.user.role === "Admin" || same(f.donorId, req.user.id),
    403,
    "Not your listing",
  );
  return f;
}

async function rejectExpiredPending(foods, requests) {
  const foodList = foods || (await db.all("food"));
  const reqList = requests || (await db.all("requests"));
  const foodById = new Map(foodList.map((f) => [f.id, f]));
  const currentTime = now();

  for (const r of reqList) {
    if (r.status !== "Pending") continue;
    const f = foodById.get(String(r.listingId));
    if (f && f.availableUntil <= currentTime) {
      await db.update("requests", r.id, { status: "Rejected" });
      r.status = "Rejected";
    }
  }
}

// --- Auth & Role Middleware ---

api.use(
  wrap(async (req, res, next) => {
    await ensureReady();
    next();
  }),
);

const auth = wrap(async (req, res, next) => {
  let token;
  try {
    token = jwt.verify(
      (req.headers.authorization || "").replace(/^Bearer /, ""),
      process.env.JWT_SECRET,
    );
  } catch {
    check(false, 401, "Login required");
  }
  req.user = await db.get("users", token.id);
  check(req.user, 401, "Account not found");
  next();
});

const role =
  (...roles) =>
  (req, res, next) => {
    try {
      check(roles.includes(req.user.role), 403, "Permission denied");
      next();
    } catch (e) {
      next(e);
    }
  };

// --- Auth Routes ---

api.post(
  "/auth/register",
  wrap(async (req, res) => {
    const { name, email, password, role: userRole } = req.body || {};
    const cleanName = typeof name === "string" ? name.trim() : "";
    const cleanEmail = typeof email === "string" ? email.trim() : "";

    check(
      cleanName &&
        /^\S+@\S+\.\S+$/.test(cleanEmail) &&
        typeof password === "string" &&
        password.length >= 8 &&
        ["Donor", "Recipient"].includes(userRole),
      400,
      "Enter valid details and password of at least 8 characters",
    );
    check(cleanName.length <= 80, 400, "Name must be 80 characters or fewer");
    check(
      password.length <= 72,
      400,
      "Password must be 72 characters or fewer",
    );

    const address = cleanEmail.toLowerCase();
    check(
      !(await db.all("users", { email: address })).length,
      409,
      "Email already registered",
    );

    const created = await db.add("users", {
      name: cleanName,
      email: address,
      passwordHash: await bcrypt.hash(password, 10),
      role: userRole,
    });
    res.status(201).json(safe(created));
  }),
);

api.post(
  "/auth/login",
  loginLimiter,
  wrap(async (req, res) => {
    const { email, password } = req.body || {};
    check(
      typeof email === "string" && typeof password === "string",
      400,
      "Enter credentials",
    );

    const [user] = await db.all("users", { email: email.trim().toLowerCase() });
    const valid = await bcrypt.compare(
      password,
      user ? user.passwordHash : DUMMY_HASH,
    );
    check(user && valid, 401, "Invalid credentials");

    res.json({
      token: jwt.sign({ id: user.id }, process.env.JWT_SECRET, {
        expiresIn: "2h",
      }),
      user: safe(user),
    });
  }),
);

api.get("/auth/me", auth, (req, res) => res.json(safe(req.user)));

// --- Food Listing Routes ---

api.get(
  "/food",
  auth,
  wrap(async (req, res) => {
    let rows = await db.all("food");
    await rejectExpiredPending(rows);

    if (req.user.role === "Recipient") rows = rows.filter(available);
    if (req.user.role === "Donor")
      rows = rows.filter((f) => same(f.donorId, req.user.id));

    for (const key of ["category", "location", "status"]) {
      if (req.query[key]) {
        rows = rows.filter(
          (f) =>
            String(f[key]).toLowerCase() ===
            String(req.query[key]).toLowerCase(),
        );
      }
    }
    if (req.query.search) {
      rows = rows.filter((f) =>
        (f.foodName + " " + f.location)
          .toLowerCase()
          .includes(String(req.query.search).toLowerCase()),
      );
    }

    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json(rows);
  }),
);

api.post(
  "/food",
  auth,
  role("Donor"),
  wrap(async (req, res) => {
    const created = await db.add("food", {
      ...foodData(req.body),
      donorId: req.user.id,
      status: "Available",
      createdAt: now(),
    });
    res.status(201).json(created);
  }),
);

api.get(
  "/food/:id",
  auth,
  wrap(async (req, res) => {
    const f = await db.get("food", req.params.id);
    check(f, 404, "Food not found");
    check(
      req.user.role === "Admin" ||
        same(f.donorId, req.user.id) ||
        (req.user.role === "Recipient" && available(f)),
      403,
      "Permission denied",
    );
    res.json(f);
  }),
);

api.put(
  "/food/:id",
  auth,
  role("Donor"),
  wrap(async (req, res) => {
    const f = await owned(req);
    check(
      f.status === "Available",
      400,
      "Only available listings can be edited",
    );
    check(
      !(await db.all("requests", { listingId: f.id })).some(
        (r) => r.status === "Pending",
      ),
      400,
      "Resolve pending requests first",
    );
    res.json(await db.update("food", f.id, foodData(req.body)));
  }),
);

api.delete(
  "/food/:id",
  auth,
  role("Donor", "Admin"),
  wrap(async (req, res) => {
    const f = await owned(req);
    check(
      f.status === "Available",
      400,
      "Only available listings can be closed",
    );

    for (const r of await db.all("requests", { listingId: f.id })) {
      if (r.status === "Pending") {
        await db.update("requests", r.id, { status: "Rejected" });
      }
    }

    res.json(await db.update("food", f.id, { status: "Closed" }));
  }),
);

// --- Request Routes ---

api.post(
  "/requests",
  auth,
  role("Recipient"),
  wrap(async (req, res) => {
    const { listingId, requestedQuantity } = req.body || {};
    check(isValidId(listingId), 400, "Invalid listingId");

    const normalizedId =
      typeof listingId === "string" ? listingId.trim() : listingId;
    const f = await db.get("food", normalizedId);
    const q = Number(requestedQuantity);
    check(
      f && available(f) && Number.isInteger(q) && q > 0 && q <= f.quantity,
      400,
      "Invalid quantity or unavailable food",
    );
    check(
      !(
        await db.all("requests", { listingId: f.id, recipientId: req.user.id })
      ).some((r) => ["Pending", "Accepted"].includes(r.status)),
      409,
      "Request already exists",
    );

    const created = await db.add("requests", {
      listingId: f.id,
      recipientId: req.user.id,
      requestedQuantity: q,
      status: "Pending",
      createdAt: now(),
    });
    res.status(201).json(created);
  }),
);

api.get(
  "/requests/my",
  auth,
  wrap(async (req, res) => {
    let rows = await db.all("requests");
    const foods = await db.all("food");
    await rejectExpiredPending(foods, rows);

    if (req.user.role === "Recipient") {
      rows = rows.filter((r) => same(r.recipientId, req.user.id));
    }
    if (req.user.role === "Donor") {
      rows = rows.filter((r) =>
        foods.some(
          (f) => same(f.id, r.listingId) && same(f.donorId, req.user.id),
        ),
      );
    }

    const foodById = new Map(foods.map((f) => [f.id, f]));
    const needRecipients =
      req.user.role === "Donor" || req.user.role === "Admin";
    const users = needRecipients ? await db.all("users") : [];
    const userById = new Map(users.map((u) => [u.id, u]));

    res.json(
      rows.map((r) => {
        const f = foodById.get(String(r.listingId));
        const item = {
          ...r,
          foodName: f?.foodName,
        };
        if (needRecipients) {
          item.recipientName =
            userById.get(String(r.recipientId))?.name || "Unknown";
        }
        if (req.user.role === "Recipient") {
          item.location = f?.location;
          item.availableUntil = f?.availableUntil;
        }
        return item;
      }),
    );
  }),
);

// Serialize status changes in this single-server classroom prototype.
let queue = Promise.resolve();

api.put(
  "/requests/:id/status",
  auth,
  role("Donor", "Recipient"),
  wrap(async (req, res) => {
    const { status: s } = req.body || {};
    check(typeof s === "string", 400, "Invalid status change");

    const task = queue.then(async () => {
      const r = await db.get("requests", req.params.id);
      check(r, 404, "Request not found");

      if (req.user.role === "Recipient") {
        check(same(r.recipientId, req.user.id), 403, "Not your request");
        check(
          r.status === "Pending" && s === "Cancelled",
          400,
          "Invalid status change",
        );
        return db.update("requests", r.id, { status: "Cancelled" });
      }

      const f = await db.get("food", r.listingId);
      check(f && same(f.donorId, req.user.id), 403, "Not your listing");

      check(
        (r.status === "Pending" && ["Accepted", "Rejected"].includes(s)) ||
          (r.status === "Accepted" && ["Collected", "Rejected"].includes(s)),
        400,
        "Invalid status change",
      );

      if (s === "Accepted") {
        check(available(f), 400, "Food unavailable");
        await db.update("food", f.id, { status: "Reserved" });
        for (const other of await db.all("requests", { listingId: f.id })) {
          if (other.id !== r.id && other.status === "Pending") {
            await db.update("requests", other.id, { status: "Rejected" });
          }
        }
      }

      if (
        r.status === "Accepted" &&
        s === "Rejected" &&
        f.availableUntil > now()
      ) {
        await db.update("food", f.id, { status: "Available" });
      }

      if (s === "Collected") {
        await db.update("food", f.id, { status: "Collected" });
      }

      return db.update("requests", r.id, { status: s });
    });

    queue = task.catch(() => {});
    res.json(await task);
  }),
);

// --- Image Routes ---

api.post(
  "/food/:id/image",
  auth,
  role("Donor"),
  upload.single("image"),
  wrap(async (req, res) => {
    const f = await owned(req);
    const b = req.file?.buffer;
    const png =
      b &&
      b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const jpg = b && b[0] === 255 && b[1] === 216 && b[2] === 255;
    check(png || jpg, 400, "Only PNG or JPEG images allowed");

    const name = crypto.randomUUID() + (png ? ".png" : ".jpg");
    await fs.promises.writeFile(path.join(uploads, name), b);
    await db.update("food", f.id, { image: name });

    if (f.image) {
      await fs.promises.unlink(path.join(uploads, f.image)).catch(() => {});
    }

    res.json({ image: name });
  }),
);

api.get(
  "/images/:name",
  wrap(async (req, res) => {
    check(
      /^[a-f0-9-]+\.(png|jpg)$/.test(req.params.name),
      404,
      "Image not found",
    );
    const file = path.join(uploads, req.params.name);
    await fs.promises
      .access(file)
      .catch(() => check(false, 404, "Image not found"));

    res.setHeader("X-Content-Type-Options", "nosniff");
    res.type(path.extname(file));
    pipeline(fs.createReadStream(file), res, (err) => {
      if (err) console.error("Image stream failed");
    });
  }),
);

// --- Admin & Report Routes ---

api.get(
  "/admin/users",
  auth,
  role("Admin"),
  wrap(async (req, res) => res.json((await db.all("users")).map(safe))),
);

api.get(
  "/reports/donations",
  auth,
  role("Admin"),
  wrap(async (req, res) => {
    const rows = await db.report();
    res.attachment("donations.csv");

    const csv = (v) =>
      '"' +
      String(v ?? "")
        .replace(/^[=+\-@\t\r]/, "'$&")
        .replace(/"/g, '""') +
      '"';

    const transform = new Transform({
      objectMode: true,
      transform(row, enc, cb) {
        cb(null, row.map(csv).join(",") + "\n");
      },
    });

    pipeline(
      Readable.from([
        [
          "Food",
          "Category",
          "Location",
          "Donor",
          "Quantity",
          "Status",
          "Available Until",
          "Created At",
          "Requests count",
          "Collected by",
        ],
        ...rows.map((r) => [
          r.foodName,
          r.category,
          r.location,
          r.donor,
          r.quantity,
          r.status,
          r.availableUntil,
          r.createdAt,
          r.requestsCount,
          r.collectedBy,
        ]),
      ]),
      transform,
      res,
      (err) => {
        if (err) console.error("Report stream failed");
      },
    );
  }),
);

// --- Error Handling ---

api.use((req, res) => res.status(404).json({ message: "Route not found" }));

app.use((err, req, res, next) => {
  console.error(err.status || err.code || "Server error");
  if (res.headersSent) return next(err);

  if (err instanceof multer.MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Image must be under 2 MB"
        : err.code === "LIMIT_UNEXPECTED_FILE"
          ? "Unexpected upload field"
          : "Invalid upload";
    return res.status(400).json({ message });
  }

  const status = err.status || 500;
  const message = err.status ? err.message : "Server error";
  res.status(status).json({ message });
});

// --- Startup ---

let readyPromise = null;

function ensureReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      check(
        process.env.JWT_SECRET &&
          process.env.ADMIN_PASSWORD &&
          process.env.ADMIN_EMAIL,
        500,
        "Configure .env",
      );
      await db.init();

      const email = process.env.ADMIN_EMAIL.toLowerCase();
      if (!(await db.all("users", { email })).length) {
        await db.add("users", {
          name: "Administrator",
          email,
          passwordHash: await bcrypt.hash(process.env.ADMIN_PASSWORD, 10),
          role: "Admin",
        });
      }
    })().catch((e) => {
      readyPromise = null;
      throw e;
    });
  }
  return readyPromise;
}

if (require.main === module && !isVercel) {
  ensureReady()
    .then(() =>
      app.listen(process.env.PORT || 3000, () =>
        console.log("FoodRescue running"),
      ),
    )
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}

module.exports = app;


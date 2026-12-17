const path = require("path");
const mongoose = require("mongoose");
const sqlite = require("sqlite");
const sqlite3 = require("sqlite3");

let db;
const mongo = process.env.DB_TYPE === "mongo";

const schemas = {
  users: {
    name: String,
    email: { type: String, unique: true, required: true },
    passwordHash: String,
    role: { type: String, enum: ["Donor", "Recipient", "Admin"] },
  },
  food: {
    donorId: String,
    foodName: String,
    category: String,
    quantity: Number,
    location: String,
    availableUntil: String,
    status: String,
    createdAt: String,
    image: String,
  },
  requests: {
    listingId: String,
    recipientId: String,
    requestedQuantity: Number,
    status: String,
    createdAt: String,
  },
};

const models = {};

async function init() {
  if (mongo) {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(process.env.MONGO_URI);
    }
    for (const name of Object.keys(schemas)) {
      models[name] =
        mongoose.models[name] ||
        mongoose.model(
          name,
          new mongoose.Schema(schemas[name], { versionKey: false }),
        );
      await models[name].init();
    }
  } else {
    db = await sqlite.open({
      filename: path.join(__dirname, "foodrescue.db"),
      driver: sqlite3.Database,
    });
    await db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT UNIQUE NOT NULL,passwordHash TEXT NOT NULL,role TEXT CHECK(role IN ('Donor','Recipient','Admin')));
 CREATE TABLE IF NOT EXISTS food(id INTEGER PRIMARY KEY,donorId INTEGER REFERENCES users(id),foodName TEXT NOT NULL,category TEXT NOT NULL,quantity INTEGER CHECK(quantity>0),location TEXT NOT NULL,availableUntil TEXT NOT NULL,status TEXT NOT NULL,createdAt TEXT,image TEXT);
 CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY,listingId INTEGER REFERENCES food(id),recipientId INTEGER REFERENCES users(id),requestedQuantity INTEGER CHECK(requestedQuantity>0),status TEXT,createdAt TEXT);`);
  }
}

function normalize(doc) {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  return { ...rest, id: String(_id || rest.id) };
}

async function all(table, filter = {}) {
  if (mongo) return (await models[table].find(filter).lean()).map(normalize);
  const keys = Object.keys(filter);
  return (
    await db.all(
      `SELECT * FROM ${table}` +
        (keys.length
          ? " WHERE " + keys.map((k) => k + " = ?").join(" AND ")
          : ""),
      Object.values(filter),
    )
  ).map(normalize);
}

async function get(table, id) {
  if (typeof id !== "string" && typeof id !== "number") return null;
  if (mongo) {
    if (!mongoose.isValidObjectId(id)) return null;
    return normalize(await models[table].findById(id).lean());
  }
  return normalize(await db.get(`SELECT * FROM ${table} WHERE id=?`, id));
}

async function add(table, data) {
  if (mongo) return normalize((await models[table].create(data)).toObject());
  const keys = Object.keys(data);
  const r = await db.run(
    `INSERT INTO ${table} (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`,
    Object.values(data),
  );
  return get(table, r.lastID);
}

async function update(table, id, data) {
  if (mongo) {
    return normalize(
      await models[table]
        .findByIdAndUpdate(id, data, { new: true, runValidators: true })
        .lean(),
    );
  }
  const keys = Object.keys(data);
  await db.run(
    `UPDATE ${table} SET ${keys.map((k) => k + "=?").join(",")} WHERE id=?`,
    [...Object.values(data), id],
  );
  return get(table, id);
}

async function report() {
  const [foods, users, requests] = await Promise.all([
    all("food"),
    all("users"),
    all("requests"),
  ]);
  const userById = new Map(users.map((u) => [u.id, u]));
  const requestsByListing = new Map();

  for (const req of requests) {
    const key = String(req.listingId);
    if (!requestsByListing.has(key)) requestsByListing.set(key, []);
    requestsByListing.get(key).push(req);
  }

  return foods.map((f) => {
    const listingReqs = requestsByListing.get(f.id) || [];
    const collected = listingReqs.find((r) => r.status === "Collected");
    return {
      foodName: f.foodName,
      category: f.category,
      location: f.location,
      donor: userById.get(String(f.donorId))?.name || "",
      quantity: f.quantity,
      status: f.status,
      availableUntil: f.availableUntil,
      createdAt: f.createdAt,
      requestsCount: listingReqs.length,
      collectedBy: collected
        ? userById.get(String(collected.recipientId))?.name || ""
        : "",
    };
  });
}

module.exports = { init, all, get, add, update, report };

import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";

// Standalone scripts do not receive Next.js environment loading.
dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function slugify(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

async function seedAdmin() {
  const email = required("SEED_ADMIN_EMAIL").toLowerCase();
  const password = required("SEED_ADMIN_PASSWORD");
  const name = process.env.SEED_ADMIN_NAME?.trim() || "Cohortly Administrator";
  const institutionName = process.env.SEED_INSTITUTION_NAME?.trim() || "Cohortly";
  const institutionSlug = process.env.SEED_INSTITUTION_SLUG?.trim() || slugify(institutionName);
  const resetExisting = process.env.SEED_ADMIN_RESET_PASSWORD === "true";

  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("SEED_ADMIN_EMAIL must be a valid email address");
  if (password.length < 12) throw new Error("SEED_ADMIN_PASSWORD must contain at least 12 characters");
  if (!institutionSlug) throw new Error("SEED_INSTITUTION_SLUG must contain letters or numbers");

  const { connectDb } = await import("../src/lib/db");
  const { Institution, User } = await import("../src/lib/models");
  await connectDb();

  let institution = await Institution.findOne({ slug: institutionSlug });
  if (!institution) {
    institution = await Institution.create({ name: institutionName, slug: institutionSlug });
    console.log(`Created institution: ${institution.name} (${institution.slug})`);
  } else {
    console.log(`Using institution: ${institution.name} (${institution.slug})`);
  }

  const existing = await User.findOne({ email }).select("+passwordHash");
  if (existing) {
    if (String(existing.institutionId) !== String(institution._id)) {
      throw new Error(`An account with ${email} already belongs to another institution`);
    }
    if (existing.role !== "ADMIN") {
      throw new Error(`An account with ${email} already exists with role ${existing.role}; refusing to elevate it automatically`);
    }
    if (!resetExisting) {
      console.log(`Admin already exists: ${email}. No changes made.`);
      console.log("Set SEED_ADMIN_RESET_PASSWORD=true to reset its password and reactivate it.");
      return;
    }
    existing.name = name;
    existing.passwordHash = await bcrypt.hash(password, 12);
    existing.status = "ACTIVE";
    existing.mustChangePassword = false;
    existing.passwordChangedAt = new Date();
    await existing.save();
    console.log(`Updated admin: ${email}`);
    return;
  }

  await User.create({
    name,
    email,
    passwordHash: await bcrypt.hash(password, 12),
    role: "ADMIN",
    status: "ACTIVE",
    institutionId: institution._id,
    mustChangePassword: false,
    passwordChangedAt: new Date(),
  });
  console.log(`Created admin: ${email}`);
}

seedAdmin()
  .catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());

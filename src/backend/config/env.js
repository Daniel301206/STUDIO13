import dotenv from "dotenv";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const backendDirectory = dirname(dirname(fileURLToPath(import.meta.url)));
dotenv.config({ path: join(backendDirectory, ".env"), quiet: true });

const required = (name) => {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Falta la variable de entorno obligatoria: ${name}`);
  }

  return value;
};

const parseOptionalPort = (name) => {
  const value = process.env[name]?.trim();

  if (!value) {
    return undefined;
  }

  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`La variable de entorno ${name} debe ser un puerto válido.`);
  }

  return port;
};

const env = {
  PORT: parseOptionalPort("PORT") ?? 3000,
  DATABASE_URL: required("DATABASE_URL"),
  DIRECT_URL: process.env.DIRECT_URL?.trim() || undefined,
  JWT_SECRET: process.env.JWT_SECRET?.trim() || undefined,
  CORS_ORIGINS: process.env.CORS_ORIGINS?.split(",").map((origin) => origin.trim()).filter(Boolean) || [],
  SMTP_HOST: process.env.SMTP_HOST?.trim() || undefined,
  SMTP_PORT: parseOptionalPort("SMTP_PORT"),
  SMTP_USER: process.env.SMTP_USER?.trim() || undefined,
  SMTP_PASS: process.env.SMTP_PASS || undefined,
  SMTP_FROM: process.env.SMTP_FROM?.trim() || undefined,
  ADMIN_URL: (process.env.ADMIN_URL?.trim() || "http://localhost:3002").replace(/\/+$/, ""),
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME?.trim() || undefined,
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY?.trim() || undefined,
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET?.trim() || undefined,
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY?.trim() || undefined,
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY?.trim() || undefined,
  VAPID_SUBJECT: process.env.VAPID_SUBJECT?.trim() || undefined,
};

export default env;

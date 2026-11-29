/**
 * @file env.js
 * @description Centralized Environment Configuration Loader.
 * 
 * SPECIFICATION:
 * - Module: M0 Foundation (BUILD-GUIDE Section 3 · Row 0.3)
 * - Dotenv: Reads variables from backend/.env
 * - Fallbacks: Provides safe defaults for development.
 */

import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

// Automatically locate .env whether running from project root or backend folder
const candidateEnvPaths = [
  path.resolve(process.cwd(), 'backend', '.env'),
  path.resolve(process.cwd(), '.env')
];
let loadedEnv = false;
for (const p of candidateEnvPaths) {
  if (fs.existsSync(p)) {
    dotenv.config({ path: p });
    loadedEnv = true;
    break;
  }
}
if (!loadedEnv) {
  dotenv.config();
}

// Credentials live only in .env (never in source). Fail fast instead of silently using a baked-in database.
const rawMongoUri = process.env.MONGO_URI;
if (!rawMongoUri) {
  throw new Error('MONGO_URI is not set. Add it to backend/.env (see .env.example).');
}

const isProduction = process.env.NODE_ENV === 'production';
// Dev/test-only fallbacks; production must provide real secrets or refuse to start.
const secretOrDevFallback = (name, devValue) => {
  if (process.env[name]) return process.env[name];
  if (isProduction) throw new Error(`${name} must be set in production.`);
  return devValue;
};

// Test isolation safeguard: when running under Vitest, keep 'hrm_development' token so tests safely replace to 'hrm_test_*'
const mongoUri =
  process.env.NODE_ENV === 'test' || process.env.VITEST
    ? rawMongoUri.replace('hrm_production', 'hrm_development')
    : rawMongoUri;

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '5000', 10),
  MONGO_URI: mongoUri,
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  JWT_ACCESS_SECRET: secretOrDevFallback('JWT_ACCESS_SECRET', 'dev_access_secret_hrm_system_2026_super_secure_key_12345'),
  JWT_REFRESH_SECRET: secretOrDevFallback('JWT_REFRESH_SECRET', 'dev_refresh_secret_hrm_system_2026_super_secure_key_67890'),
  JWT_ACCESS_EXPIRES_IN: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  ENCRYPTION_KEY: secretOrDevFallback('ENCRYPTION_KEY', '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'),
  SMTP_HOST: process.env.SMTP_HOST || 'localhost',
  SMTP_PORT: parseInt(process.env.SMTP_PORT || '587', 10),
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  SMTP_FROM: process.env.SMTP_FROM || 'no-reply@hrm-company.pk',
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME || '',
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY || '',
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET || '',
  RESEND_API_KEY: process.env.RESEND_API_KEY || '',
  RESEND_FROM: process.env.RESEND_FROM || 'HRM Enterprise <onboarding@resend.dev>',
  BREVO_API_KEY: process.env.BREVO_API_KEY || '',
  OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  AI_PROVIDER: process.env.AI_PROVIDER || 'auto'
};

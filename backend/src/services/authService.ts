import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/database';
import { env } from '../config/env';
import { ValidationError, UnauthorizedError, ConflictError } from '../utils/errors';

const BCRYPT_COST_FACTOR = 12;
const JWT_EXPIRY = '24h';

interface AuthResponse {
  token: string;
  user: {
    id: string;
    email: string;
    role?: string;
  };
}

/**
 * Validates email format using a basic RFC 5322-compatible regex.
 */
function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Signs a JWT token with the user's ID.
 */
function signToken(userId: string): string {
  return jwt.sign({ userId }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: JWT_EXPIRY,
  });
}

/**
 * Register a new user account.
 * Validates email format, password length, and duplicate email.
 * Returns a signed JWT on success.
 */
export async function register(email: string, password: string): Promise<AuthResponse> {
  // Validate email format
  if (!email || !isValidEmail(email)) {
    throw new ValidationError('Invalid email format', { field: 'email' });
  }

  // Validate password length
  if (!password || password.length < 8) {
    throw new ValidationError('Password must be at least 8 characters', { field: 'password' });
  }

  // Check for duplicate email
  const existingUser = await query('SELECT id FROM users WHERE email = $1', [email.toLowerCase()]);
  if (existingUser.rows.length > 0) {
    throw new ConflictError('Email already registered', { field: 'email' });
  }

  // Hash password
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST_FACTOR);

  // Insert user record
  const result = await query(
    'INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (gen_random_uuid(), $1, $2, NOW(), NOW()) RETURNING id, email',
    [email.toLowerCase(), passwordHash]
  );

  const user = result.rows[0];
  const token = signToken(user.id);

  return { token, user: { id: user.id, email: user.email } };
}

/**
 * Authenticate a user with email and password.
 * Returns a generic 401 on failure without revealing whether
 * the email or password was incorrect.
 */
export async function login(email: string, password: string): Promise<AuthResponse> {
  // Validate input presence (but use generic error for login)
  if (!email || !password) {
    throw new UnauthorizedError('Invalid email or password');
  }

  // Look up user by email
  const result = await query(
    'SELECT id, email, password_hash, role FROM users WHERE email = $1',
    [email.toLowerCase()]
  );

  if (result.rows.length === 0) {
    // User not found — still hash to prevent timing attacks
    await bcrypt.hash(password, BCRYPT_COST_FACTOR);
    throw new UnauthorizedError('Invalid email or password');
  }

  const user = result.rows[0];

  // Verify password against stored hash
  const isValid = await bcrypt.compare(password, user.password_hash);
  if (!isValid) {
    throw new UnauthorizedError('Invalid email or password');
  }

  // Sign and return JWT
  const token = signToken(user.id);

  return { token, user: { id: user.id, email: user.email, role: user.role || 'user' } };
}

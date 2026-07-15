import { Router, Request, Response, NextFunction } from 'express';
import { register, login } from '../services/authService';

const router = Router();

/**
 * POST /api/auth/register
 * Create a new user account and return a signed JWT.
 */
router.post('/register', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password } = req.body;
    const result = await register(email, password);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/login
 * Authenticate user with email/password and return a signed JWT.
 */
router.post('/login', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password } = req.body;
    const result = await login(email, password);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;

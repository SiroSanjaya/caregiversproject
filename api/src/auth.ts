import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Role } from './domain';

export interface AuthenticatedRequest extends Request {
  auth?: { userId: string; role: Role };
}

function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is required');
  return secret;
}

export function signToken(userId: string, role: Role): string {
  return jwt.sign({ role }, jwtSecret(), { subject: userId, expiresIn: '7d' });
}

export function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.header('authorization');
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  try {
    const payload = jwt.verify(header.slice(7), jwtSecret());
    if (typeof payload === 'string' || !payload.sub || !isRole(payload.role)) {
      res.status(401).json({ error: 'Invalid authentication token' });
      return;
    }
    req.auth = { userId: payload.sub, role: payload.role };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

export function allowRoles(...roles: Role[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action' });
      return;
    }
    next();
  };
}

function isRole(value: unknown): value is Role {
  return value === 'patient' || value === 'caregiver' || value === 'admin';
}

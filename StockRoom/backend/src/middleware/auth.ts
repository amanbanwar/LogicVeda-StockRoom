import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || 'kashvi-stockroom-2026-secret';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    companyId: string;
    role: string;
    siteIds: string[];
  };
}

// Authenticates JWT token and verifies the user hasn't been deactivated (Requirement R4)
export const authenticate = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, JWT_SECRET) as any;

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: { sites: true }
    });

    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Account inactive or not found' });
    }

    req.user = {
      id: user.id,
      companyId: user.companyId,
      role: user.role,
      siteIds: user.sites.map((s) => s.siteId)
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};

// Enforces site-level write permissions (Requirement R2: view all sites, act only on own sites)
export const requireSiteAccess = (siteId: string, user: NonNullable<AuthRequest['user']>) => {
  if (user.role === 'ADMIN' || user.role === 'GODOWN_INCHARGE') return true;
  return user.siteIds.includes(siteId);
};
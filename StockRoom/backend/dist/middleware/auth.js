"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireSiteAccess = exports.authenticate = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const db_1 = require("../db");
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET)
    throw new Error('JWT_SECRET is required');
// Authenticates JWT token and verifies the user hasn't been deactivated (Requirement R4)
const authenticate = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Authentication required' });
    }
    try {
        const token = authHeader.split(' ')[1];
        const decoded = jsonwebtoken_1.default.verify(token, JWT_SECRET);
        const user = await db_1.prisma.user.findUnique({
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
    }
    catch {
        return res.status(401).json({ error: 'Invalid or expired token' });
    }
};
exports.authenticate = authenticate;
// Enforces site-level write permissions (Requirement R2: view all sites, act only on own sites)
const requireSiteAccess = (siteId, user) => {
    if (user.role === 'ADMIN' || user.role === 'GODOWN_INCHARGE')
        return true;
    return user.siteIds.includes(siteId);
};
exports.requireSiteAccess = requireSiteAccess;

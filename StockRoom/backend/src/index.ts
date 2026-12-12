import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import cors from 'cors';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import apiRoutes from './routes/api';
import './workers/importWorker'; // Start BullMQ background worker

// Prisma 7 requires a driver adapter
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
export const prisma = new PrismaClient({ adapter });

const app = express();
const server = http.createServer(app);
const JWT_SECRET = process.env.JWT_SECRET || 'kashvi-stockroom-2026-secret';

const io = new Server(server, {
  cors: { origin: '*' },
});

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (typeof token !== 'string') {
    next(new Error('Authentication required'));
    return;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (typeof decoded === 'string' || typeof decoded.companyId !== 'string') {
      next(new Error('Invalid authentication token'));
      return;
    }

    socket.data.companyId = decoded.companyId;
    next();
  } catch {
    next(new Error('Invalid or expired token'));
  }
});

io.on('connection', (socket) => {
  const companyId = socket.data.companyId;
  if (typeof companyId === 'string') socket.join(companyId);
});

app.set('io', io);
app.use(cors());
app.use(express.json());
app.use('/api/v1', apiRoutes);

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`StockRoom API & Socket server running on port ${PORT}`);
});
import { Router } from 'express';
import { z } from 'zod';
import { callService } from '../container.js';
import { AppError } from '../middleware/errorHandler.js';

export const callsRouter = Router();

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().datetime().optional(),
  callSid: z.string().optional(),
});

callsRouter.get('/calls', async (req, res, next) => {
  try {
    const query = listQuerySchema.parse(req.query);
    const result = await callService.listCalls({
      limit: query.limit,
      cursor: query.cursor,
      callSid: query.callSid,
    });
    res.json({
      data: result.data,
      pagination: { nextCursor: result.nextCursor, limit: query.limit },
    });
  } catch (err) {
    next(err);
  }
});

callsRouter.get('/calls/:id', async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const record = await callService.getCallById(id);
    if (!record) {
      throw new AppError(404, 'Call record not found');
    }
    res.json(record);
  } catch (err) {
    next(err);
  }
});

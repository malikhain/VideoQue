import { z } from 'zod';

export const roomCreateSchema = z.object({
  name: z.string().min(1).max(80)
});

export const roomJoinSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
  name: z.string().min(1).max(40)
});

export const queueAddSchema = z.object({
  roomId: z.string().min(1),
  video: z.object({
    videoId: z.string().min(1),
    title: z.string().min(1),
    channelTitle: z.string().min(1),
    thumbnail: z.string().url(),
    durationSec: z.number().int().positive()
  })
});

export const queueRemoveSchema = z.object({
  roomId: z.string().min(1),
  queueItemId: z.string().min(1)
});

export const queueNextSchema = z.object({
  roomId: z.string().min(1)
});

export const queueMarkPlayedSchema = z.object({
  roomId: z.string().min(1),
  queueItemId: z.string().min(1)
});

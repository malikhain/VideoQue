import { HttpsError, onCall, onRequest } from 'firebase-functions/v1/https';
import { admin, db } from './admin';
import { z } from 'zod';
import { roomCreateSchema, roomJoinSchema } from './validators';

function requireAuth(uid?: string) {
  if (uid) return uid;
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    return 'local-dev';
  }
  throw new HttpsError('unauthenticated', 'Authentication required.');
}

function generateCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export const roomCreate = onCall(async (request) => {
  const uid = requireAuth(request.auth?.uid);
  const payload = (request as any).data?.data ?? request.data ?? {};
  let input: z.infer<typeof roomCreateSchema>;
  try {
    input = roomCreateSchema.parse(payload);
  } catch (error) {
    input = { name: 'Room' };
  }

  let createdRoomId: string | null = null;
  let createdCode: string | null = null;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateCode();
    const existing = await db.collection('rooms').where('code', '==', code).limit(1).get();
    if (!existing.empty) {
      continue;
    }

    const roomRef = db.collection('rooms').doc();
    const memberRef = roomRef.collection('members').doc(uid);

    await db.runTransaction(async (tx) => {
      tx.create(roomRef, {
        code,
        name: input.name,
        hostUid: uid,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        status: 'active',
        settings: {
          maxQueuePerUser: 2,
          allowGuestsToRemoveOwn: true,
          maxDurationSec: 900,
          dedupeWindow: 20
        },
        nowPlaying: {
          queueItemId: null,
          videoId: null,
          title: null,
          thumbnail: null,
          durationSec: null,
          startedAt: null,
          startedByUid: null
        }
      });
      tx.set(memberRef, {
        name: input.name,
        role: 'host',
        joinedAt: admin.firestore.FieldValue.serverTimestamp(),
        lastActiveAt: admin.firestore.FieldValue.serverTimestamp()
      });
    });

    createdRoomId = roomRef.id;
    createdCode = code;
    break;
  }

  if (!createdRoomId || !createdCode) {
    throw new HttpsError('resource-exhausted', 'Failed to generate a unique room code.');
  }

  return { roomId: createdRoomId, code: createdCode };
});

export const roomJoin = onCall(async (request) => {
  const uid = requireAuth(request.auth?.uid);
  const payload = (request as any).data?.data ?? request.data ?? {};
  let input: z.infer<typeof roomJoinSchema>;
  try {
    input = roomJoinSchema.parse(payload);
  } catch (error) {
    throw new HttpsError('invalid-argument', 'Invalid room code or name.');
  }

  const roomsSnapshot = await db.collection('rooms').where('code', '==', input.code).limit(1).get();
  if (roomsSnapshot.empty) {
    throw new HttpsError('not-found', 'Room code not found.');
  }

  const roomDoc = roomsSnapshot.docs[0];
  const roomData = roomDoc.data();
  if (roomData.status !== 'active') {
    throw new HttpsError('failed-precondition', 'Room is not active.');
  }

  await roomDoc.ref.collection('members').doc(uid).set(
    {
      name: input.name,
      role: 'guest',
      joinedAt: admin.firestore.FieldValue.serverTimestamp(),
      lastActiveAt: admin.firestore.FieldValue.serverTimestamp()
    },
    { merge: true }
  );

  return { roomId: roomDoc.id };
});

function readBody(req: any) {
  if (req?.body && typeof req.body === 'object') return req.body;
  return {};
}

export const roomCreateHttp = onRequest(async (req: any, res: any) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  try {
    const payload = readBody(req);
    let input: z.infer<typeof roomCreateSchema>;
    try {
      input = roomCreateSchema.parse(payload);
    } catch {
      input = { name: 'Room' };
    }

    const uid = process.env.FIREBASE_AUTH_EMULATOR_HOST ? 'local-dev' : 'anonymous';

    let createdRoomId: string | null = null;
    let createdCode: string | null = null;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = generateCode();
      const existing = await db.collection('rooms').where('code', '==', code).limit(1).get();
      if (!existing.empty) {
        continue;
      }

      const roomRef = db.collection('rooms').doc();
      const memberRef = roomRef.collection('members').doc(uid);

      const now = new Date();
      await db.runTransaction(async (tx) => {
        tx.create(roomRef, {
          code,
          name: input.name,
          hostUid: uid,
          createdAt: now,
          status: 'active',
          settings: {
            maxQueuePerUser: 10,
            allowGuestsToRemoveOwn: true,
            maxDurationSec: 900,
            dedupeWindow: 20,
            maxQueueSize: 10
          },
          nowPlaying: {
            queueItemId: null,
            videoId: null,
            title: null,
            thumbnail: null,
            durationSec: null,
            startedAt: null,
            startedByUid: null
          }
        });
        tx.set(memberRef, {
          name: input.name,
          role: 'host',
          joinedAt: now,
          lastActiveAt: now
        });
      });

      createdRoomId = roomRef.id;
      createdCode = code;
      break;
    }

    if (!createdRoomId || !createdCode) {
      res.status(429).json({ error: 'Failed to generate a unique room code.' });
      return;
    }

    res.json({ roomId: createdRoomId, code: createdCode });
  } catch (error: any) {
    const message = error?.message ?? 'Create failed.';
    res.status(500).json({ error: message });
  }
});

export const roomJoinHttp = onRequest(async (req: any, res: any) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  try {
    const payload = readBody(req);
    let input: z.infer<typeof roomJoinSchema>;
    try {
      input = roomJoinSchema.parse(payload);
    } catch {
      res.status(400).json({ error: 'Invalid room code or name.' });
      return;
    }

    const uid = process.env.FIREBASE_AUTH_EMULATOR_HOST ? 'local-dev' : 'anonymous';

    const roomsSnapshot = await db.collection('rooms').where('code', '==', input.code).limit(1).get();
    if (roomsSnapshot.empty) {
      res.status(404).json({ error: 'Room code not found.' });
      return;
    }

    const roomDoc = roomsSnapshot.docs[0];
    const roomData = roomDoc.data() as any;
    if (roomData.status !== 'active') {
      res.status(412).json({ error: 'Room is not active.' });
      return;
    }

    const now = new Date();
    await roomDoc.ref.collection('members').doc(uid).set(
      {
        name: input.name,
        role: 'guest',
        joinedAt: now,
        lastActiveAt: now
      },
      { merge: true }
    );

    res.json({ roomId: roomDoc.id });
  } catch (error: any) {
    const message = error?.message ?? 'Join failed.';
    res.status(500).json({ error: message });
  }
});

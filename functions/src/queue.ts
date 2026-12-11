import { HttpsError, onCall, onRequest } from 'firebase-functions/v1/https';
import { admin, db } from './admin';
import { z } from 'zod';
import { queueAddSchema, queueRemoveSchema, queueNextSchema, queueMarkPlayedSchema } from './validators';

function requireAuth(uid?: string) {
  if (uid) return uid;
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    return 'local-dev';
  }
  throw new HttpsError('unauthenticated', 'Authentication required.');
}

async function assertMember(roomId: string, uid: string) {
  const memberRef = db.collection('rooms').doc(roomId).collection('members').doc(uid);
  const memberSnap = await memberRef.get();
  if (!memberSnap.exists) {
    throw new HttpsError('permission-denied', 'You are not a member of this room.');
  }
  return memberRef;
}

export const queueAdd = onCall(async (request) => {
  const uid = requireAuth(request.auth?.uid);
  const payload = (request as any).data?.data ?? request.data ?? {};
  let input: z.infer<typeof queueAddSchema>;
  try {
    input = queueAddSchema.parse(payload);
  } catch (error) {
    throw new HttpsError('invalid-argument', 'Invalid queue item.');
  }
  const roomRef = db.collection('rooms').doc(input.roomId);

  await assertMember(input.roomId, uid);

  const result = await db.runTransaction(async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists) {
      throw new HttpsError('not-found', 'Room not found.');
    }

    const roomData = roomSnap.data() as any;
    const settings = roomData.settings ?? {};
    const maxQueuePerUser = settings.maxQueuePerUser ?? 2;
    const maxDurationSec = settings.maxDurationSec ?? 900;
    const dedupeWindow = settings.dedupeWindow ?? 20;

    if (input.video.durationSec === 0 || input.video.durationSec > maxDurationSec) {
      throw new HttpsError('failed-precondition', 'Video duration not allowed.');
    }

    const queueRef = roomRef.collection('queue');
    const userQueuedSnap = await tx.get(
      queueRef.where('requestedByUid', '==', uid).where('status', '==', 'queued')
    );
    if (userQueuedSnap.size >= maxQueuePerUser) {
      throw new HttpsError('resource-exhausted', 'Queue limit reached.');
    }

    const dedupeSnap = await tx.get(
      queueRef.where('status', '==', 'queued').orderBy('position', 'desc').limit(dedupeWindow)
    );
    const duplicate = dedupeSnap.docs.find((doc) => doc.data().videoId === input.video.videoId);
    if (duplicate) {
      throw new HttpsError('already-exists', 'This song is already in the queue.');
    }

    const lastSnap = await tx.get(queueRef.where('status', '==', 'queued').orderBy('position', 'desc').limit(1));
    const lastPosition = lastSnap.empty ? 0 : (lastSnap.docs[0].data().position ?? 0);

    const queueItemRef = queueRef.doc();
    tx.set(queueItemRef, {
      videoId: input.video.videoId,
      title: input.video.title,
      channelTitle: input.video.channelTitle,
      thumbnail: input.video.thumbnail,
      durationSec: input.video.durationSec,
      requestedByUid: uid,
      requestedByName: request.auth?.token?.name ?? 'Guest',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      status: 'queued',
      position: lastPosition + 1,
      locked: true
    });

    return { queueItemId: queueItemRef.id };
  });

  return result;
});

export const queueRemove = onCall(async (request) => {
  const uid = requireAuth(request.auth?.uid);
  const payload = (request as any).data?.data ?? request.data ?? {};
  let input: z.infer<typeof queueRemoveSchema>;
  try {
    input = queueRemoveSchema.parse(payload);
  } catch (error) {
    throw new HttpsError('invalid-argument', 'Invalid queue item.');
  }
  const roomRef = db.collection('rooms').doc(input.roomId);

  await assertMember(input.roomId, uid);

  const [roomSnap, itemSnap] = await Promise.all([
    roomRef.get(),
    roomRef.collection('queue').doc(input.queueItemId).get()
  ]);

  if (!itemSnap.exists) {
    throw new HttpsError('not-found', 'Queue item not found.');
  }

  const roomData = roomSnap.data() as any;
  const settings = roomData?.settings ?? {};
  const allowGuestsToRemoveOwn = settings.allowGuestsToRemoveOwn ?? true;

  const item = itemSnap.data() as any;
  if (item.status !== 'queued') {
    throw new HttpsError('failed-precondition', 'Only queued items can be removed.');
  }

  const isHost = roomData?.hostUid === uid;
  const isOwner = item.requestedByUid === uid;
  if (!isHost && !(allowGuestsToRemoveOwn && isOwner)) {
    throw new HttpsError('permission-denied', 'Not allowed to remove this item.');
  }

  await itemSnap.ref.update({ status: 'removed' });

  return { ok: true };
});

export const queueNext = onCall(async (request) => {
  const uid = requireAuth(request.auth?.uid);
  const payload = (request as any).data?.data ?? request.data ?? {};
  let input: z.infer<typeof queueNextSchema>;
  try {
    input = queueNextSchema.parse(payload);
  } catch (error) {
    throw new HttpsError('invalid-argument', 'Invalid room.');
  }
  const roomRef = db.collection('rooms').doc(input.roomId);

  const result = await db.runTransaction(async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists) {
      throw new HttpsError('not-found', 'Room not found.');
    }

    const roomData = roomSnap.data() as any;
    if (roomData.hostUid !== uid) {
      throw new HttpsError('permission-denied', 'Only the host can advance the queue.');
    }

    const queueRef = roomRef.collection('queue');
    const nextSnap = await tx.get(queueRef.where('status', '==', 'queued').orderBy('position', 'asc').limit(1));

    if (nextSnap.empty) {
      tx.update(roomRef, {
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
      return { nowPlaying: null };
    }

    const nextDoc = nextSnap.docs[0];
    const nextData = nextDoc.data();

    tx.update(nextDoc.ref, { status: 'playing' });
    const nowPlaying = {
      queueItemId: nextDoc.id,
      videoId: nextData.videoId,
      title: nextData.title,
      thumbnail: nextData.thumbnail,
      durationSec: nextData.durationSec,
      startedAt: admin.firestore.FieldValue.serverTimestamp(),
      startedByUid: uid
    };
    tx.update(roomRef, { nowPlaying });

    return { nowPlaying };
  });

  return result;
});

export const queueMarkPlayed = onCall(async (request) => {
  const uid = requireAuth(request.auth?.uid);
  const payload = (request as any).data?.data ?? request.data ?? {};
  let input: z.infer<typeof queueMarkPlayedSchema>;
  try {
    input = queueMarkPlayedSchema.parse(payload);
  } catch (error) {
    throw new HttpsError('invalid-argument', 'Invalid request.');
  }
  const roomRef = db.collection('rooms').doc(input.roomId);

  const roomSnap = await roomRef.get();
  if (!roomSnap.exists) {
    throw new HttpsError('not-found', 'Room not found.');
  }
  const roomData = roomSnap.data() as any;
  if (roomData.hostUid !== uid) {
    throw new HttpsError('permission-denied', 'Only the host can mark played.');
  }

  await roomRef.collection('queue').doc(input.queueItemId).update({ status: 'played' });
  return { ok: true };
});

function readBody(req: any) {
  if (req?.body && typeof req.body === 'object') return req.body;
  return {};
}

function setCors(res: any) {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');
}

export const queueAddHttp = onRequest(async (req: any, res: any) => {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  try {
    const payload = readBody(req);
    const input = queueAddSchema.parse(payload);
    const requestedByName = typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : 'Guest';
    const roomRef = db.collection('rooms').doc(input.roomId);

    const roomSnap = await roomRef.get();
    if (!roomSnap.exists) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }

    const roomData = roomSnap.data() as any;
    const settings = roomData?.settings ?? {};
    const maxDurationSec = settings.maxDurationSec ?? 900;
    const dedupeWindow = settings.dedupeWindow ?? 20;
    const maxQueueSize = settings.maxQueueSize ?? 10;

    if (input.video.durationSec === 0 || input.video.durationSec > maxDurationSec) {
      res.status(412).json({ error: 'Video duration not allowed.' });
      return;
    }

    const queueRef = roomRef.collection('queue');
    const queuedCountSnap = await queueRef.where('status', '==', 'queued').limit(maxQueueSize + 1).get();
    if (queuedCountSnap.size >= maxQueueSize) {
      res.status(429).json({ error: `Queue is full (${maxQueueSize} songs).` });
      return;
    }
    const dedupeSnap = await queueRef.where('status', '==', 'queued').orderBy('position', 'desc').limit(dedupeWindow).get();
    const duplicate = dedupeSnap.docs.find((doc) => doc.data().videoId === input.video.videoId);
    if (duplicate) {
      res.status(409).json({ error: 'This song is already in the queue.' });
      return;
    }

    const lastSnap = await queueRef.where('status', '==', 'queued').orderBy('position', 'desc').limit(1).get();
    const lastPosition = lastSnap.empty ? 0 : (lastSnap.docs[0].data().position ?? 0);
    const queueItemRef = queueRef.doc();
    const now = new Date();

    await queueItemRef.set({
      videoId: input.video.videoId,
      title: input.video.title,
      channelTitle: input.video.channelTitle,
      thumbnail: input.video.thumbnail,
      durationSec: input.video.durationSec,
      requestedByUid: 'local-dev',
      requestedByName,
      createdAt: now,
      status: 'queued',
      position: lastPosition + 1,
      locked: true
    });

    res.json({ queueItemId: queueItemRef.id });
  } catch (error: any) {
    res.status(400).json({ error: error?.message ?? 'Invalid queue item.' });
  }
});

export const queueRemoveHttp = onRequest(async (req: any, res: any) => {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  try {
    const payload = readBody(req);
    const input = queueRemoveSchema.parse(payload);
    const roomRef = db.collection('rooms').doc(input.roomId);
    await roomRef.collection('queue').doc(input.queueItemId).update({ status: 'removed' });
    res.json({ ok: true });
  } catch (error: any) {
    res.status(400).json({ error: error?.message ?? 'Invalid queue item.' });
  }
});

export const queueNextHttp = onRequest(async (req: any, res: any) => {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  try {
    const payload = readBody(req);
    const input = queueNextSchema.parse(payload);
    const roomRef = db.collection('rooms').doc(input.roomId);
    const queueRef = roomRef.collection('queue');
    const nextSnap = await queueRef.where('status', '==', 'queued').orderBy('position', 'asc').limit(1).get();
    if (nextSnap.empty) {
      await roomRef.update({ nowPlaying: null });
      res.json({ nowPlaying: null });
      return;
    }
    const nextDoc = nextSnap.docs[0];
    const nextData = nextDoc.data();
    await nextDoc.ref.update({ status: 'playing' });
    const nowPlaying = {
      queueItemId: nextDoc.id,
      videoId: nextData.videoId,
      title: nextData.title,
      thumbnail: nextData.thumbnail,
      durationSec: nextData.durationSec,
      startedAt: new Date(),
      startedByUid: 'local-dev'
    };
    await roomRef.update({ nowPlaying });
    res.json({ nowPlaying });
  } catch (error: any) {
    res.status(400).json({ error: error?.message ?? 'Invalid room.' });
  }
});

export const queueMarkPlayedHttp = onRequest(async (req: any, res: any) => {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  try {
    const payload = readBody(req);
    const input = queueMarkPlayedSchema.parse(payload);
    const roomRef = db.collection('rooms').doc(input.roomId);
    await roomRef.collection('queue').doc(input.queueItemId).update({ status: 'played' });
    res.json({ ok: true });
  } catch (error: any) {
    res.status(400).json({ error: error?.message ?? 'Invalid request.' });
  }
});

"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.queueMarkPlayedHttp = exports.queueNextHttp = exports.queueRemoveHttp = exports.queueAddHttp = exports.queueMarkPlayed = exports.queueNext = exports.queueRemove = exports.queueAdd = void 0;
const https_1 = require("firebase-functions/v1/https");
const admin_1 = require("./admin");
const validators_1 = require("./validators");
function requireAuth(uid) {
    if (uid)
        return uid;
    if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
        return 'local-dev';
    }
    throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
}
async function assertMember(roomId, uid) {
    const memberRef = admin_1.db.collection('rooms').doc(roomId).collection('members').doc(uid);
    const memberSnap = await memberRef.get();
    if (!memberSnap.exists) {
        throw new https_1.HttpsError('permission-denied', 'You are not a member of this room.');
    }
    return memberRef;
}
exports.queueAdd = (0, https_1.onCall)(async (request) => {
    const uid = requireAuth(request.auth?.uid);
    const payload = request.data?.data ?? request.data ?? {};
    let input;
    try {
        input = validators_1.queueAddSchema.parse(payload);
    }
    catch (error) {
        throw new https_1.HttpsError('invalid-argument', 'Invalid queue item.');
    }
    const roomRef = admin_1.db.collection('rooms').doc(input.roomId);
    await assertMember(input.roomId, uid);
    const result = await admin_1.db.runTransaction(async (tx) => {
        const roomSnap = await tx.get(roomRef);
        if (!roomSnap.exists) {
            throw new https_1.HttpsError('not-found', 'Room not found.');
        }
        const roomData = roomSnap.data();
        const settings = roomData.settings ?? {};
        const maxQueuePerUser = settings.maxQueuePerUser ?? 2;
        const maxDurationSec = settings.maxDurationSec ?? 900;
        const dedupeWindow = settings.dedupeWindow ?? 20;
        if (input.video.durationSec === 0 || input.video.durationSec > maxDurationSec) {
            throw new https_1.HttpsError('failed-precondition', 'Video duration not allowed.');
        }
        const queueRef = roomRef.collection('queue');
        const userQueuedSnap = await tx.get(queueRef.where('requestedByUid', '==', uid).where('status', '==', 'queued'));
        if (userQueuedSnap.size >= maxQueuePerUser) {
            throw new https_1.HttpsError('resource-exhausted', 'Queue limit reached.');
        }
        const dedupeSnap = await tx.get(queueRef.where('status', '==', 'queued').orderBy('position', 'desc').limit(dedupeWindow));
        const duplicate = dedupeSnap.docs.find((doc) => doc.data().videoId === input.video.videoId);
        if (duplicate) {
            throw new https_1.HttpsError('already-exists', 'This song is already in the queue.');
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
            createdAt: admin_1.admin.firestore.FieldValue.serverTimestamp(),
            status: 'queued',
            position: lastPosition + 1,
            locked: true
        });
        return { queueItemId: queueItemRef.id };
    });
    return result;
});
exports.queueRemove = (0, https_1.onCall)(async (request) => {
    const uid = requireAuth(request.auth?.uid);
    const payload = request.data?.data ?? request.data ?? {};
    let input;
    try {
        input = validators_1.queueRemoveSchema.parse(payload);
    }
    catch (error) {
        throw new https_1.HttpsError('invalid-argument', 'Invalid queue item.');
    }
    const roomRef = admin_1.db.collection('rooms').doc(input.roomId);
    await assertMember(input.roomId, uid);
    const [roomSnap, itemSnap] = await Promise.all([
        roomRef.get(),
        roomRef.collection('queue').doc(input.queueItemId).get()
    ]);
    if (!itemSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Queue item not found.');
    }
    const roomData = roomSnap.data();
    const settings = roomData?.settings ?? {};
    const allowGuestsToRemoveOwn = settings.allowGuestsToRemoveOwn ?? true;
    const item = itemSnap.data();
    if (item.status !== 'queued') {
        throw new https_1.HttpsError('failed-precondition', 'Only queued items can be removed.');
    }
    const isHost = roomData?.hostUid === uid;
    const isOwner = item.requestedByUid === uid;
    if (!isHost && !(allowGuestsToRemoveOwn && isOwner)) {
        throw new https_1.HttpsError('permission-denied', 'Not allowed to remove this item.');
    }
    await itemSnap.ref.update({ status: 'removed' });
    return { ok: true };
});
exports.queueNext = (0, https_1.onCall)(async (request) => {
    const uid = requireAuth(request.auth?.uid);
    const payload = request.data?.data ?? request.data ?? {};
    let input;
    try {
        input = validators_1.queueNextSchema.parse(payload);
    }
    catch (error) {
        throw new https_1.HttpsError('invalid-argument', 'Invalid room.');
    }
    const roomRef = admin_1.db.collection('rooms').doc(input.roomId);
    const result = await admin_1.db.runTransaction(async (tx) => {
        const roomSnap = await tx.get(roomRef);
        if (!roomSnap.exists) {
            throw new https_1.HttpsError('not-found', 'Room not found.');
        }
        const roomData = roomSnap.data();
        if (roomData.hostUid !== uid) {
            throw new https_1.HttpsError('permission-denied', 'Only the host can advance the queue.');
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
            startedAt: admin_1.admin.firestore.FieldValue.serverTimestamp(),
            startedByUid: uid
        };
        tx.update(roomRef, { nowPlaying });
        return { nowPlaying };
    });
    return result;
});
exports.queueMarkPlayed = (0, https_1.onCall)(async (request) => {
    const uid = requireAuth(request.auth?.uid);
    const payload = request.data?.data ?? request.data ?? {};
    let input;
    try {
        input = validators_1.queueMarkPlayedSchema.parse(payload);
    }
    catch (error) {
        throw new https_1.HttpsError('invalid-argument', 'Invalid request.');
    }
    const roomRef = admin_1.db.collection('rooms').doc(input.roomId);
    const roomSnap = await roomRef.get();
    if (!roomSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Room not found.');
    }
    const roomData = roomSnap.data();
    if (roomData.hostUid !== uid) {
        throw new https_1.HttpsError('permission-denied', 'Only the host can mark played.');
    }
    await roomRef.collection('queue').doc(input.queueItemId).update({ status: 'played' });
    return { ok: true };
});
function readBody(req) {
    if (req?.body && typeof req.body === 'object')
        return req.body;
    return {};
}
function setCors(res) {
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type');
}
exports.queueAddHttp = (0, https_1.onRequest)(async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') {
        res.status(204).send('');
        return;
    }
    try {
        const payload = readBody(req);
        const input = validators_1.queueAddSchema.parse(payload);
        const requestedByName = typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : 'Guest';
        const roomRef = admin_1.db.collection('rooms').doc(input.roomId);
        const roomSnap = await roomRef.get();
        if (!roomSnap.exists) {
            res.status(404).json({ error: 'Room not found.' });
            return;
        }
        const roomData = roomSnap.data();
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
    }
    catch (error) {
        res.status(400).json({ error: error?.message ?? 'Invalid queue item.' });
    }
});
exports.queueRemoveHttp = (0, https_1.onRequest)(async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') {
        res.status(204).send('');
        return;
    }
    try {
        const payload = readBody(req);
        const input = validators_1.queueRemoveSchema.parse(payload);
        const roomRef = admin_1.db.collection('rooms').doc(input.roomId);
        await roomRef.collection('queue').doc(input.queueItemId).update({ status: 'removed' });
        res.json({ ok: true });
    }
    catch (error) {
        res.status(400).json({ error: error?.message ?? 'Invalid queue item.' });
    }
});
exports.queueNextHttp = (0, https_1.onRequest)(async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') {
        res.status(204).send('');
        return;
    }
    try {
        const payload = readBody(req);
        const input = validators_1.queueNextSchema.parse(payload);
        const roomRef = admin_1.db.collection('rooms').doc(input.roomId);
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
    }
    catch (error) {
        res.status(400).json({ error: error?.message ?? 'Invalid room.' });
    }
});
exports.queueMarkPlayedHttp = (0, https_1.onRequest)(async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') {
        res.status(204).send('');
        return;
    }
    try {
        const payload = readBody(req);
        const input = validators_1.queueMarkPlayedSchema.parse(payload);
        const roomRef = admin_1.db.collection('rooms').doc(input.roomId);
        await roomRef.collection('queue').doc(input.queueItemId).update({ status: 'played' });
        res.json({ ok: true });
    }
    catch (error) {
        res.status(400).json({ error: error?.message ?? 'Invalid request.' });
    }
});
